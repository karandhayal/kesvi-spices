// Meta Conversions API: sends the Purchase event from the server so Meta still sees sales that
// the browser pixel misses (ad blockers, closed tabs, payment confirmed later by webhook).
// Only for customers who allowed ad-measurement cookies; personal data is SHA-256 hashed as
// Meta requires. The browser sends the same event with the same event_id, and Meta keeps one.
// POST https://graph.facebook.com/{version}/{pixel-id}/events  { data: [...], access_token }
import crypto from 'node:crypto';
import config from '../config.js';
import logger from './logger.js';
import { Order, OrderItem, User } from '../models/index.js';

export const CONSENT_COOKIE = 'parosa_consent';
const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex');
const norm = (v) => String(v || '').trim().toLowerCase();
const hashed = (v) => (v ? [sha256(v)] : undefined);

export const purchaseEventId = (orderNumber) => `purchase-${orderNumber}`;

/** What to keep from the request at checkout, for a customer who allowed ad cookies. */
export function attributionFromRequest(req) {
  if (!config.meta.pixelId || req.cookies?.[CONSENT_COOKIE] !== 'yes') return null;
  const clean = (v, max = 300) => (typeof v === 'string' && v ? v.slice(0, max) : undefined);
  return {
    fbp: clean(req.cookies?._fbp, 120),
    fbc: clean(req.cookies?._fbc, 300),
    ip: clean(req.ip, 64),
    ua: clean(req.get('user-agent'), 400),
    url: clean(req.get('referer'), 500),
  };
}

export function buildPurchaseEvent(order, attribution) {
  const user = order.user || {};
  const phoneDigits = String(order.ship_phone || user.phone || '').replace(/\D/g, '');
  const phone = phoneDigits.length === 10 ? `91${phoneDigits}` : phoneDigits;
  const items = order.items || [];
  const placedAt = order.placed_at ? new Date(order.placed_at) : new Date();
  return {
    event_name: 'Purchase',
    event_time: Math.floor(placedAt.getTime() / 1000),
    event_id: purchaseEventId(order.order_number),
    action_source: 'website',
    event_source_url: attribution.url || `${config.appUrl}/checkout`,
    user_data: {
      em: hashed(norm(order.contact_email || user.email)),
      ph: hashed(phone),
      external_id: hashed(String(order.user_id)),
      ct: hashed(norm(order.ship_city).replace(/[^a-z]/g, '')),
      st: hashed(norm(order.ship_state).replace(/[^a-z]/g, '')),
      zp: hashed(norm(order.ship_pincode)),
      country: hashed('in'),
      client_ip_address: attribution.ip,
      client_user_agent: attribution.ua,
      fbp: attribution.fbp,
      fbc: attribution.fbc,
    },
    custom_data: {
      currency: 'INR',
      value: Number((order.grand_total_paise / 100).toFixed(2)),
      order_id: order.order_number,
      content_type: 'product',
      content_ids: items.map((i) => String(i.variant_id)),
      contents: items.map((i) => ({ id: String(i.variant_id), quantity: i.quantity, item_price: Number((i.unit_price_paise / 100).toFixed(2)) })),
      num_items: items.reduce((n, i) => n + i.quantity, 0),
    },
  };
}

export async function sendPurchase(orderId) {
  if (!config.meta.capiEnabled) return { skipped: 'not configured' };
  const order = await Order.findByPk(orderId, { include: [{ model: OrderItem, as: 'items' }, { model: User, as: 'user' }] });
  if (!order?.ad_attribution) return { skipped: 'no consent' };
  let attribution;
  try {
    attribution = JSON.parse(order.ad_attribution);
  } catch {
    return { skipped: 'bad attribution' };
  }
  const body = { data: [buildPurchaseEvent(order, attribution)], access_token: config.meta.capiToken };
  if (config.meta.testEventCode) body.test_event_code = config.meta.testEventCode;
  const res = await fetch(`https://graph.facebook.com/${config.meta.apiVersion}/${config.meta.pixelId}/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Meta Conversions API failed (${res.status}): ${data?.error?.message || 'unknown error'}`);
  return { received: data?.events_received ?? null };
}

/** Fire-and-forget after an order is placed (COD) or paid (online). */
export function trackPurchase(orderId) {
  if (!config.meta.capiEnabled || config.isTest) return;
  setImmediate(() =>
    sendPurchase(orderId)
      .then((r) => r?.received != null && logger.info({ orderId, received: r.received }, 'meta purchase event sent'))
      .catch((err) => logger.error({ err: err.message, orderId }, 'meta purchase event failed')),
  );
}
