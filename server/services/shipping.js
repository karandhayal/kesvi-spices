// Shipping through Shiprocket: serviceability, shipment creation with automatic AWB,
// pickup and label, and tracking updates from the webhook (plus a polling fallback).
// Customers never type a tracking number: the timeline is built from shipment_events.
import crypto from 'node:crypto';
import { Op } from 'sequelize';
import config from '../config.js';
import { Order, OrderItem, PincodeCache, Shipment, ShipmentEvent, Payment, User, sequelize } from '../models/index.js';
import { badRequest, conflict } from '../lib/errors.js';
import logger from '../lib/logger.js';
import { getSettings } from './settings.js';
import { transition } from './orderState.js';
import { consume, restock } from './inventory.js';
import { notifyOrder } from './notifications.js';
import { issueInvoice } from './invoices.js';

const BASE = 'https://apiv2.shiprocket.in/v1/external';
let tokenCache = { token: null, at: 0 };

async function srToken() {
  if (tokenCache.token && Date.now() - tokenCache.at < 8 * 24 * 3600e3) return tokenCache.token;
  const res = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: config.shiprocket.email, password: config.shiprocket.password }),
    signal: AbortSignal.timeout(15_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.token) throw new Error(`Shiprocket login failed (${res.status})`);
  tokenCache = { token: data.token, at: Date.now() };
  return data.token;
}

async function sr(method, path, body) {
  const token = await srToken();
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) tokenCache = { token: null, at: 0 };
  if (!res.ok) {
    const err = new Error(`Shiprocket ${path} failed (${res.status}): ${data?.message || JSON.stringify(data?.errors || {}).slice(0, 200)}`);
    err.status = 502;
    err.body = data;
    throw err;
  }
  return data;
}

// ---- Serviceability --------------------------------------------------------------

/** Can we deliver to this pincode, is COD possible, and how long will it take? */
export async function checkServiceability(pincode, { weightGrams = 1000 } = {}) {
  const settings = await getSettings();
  // "Only accept orders a courier can deliver" needs Shiprocket to ask. Without a Shiprocket
  // login it would refuse every pincode, so it only takes effect once Shiprocket is connected.
  const fallback = {
    serviceable: !(settings.shipping.requireCourierServiceability && config.shiprocket.enabled),
    codAvailable: true,
    minDays: settings.shipping.defaultMinDays,
    maxDays: settings.shipping.defaultMaxDays,
    city: null,
    state: null,
  };
  if (!/^[1-9]\d{5}$/.test(String(pincode))) return { ...fallback, serviceable: false, codAvailable: false };

  const cached = await PincodeCache.findByPk(pincode);
  if (cached && Date.now() - new Date(cached.checked_at).getTime() < 24 * 3600e3) {
    return {
      serviceable: cached.serviceable,
      codAvailable: cached.cod_available,
      minDays: cached.min_days ?? fallback.minDays,
      maxDays: cached.max_days ?? fallback.maxDays,
      city: cached.city,
      state: cached.state,
    };
  }
  if (!config.shiprocket.enabled || !settings.store.pincode) return fallback;

  try {
    const q = new URLSearchParams({
      pickup_postcode: settings.store.pincode,
      delivery_postcode: pincode,
      weight: String(Math.max(0.1, weightGrams / 1000)),
      cod: '1',
    });
    const data = await sr('GET', `/courier/serviceability/?${q}`);
    const couriers = data?.data?.available_courier_companies || [];
    const days = couriers.map((c) => Number(c.estimated_delivery_days)).filter((n) => Number.isFinite(n) && n > 0);
    const result = {
      serviceable: couriers.length > 0,
      codAvailable: couriers.some((c) => Number(c.cod) === 1),
      minDays: days.length ? Math.min(...days) + 1 : fallback.minDays,
      maxDays: days.length ? Math.max(Math.min(...days) + 2, Math.min(Math.max(...days) + 1, 12)) : fallback.maxDays,
      city: couriers[0]?.city ?? null,
      state: couriers[0]?.state ?? null,
    };
    await PincodeCache.upsert({
      pincode, serviceable: result.serviceable, cod_available: result.codAvailable, min_days: result.minDays,
      max_days: result.maxDays, city: result.city, state: result.state, checked_at: new Date(),
    });
    return result;
  } catch (err) {
    logger.warn({ err: err.message }, 'serviceability check failed; using defaults');
    return fallback;
  }
}

// ---- Freight quote for pricing ---------------------------------------------------------

/**
 * Cheapest prepaid surface/air freight Shiprocket offers for this weight to one pincode, in paise,
 * before GST. Returns null when Shiprocket is not connected or gives no usable rate, so the
 * caller falls back to the owner's rate card. Never invents a number.
 */
export async function quoteFreight({ deliveryPincode, weightGrams }) {
  const settings = await getSettings();
  if (!config.shiprocket.enabled || !settings.store.pincode) return null;
  try {
    const q = new URLSearchParams({
      pickup_postcode: settings.store.pincode,
      delivery_postcode: deliveryPincode,
      weight: String(Math.max(0.1, weightGrams / 1000)),
      cod: '0',
    });
    const data = await sr('GET', `/courier/serviceability/?${q}`);
    const couriers = data?.data?.available_courier_companies || [];
    const rates = couriers
      .map((c) => ({ name: c.courier_name, rate: Number(c.rate ?? c.freight_charge) }))
      .filter((c) => Number.isFinite(c.rate) && c.rate > 0);
    if (!rates.length) return null;
    const best = rates.reduce((a, b) => (b.rate < a.rate ? b : a));
    return { paise: Math.round(best.rate * 100), courier: best.name || null };
  } catch (err) {
    logger.warn({ err: err.message }, 'freight quote failed; using rate card');
    return null;
  }
}

// ---- Creating a shipment -------------------------------------------------------------

const two = (n) => String(n).padStart(2, '0');
const srDate = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;

export function packageDefaults(items, settings) {
  const weight = items.reduce((s, i) => s + (i.weight_grams || 0) * i.quantity, 0) + settings.shipping.packagingWeightGrams;
  return { weightGrams: Math.max(weight, 100), lengthCm: 25, breadthCm: 20, heightCm: 15 };
}

/** One button in the admin: create the Shiprocket order, assign an AWB, request pickup, get the label. */
export async function createShipment(orderId, { weightGrams, lengthCm, breadthCm, heightCm, courierId } = {}, actorUserId) {
  if (!config.shiprocket.enabled) throw badRequest('Shiprocket is not connected. Use "Add tracking manually" instead.');
  const settings = await getSettings();
  const order = await Order.findByPk(orderId, { include: [{ model: OrderItem, as: 'items' }, { model: User, as: 'user' }] });
  if (!order) throw badRequest('Order not found.');
  if (order.status !== 'packed') throw conflict('Mark the order as packed before creating the shipment.');
  if (order.payment_method === 'prepaid' && order.payment_status !== 'paid') throw conflict('This prepaid order is not paid.');
  const existing = await Shipment.findOne({ where: { order_id: order.id, status: { [Op.ne]: 'cancelled' } } });
  if (existing?.awb) throw conflict('A shipment already exists for this order.');

  const pkg = { ...packageDefaults(order.items, settings), ...(weightGrams ? { weightGrams, lengthCm, breadthCm, heightCm } : {}) };
  const [first, ...rest] = order.ship_name.trim().split(/\s+/);
  const payload = {
    order_id: order.order_number,
    order_date: srDate(new Date(order.placed_at || order.created_at)),
    pickup_location: settings.shipping.pickupLocationName,
    billing_customer_name: first,
    billing_last_name: rest.join(' ') || '.',
    billing_address: order.ship_line1,
    billing_address_2: [order.ship_line2, order.ship_landmark].filter(Boolean).join(', '),
    billing_city: order.ship_city,
    billing_pincode: order.ship_pincode,
    billing_state: order.ship_state,
    billing_country: 'India',
    billing_email: order.contact_email || order.user?.email || settings.store.supportEmail,
    billing_phone: order.ship_phone.replace(/^\+91/, ''),
    shipping_is_billing: true,
    order_items: order.items.map((i) => ({
      name: `${i.product_name} ${i.variant_label}`.slice(0, 100),
      sku: i.sku,
      units: i.quantity,
      selling_price: (i.line_total_paise / i.quantity / 100).toFixed(2),
      discount: 0,
      tax: (i.gst_rate_bp / 100).toFixed(2),
      hsn: i.hsn_code || '',
    })),
    payment_method: order.payment_method === 'cod' ? 'COD' : 'Prepaid',
    shipping_charges: ((order.shipping_fee_paise + order.cod_fee_paise) / 100).toFixed(2),
    total_discount: 0,
    sub_total: (order.grand_total_paise / 100).toFixed(2),
    length: pkg.lengthCm,
    breadth: pkg.breadthCm,
    height: pkg.heightCm,
    weight: (pkg.weightGrams / 1000).toFixed(3),
  };

  const created = await sr('POST', '/orders/create/adhoc', payload);
  const shipment =
    existing ||
    (await Shipment.create({
      order_id: order.id,
      provider: 'shiprocket',
      status: 'created',
      weight_grams: pkg.weightGrams,
      length_cm: pkg.lengthCm,
      breadth_cm: pkg.breadthCm,
      height_cm: pkg.heightCm,
    }));
  await shipment.update({ provider_order_id: String(created.order_id), provider_shipment_id: String(created.shipment_id) });

  // is_return is a required field in Shiprocket's docs (apidocs.shiprocket.in, assignAwb).
  const awbRes = await sr('POST', '/courier/assign/awb', { shipment_id: created.shipment_id, is_return: 0, ...(courierId ? { courier_id: courierId } : {}) });
  const awbData = awbRes?.response?.data;
  if (!awbData?.awb_code) throw Object.assign(new Error('Shiprocket did not assign an AWB. Check the wallet balance and courier availability in Shiprocket.'), { status: 502, expose: true });
  await shipment.update({
    awb: awbData.awb_code,
    courier_name: awbData.courier_name,
    status: 'awb_assigned',
    tracking_url: `https://shiprocket.co/tracking/${awbData.awb_code}`,
  });

  try {
    const pickup = await sr('POST', '/courier/generate/pickup', { shipment_id: [created.shipment_id] });
    await shipment.update({ status: 'pickup_scheduled', pickup_scheduled_at: pickup?.response?.pickup_scheduled_date ? new Date(pickup.response.pickup_scheduled_date) : new Date() });
  } catch (err) {
    logger.warn({ err: err.message }, 'pickup request failed; can be retried from Shiprocket');
  }
  try {
    const label = await sr('POST', '/courier/generate/label', { shipment_id: [created.shipment_id] });
    if (label?.label_url) await shipment.update({ label_url: label.label_url });
  } catch (err) {
    logger.warn({ err: err.message }, 'label generation failed');
  }
  await recordEvent(shipment, { status: shipment.status, rawStatus: 'Shipment created', description: `Booked with ${awbData.courier_name}`, occurredAt: new Date(), source: 'manual' });
  await issueInvoice(order.id);
  return shipment;
}

/** Admin fallback when Shiprocket is not used: courier name + AWB typed by the team. */
export async function addManualShipment(orderId, { courierName, awb, trackingUrl }, actorUserId) {
  const order = await Order.findByPk(orderId);
  if (!order) throw badRequest('Order not found.');
  if (!['packed', 'confirmed'].includes(order.status)) throw conflict('Only confirmed or packed orders can be shipped.');
  if (order.payment_method === 'prepaid' && order.payment_status !== 'paid') throw conflict('This prepaid order is not paid.');
  const dup = await Shipment.findOne({ where: { awb }, include: [{ model: Order, as: 'order', attributes: ['order_number'] }] });
  if (dup) throw conflict(`This AWB is already used on order ${dup.order?.order_number || ''}.`.replace(' .', '.'), { details: { awb: 'Already used on another order' } });
  const shipment = await Shipment.create({
    order_id: order.id,
    provider: 'manual',
    awb,
    courier_name: courierName,
    tracking_url: trackingUrl || null,
    status: 'picked_up',
  });
  await sequelize.transaction(async (transaction) => {
    if (order.status === 'confirmed') await transition(order, 'packed', { actor: 'admin', actorUserId, transaction });
  });
  await applyShipmentStatus(shipment, 'picked_up', { actor: 'admin', actorUserId, note: `Handed to ${courierName}` });
  await recordEvent(shipment, { status: 'picked_up', rawStatus: 'Picked up', description: `Handed to ${courierName}`, occurredAt: new Date(), source: 'manual' });
  return shipment;
}

export async function cancelShipment(shipmentId) {
  const shipment = await Shipment.findByPk(shipmentId);
  if (!shipment) throw badRequest('Shipment not found.');
  if (['picked_up', 'in_transit', 'out_for_delivery', 'delivered'].includes(shipment.status)) {
    throw conflict('The courier already has this parcel; it can no longer be cancelled here.');
  }
  if (shipment.provider === 'shiprocket' && shipment.provider_order_id && config.shiprocket.enabled) {
    await sr('POST', '/orders/cancel', { ids: [Number(shipment.provider_order_id)] });
  }
  await shipment.update({ status: 'cancelled' });
  return shipment;
}

// ---- Tracking ----------------------------------------------------------------------------

// Shiprocket status label -> our normalised shipment status. Exact matches only.
const STATUS_MAP = {
  'AWB ASSIGNED': 'awb_assigned',
  'LABEL GENERATED': 'awb_assigned',
  'PICKUP SCHEDULED': 'pickup_scheduled',
  'PICKUP GENERATED': 'pickup_scheduled',
  'PICKUP QUEUED': 'pickup_scheduled',
  'PICKUP RESCHEDULED': 'pickup_scheduled',
  'OUT FOR PICKUP': 'pickup_scheduled',
  'MANIFEST GENERATED': 'pickup_scheduled',
  'PICKUP EXCEPTION': 'pickup_scheduled',
  'PICKED UP': 'picked_up',
  SHIPPED: 'in_transit',
  'IN TRANSIT': 'in_transit',
  'IN TRANSIT-AT DESTINATION HUB': 'in_transit',
  'REACHED AT DESTINATION HUB': 'in_transit',
  'REACHED DESTINATION HUB': 'in_transit',
  DELAYED: 'in_transit',
  MISROUTED: 'in_transit',
  'OUT FOR DELIVERY': 'out_for_delivery',
  DELIVERED: 'delivered',
  UNDELIVERED: 'undelivered',
  'RTO INITIATED': 'rto_initiated',
  'RTO IN TRANSIT': 'rto_initiated',
  'RTO OFD': 'rto_initiated',
  'RTO NDR': 'rto_initiated',
  'RTO DELIVERED': 'rto_delivered',
  CANCELED: 'cancelled',
  CANCELLED: 'cancelled',
  LOST: 'lost',
  DAMAGED: 'lost',
  DESTROYED: 'lost',
};
export const normaliseStatus = (label) => STATUS_MAP[String(label || '').trim().toUpperCase().replace(/_/g, ' ')] || null;

export const SHIPMENT_STATUS_LABELS = {
  created: 'Shipment created',
  awb_assigned: 'Courier assigned',
  pickup_scheduled: 'Pickup scheduled',
  picked_up: 'Picked up',
  in_transit: 'In transit',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  undelivered: 'Delivery attempted',
  rto_initiated: 'Returning to seller',
  rto_delivered: 'Returned to seller',
  cancelled: 'Cancelled',
  lost: 'Lost in transit',
};

async function recordEvent(shipment, { status, rawStatus, location, description, occurredAt, source }) {
  const at = occurredAt instanceof Date && !Number.isNaN(occurredAt.getTime()) ? occurredAt : new Date();
  const dedupeKey = crypto.createHash('sha256').update(`${shipment.id}|${rawStatus}|${at.toISOString()}|${location || ''}`).digest('hex');
  try {
    await ShipmentEvent.create({
      shipment_id: shipment.id,
      status: status || 'in_transit',
      raw_status: rawStatus?.slice(0, 120),
      location: location?.slice(0, 160) || null,
      description: description?.slice(0, 300) || null,
      occurred_at: at,
      source,
      dedupe_key: dedupeKey,
    });
    return true;
  } catch (err) {
    if (err.name === 'SequelizeUniqueConstraintError') return false;
    throw err;
  }
}

// Shipment status changes drive the order status.
async function applyShipmentStatus(shipment, status, { actor = 'courier', actorUserId = null, note = null } = {}) {
  let notifyEvent = null;
  await sequelize.transaction(async (transaction) => {
    const order = await Order.findByPk(shipment.order_id, { transaction, lock: transaction.LOCK?.UPDATE });
    const items = await OrderItem.findAll({ where: { order_id: order.id }, transaction });
    const s = await Shipment.findByPk(shipment.id, { transaction });
    const patch = { status, last_synced_at: new Date() };

    if (['picked_up', 'in_transit'].includes(status) && ['packed', 'confirmed'].includes(order.status)) {
      if (order.status === 'confirmed') await transition(order, 'packed', { actor: 'system', transaction, note: 'Auto: courier scan' });
      await transition(order, 'shipped', { actor, actorUserId, note, transaction });
      for (const it of items) if (it.variant_id) await consume(it.variant_id, it.quantity, { refType: 'order', refId: order.id }, transaction);
      patch.shipped_at = new Date();
      notifyEvent = 'shipped';
    } else if (status === 'out_for_delivery' && order.status === 'shipped') {
      await transition(order, 'out_for_delivery', { actor, actorUserId, transaction });
      notifyEvent = 'out_for_delivery';
    } else if (status === 'undelivered' && order.status === 'out_for_delivery') {
      await transition(order, 'shipped', { actor, actorUserId, note: 'Delivery attempted', transaction });
      notifyEvent = 'undelivered';
    } else if (status === 'delivered' && ['shipped', 'out_for_delivery'].includes(order.status)) {
      await transition(order, 'delivered', { actor, actorUserId, transaction });
      patch.delivered_at = new Date();
      if (order.payment_method === 'cod') {
        order.payment_status = 'cod_collected';
        await order.save({ transaction });
        await Payment.update({ status: 'captured', captured_at: new Date() }, { where: { order_id: order.id, provider: 'cod' }, transaction });
      }
      notifyEvent = 'delivered';
    } else if (status === 'rto_initiated' && ['shipped', 'out_for_delivery'].includes(order.status)) {
      await transition(order, 'rto', { actor, actorUserId, transaction });
      notifyEvent = 'rto';
    } else if (status === 'rto_delivered' && order.status === 'rto') {
      await transition(order, 'rto_received', { actor, actorUserId, transaction });
      for (const it of items) if (it.variant_id) await restock(it.variant_id, it.quantity, { refType: 'order', refId: order.id, note: 'RTO received' }, transaction);
      if (order.payment_method === 'cod') {
        const settings = await getSettings();
        const user = await User.findByPk(order.user_id, { transaction });
        const rto = (user.rto_count || 0) + 1;
        await user.update({ rto_count: rto, cod_blocked: user.cod_blocked || rto >= settings.cod.blockAfterRtoCount }, { transaction });
        order.payment_status = 'cancelled';
        await order.save({ transaction });
      }
      notifyEvent = 'rto_received';
    }
    await s.update(patch, { transaction });
  });
  if (notifyEvent === 'shipped') await issueInvoice(shipment.order_id).catch((err) => logger.error({ err: err.message }, 'invoice failed'));
  if (notifyEvent) notifyOrder(shipment.order_id, notifyEvent);
}

/** Shiprocket webhook payload → events + status. Idempotent. */
export async function processTrackingPayload(payload, source = 'webhook') {
  const awb = String(payload?.awb || payload?.awb_code || '').trim();
  if (!awb) return { ignored: 'no awb' };
  const shipment = await Shipment.findOne({ where: { awb } });
  if (!shipment) return { ignored: 'unknown awb' };
  // A return pickup we booked: track it on its own row; it never moves the original order.
  if (shipment.provider === 'shiprocket-return') {
    const st = normaliseStatus(payload.shipment_status) || normaliseStatus(payload.current_status);
    for (const scan of Array.isArray(payload.scans) ? payload.scans : []) {
      await recordEvent(shipment, { status: normaliseStatus(scan['sr-status-label']) || 'in_transit', rawStatus: scan['sr-status-label'] || scan.activity, location: scan.location, description: scan.activity, occurredAt: scan.date ? new Date(String(scan.date).replace(' ', 'T') + '+05:30') : new Date(), source });
    }
    if (st) await shipment.update({ status: st, last_synced_at: new Date(), ...(st === 'delivered' ? { delivered_at: new Date() } : {}) });
    return { returnShipment: true, status: st };
  }
  if (payload.is_return === 1 || payload.is_return === true) return { ignored: 'reverse shipment' };

  const scans = Array.isArray(payload.scans) ? payload.scans : [];
  for (const scan of scans) {
    const label = scan['sr-status-label'] || scan.status || scan.activity;
    await recordEvent(shipment, {
      status: normaliseStatus(scan['sr-status-label']) || normaliseStatus(scan.status) || 'in_transit',
      rawStatus: label,
      location: scan.location,
      description: scan.activity,
      occurredAt: scan.date ? new Date(String(scan.date).replace(' ', 'T') + '+05:30') : new Date(),
      source,
    });
  }
  const current = normaliseStatus(payload.shipment_status) || normaliseStatus(payload.current_status);
  if (payload.etd) {
    const etd = new Date(String(payload.etd).replace(' ', 'T') + '+05:30');
    if (!Number.isNaN(etd.getTime())) await shipment.update({ expected_delivery_at: etd });
  }
  if (!scans.length && current) {
    await recordEvent(shipment, {
      status: current,
      rawStatus: payload.current_status,
      occurredAt: payload.current_timestamp ? new Date(String(payload.current_timestamp).replace(' ', 'T') + '+05:30') : new Date(),
      source,
    });
  }
  if (current && current !== shipment.status) await applyShipmentStatus(shipment, current, { actor: 'courier' });
  return { ok: true, status: current };
}

/** Polling fallback for shipments whose webhook may have been missed. */
export async function pollActiveShipments() {
  if (!config.shiprocket.enabled) return 0;
  const active = await Shipment.findAll({
    where: {
      provider: 'shiprocket',
      awb: { [Op.ne]: null },
      status: { [Op.notIn]: ['delivered', 'rto_delivered', 'cancelled', 'lost'] },
      [Op.or]: [{ last_synced_at: null }, { last_synced_at: { [Op.lt]: new Date(Date.now() - 2 * 3600e3) } }],
    },
    limit: 50,
  });
  for (const s of active) {
    try {
      await syncShipment(s);
    } catch (err) {
      logger.warn({ err: err.message, shipmentId: s.id }, 'tracking poll failed');
    }
  }
  return active.length;
}

export async function syncShipment(shipment) {
  if (shipment.provider !== 'shiprocket' || !shipment.awb) return { ignored: true };
  const data = await sr('GET', `/courier/track/awb/${encodeURIComponent(shipment.awb)}`);
  const td = data?.tracking_data || {};
  const track = td.shipment_track?.[0] || {};
  const scans = (td.shipment_track_activities || []).map((a) => ({
    date: a.date,
    status: a.status,
    activity: a.activity,
    location: a.location,
    'sr-status-label': a['sr-status-label'],
  }));
  await shipment.update({ last_synced_at: new Date(), ...(td.track_url ? { tracking_url: td.track_url } : {}) });
  return processTrackingPayload({ awb: shipment.awb, current_status: track.current_status, shipment_status: track.current_status, etd: td.etd, scans }, 'poll');
}

/** Admin manual status update for manual (non-Shiprocket) shipments. */
export async function manualShipmentUpdate(shipmentId, { status, location, note }, actorUserId) {
  const shipment = await Shipment.findByPk(shipmentId);
  if (!shipment) throw badRequest('Shipment not found.');
  if (!SHIPMENT_STATUS_LABELS[status]) throw badRequest('Unknown status.');
  await recordEvent(shipment, { status, rawStatus: SHIPMENT_STATUS_LABELS[status], location, description: note, occurredAt: new Date(), source: 'manual' });
  await applyShipmentStatus(shipment, status, { actor: 'admin', actorUserId, note });
  return shipment.reload();
}

// ---- Exceptions: failed deliveries (NDR), returns to us (RTO), return pickups, manifests -------
// Checked against Shiprocket's API reference on 31 Dec 2026 (apidocs.shiprocket.in: submitNdrAction,
// createReturnOrder, assignAwb, createManifest). Any error is shown to the admin with the Shiprocket
// panel as the fallback, and nothing in the order changes when a call fails.
export const SHIPROCKET_EXCEPTION_ENDPOINTS = {
  ndrAction: (awb) => `/ndr/${encodeURIComponent(awb)}/action`, // POST { action: 're-attempt' | 'return', comments }
  returnOrder: '/orders/create/return', // POST return order (pickup from the customer)
  manifestGenerate: '/manifests/generate', // POST { shipment_id: [..] } -> { manifest_url, status, error[] }
  assignAwb: '/courier/assign/awb', // POST { shipment_id, is_return } -> { awb_assign_status, response.data.awb_code }
};

const EXCEPTION_STATUSES = ['undelivered', 'rto_initiated', 'rto_delivered', 'lost'];

/** Shipments that need a person: delivery failed, coming back, or lost. Newest first. */
export async function listExceptions() {
  const rows = await Shipment.findAll({
    where: { status: { [Op.in]: EXCEPTION_STATUSES }, provider: { [Op.ne]: 'shiprocket-return' } },
    include: [
      { model: Order, as: 'order', attributes: ['id', 'order_number', 'status', 'payment_method', 'grand_total_paise', 'ship_name', 'ship_phone', 'ship_city', 'ship_pincode'] },
      { model: ShipmentEvent, as: 'events', separate: true, order: [['occurred_at', 'DESC']], limit: 1 },
    ],
    order: [['updated_at', 'DESC']],
    limit: 200,
  });
  return rows.map((s) => ({
    id: s.id,
    awb: s.awb,
    courier: s.courier_name,
    provider: s.provider,
    status: s.status,
    statusLabel: SHIPMENT_STATUS_LABELS[s.status] || s.status,
    lastEvent: s.events?.[0] ? { description: s.events[0].description || s.events[0].raw_status, location: s.events[0].location, at: s.events[0].occurred_at } : null,
    updatedAt: s.updated_at,
    order: s.order && { number: s.order.order_number, status: s.order.status, paymentMethod: s.order.payment_method, totalPaise: s.order.grand_total_paise, name: s.order.ship_name, phone: s.order.ship_phone, city: s.order.ship_city, pincode: s.order.ship_pincode },
  }));
}

/** Ask the courier to try again, or to bring the parcel back. */
export async function ndrAction(shipmentId, { action, comments }) {
  if (!config.shiprocket.enabled) throw badRequest('Shiprocket is not connected. Take this action in your courier panel.');
  const s = await Shipment.findByPk(shipmentId);
  if (!s?.awb || s.provider !== 'shiprocket') throw badRequest('This shipment was not booked through Shiprocket.');
  if (s.status !== 'undelivered') throw conflict('Only a failed delivery can be re-attempted or returned.');
  const res = await sr('POST', SHIPROCKET_EXCEPTION_ENDPOINTS.ndrAction(s.awb), { action: action === 'return' ? 'return' : 're-attempt', comments: (comments || (action === 'return' ? 'Return to origin' : 'Please re-attempt delivery')).slice(0, 200) });
  // 200 answers carry success: false (or no success at all for an unknown AWB) when Shiprocket refused.
  if (res && res.success === false) throw Object.assign(new Error(`Shiprocket did not accept this: ${res.message || res.Error || 'unknown reason'}. Use the NDR panel in Shiprocket.`), { status: 502, expose: true });
  if (res && res.success === undefined && /invalid awb/i.test(String(res.message || res.Error || ''))) throw Object.assign(new Error('Shiprocket does not recognise this AWB. Use the NDR panel in Shiprocket.'), { status: 502, expose: true });
  await recordEvent(s, { status: s.status, rawStatus: action === 'return' ? 'RTO REQUESTED' : 'REATTEMPT REQUESTED', description: action === 'return' ? 'Seller asked the courier to return the parcel' : 'Seller asked the courier to try again', occurredAt: new Date(), source: 'admin' });
  return { ok: true };
}

/** Courier pickup from the customer for an approved return. Stored as a separate return shipment. */
export async function createReturnPickup(returnRequest, actorUserId) {
  if (!config.shiprocket.enabled) throw badRequest('Shiprocket is not connected. Arrange the pickup in your courier panel.');
  const settings = await getSettings();
  const order = await Order.findByPk(returnRequest.order_id, { include: [{ model: User, as: 'user' }] });
  const existing = await Shipment.findOne({ where: { order_id: order.id, provider: 'shiprocket-return', status: { [Op.ne]: 'cancelled' } } });
  if (existing) throw conflict('A return pickup already exists for this order.');
  const items = returnRequest.items || [];
  const subTotal = items.reduce((s, i) => s + i.unitPaise * i.quantity, 0);
  const pkg = { lengthCm: 20, breadthCm: 15, heightCm: 10, weightGrams: 1000 };
  const st = settings.store;
  const payload = {
    order_id: `${order.order_number}-R${returnRequest.id}`,
    order_date: srDate(new Date()),
    pickup_customer_name: order.ship_name,
    pickup_address: [order.ship_line1, order.ship_line2, order.ship_landmark].filter(Boolean).join(', '),
    pickup_city: order.ship_city,
    pickup_state: order.ship_state,
    pickup_country: 'India',
    pickup_pincode: order.ship_pincode,
    pickup_email: order.contact_email || order.user?.email || st.supportEmail,
    pickup_phone: order.ship_phone.replace(/^\+91/, ''),
    shipping_customer_name: st.legalName || st.brandName,
    shipping_address: st.addressLine,
    shipping_city: st.city,
    shipping_state: st.state,
    shipping_country: 'India',
    shipping_pincode: st.pincode,
    shipping_phone: (st.supportPhone || '').replace(/\D/g, '').slice(-10),
    order_items: items.map((i) => ({ name: `${i.name} ${i.variantLabel}`.slice(0, 100), sku: String(i.orderItemId), units: i.quantity, selling_price: Math.round(i.unitPaise) / 100 })),
    payment_method: 'Prepaid',
    sub_total: subTotal / 100,
    length: pkg.lengthCm, breadth: pkg.breadthCm, height: pkg.heightCm, weight: pkg.weightGrams / 1000,
  };
  if (!st.addressLine || !st.pincode) throw badRequest('Add your business address and PIN code in Admin › Settings first; the courier brings the return there.');
  // Re-sending the same order_id returns the existing return order, so a retry never duplicates it.
  const created = await sr('POST', SHIPROCKET_EXCEPTION_ENDPOINTS.returnOrder, payload);
  const shipment = await Shipment.create({
    order_id: order.id, provider: 'shiprocket-return', provider_order_id: String(created.order_id || ''), provider_shipment_id: String(created.shipment_id || ''),
    awb: null, status: 'created', weight_grams: pkg.weightGrams, length_cm: pkg.lengthCm, breadth_cm: pkg.breadthCm, height_cm: pkg.heightCm,
  });
  // A return order has no courier yet: assign one the same way as a forward shipment (is_return: 1).
  if (created.shipment_id) {
    try {
      const awbRes = await sr('POST', SHIPROCKET_EXCEPTION_ENDPOINTS.assignAwb, { shipment_id: created.shipment_id, is_return: 1 });
      const awb = awbRes?.awb_assign_status === 1 ? awbRes?.response?.data?.awb_code : null;
      if (awb) await shipment.update({ awb, courier_name: awbRes.response.data.courier_name || null, status: 'awb_assigned', tracking_url: `https://shiprocket.co/tracking/${awb}` });
      else logger.warn({ order: order.order_number }, 'return created but no courier assigned; assign it in Shiprocket');
    } catch (err) {
      logger.warn({ err: err.message, order: order.order_number }, 'return created but courier assignment failed; assign it in Shiprocket');
    }
  }
  logger.info({ order: order.order_number, actorUserId }, 'return pickup created');
  return shipment;
}

/** One manifest (handover sheet) for the given shipments, for the courier at pickup. */
export async function generateManifest(shipmentIds) {
  if (!config.shiprocket.enabled) throw badRequest('Shiprocket is not connected.');
  // Only forward shipments with a courier and a pickup can go on a manifest (Shiprocket's rule).
  const rows = await Shipment.findAll({ where: { id: shipmentIds, provider: 'shiprocket', awb: { [Op.ne]: null } } });
  const ids = rows.map((s) => Number(s.provider_shipment_id)).filter(Boolean);
  if (!ids.length) throw badRequest('Select shipments booked through Shiprocket that already have a courier and a pickup.');
  let data;
  try {
    data = await sr('POST', SHIPROCKET_EXCEPTION_ENDPOINTS.manifestGenerate, { shipment_id: ids });
  } catch (err) {
    const already = err.body?.already_manifested_shipment_ids;
    if (already?.length) throw Object.assign(new Error(`${already.length} of these already have a manifest; download it from Shiprocket.`), { status: 409, expose: true });
    throw err;
  }
  const url = data?.manifest_url || null;
  if (!url) throw Object.assign(new Error(`Shiprocket made no manifest${data?.error?.length ? `: ${data.error.join('; ')}` : ''}.`), { status: 502, expose: true });
  if (url) await Shipment.update({ manifest_url: url }, { where: { id: rows.map((s) => s.id) } });
  return { url };
}

/** Shipments booked today or waiting for pickup: what goes on today's manifest. */
export async function pendingPickups() {
  const rows = await Shipment.findAll({
    where: { provider: 'shiprocket', status: { [Op.in]: ['awb_assigned', 'pickup_scheduled'] } },
    include: [{ model: Order, as: 'order', attributes: ['order_number', 'ship_name', 'ship_city'] }],
    order: [['created_at', 'ASC']],
  });
  return rows.map((s) => ({ id: s.id, awb: s.awb, courier: s.courier_name, status: s.status, statusLabel: SHIPMENT_STATUS_LABELS[s.status], labelUrl: s.label_url, manifestUrl: s.manifest_url, order: s.order && { number: s.order.order_number, name: s.order.ship_name, city: s.order.ship_city } }));
}
