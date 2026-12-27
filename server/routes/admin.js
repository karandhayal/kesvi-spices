// Admin API, mounted at /api/admin. Every route requires an admin/staff session that
// has passed the authenticator (TOTP) check; every change is written to audit_log.
import { Router } from 'express';
import { Op, fn, col, literal } from 'sequelize';
import { z } from 'zod';
import config from '../config.js';
import logger from '../lib/logger.js';
import * as v from '../lib/validators.js';
import { validate } from '../middleware/validate.js';
import { requireAdmin } from '../middleware/session.js';
import { badRequest, notFound } from '../lib/errors.js';
import { imageUpload, saveProductImage } from '../lib/uploads.js';
import {
  AuditLog, Category, Coupon, InventoryMovement, Lead, Notification, Order, OrderItem, OrderStatusHistory, Payment, Product,
  ProductImage, Refund, ReturnRequest, Shipment, ShipmentEvent, Store, User, Variant, Address, sequelize,
} from '../models/index.js';
import { audit } from '../services/audit.js';
import { getSettings, updateSettingGroup } from '../services/settings.js';
import { transition, STATUS_LABELS } from '../services/orderState.js';
import * as orders from '../services/orders.js';
import * as shipping from '../services/shipping.js';
import { adjust, isBundle } from '../services/inventory.js';
import { renderInvoicePdf, issueInvoice } from '../services/invoices.js';
import { decideReturn, RETURN_REASONS } from '../services/returns.js';
import { notifyOrder } from '../services/notifications.js';
import { available, resetPopularityCache } from '../services/catalogue.js';
import { adminListReviews, decideReview, pendingReviewCount, REVIEW_STATUSES } from '../services/reviews.js';
import { adminFaqs, createFaq, updateFaq, deleteFaq } from '../services/faqs.js';
import { customerCode, parseCustomerCode } from '../lib/customerCode.js';
import { overview, customersWithStats, customersCsv, SEGMENTS } from '../services/analytics.js';
import * as rewards from '../services/rewards.js';
import * as autoPricing from '../services/autoPricing.js';


const r = Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const staff = requireAdmin('admin', 'staff');
const owner = requireAdmin('admin');
const paise = z.coerce.number().int().min(0).max(100_000_00);

r.use(staff);

// ---- Dashboard -------------------------------------------------------------------------

r.get('/summary', wrap(async (_req, res) => {
  const since = new Date(Date.now() - 30 * 86400e3);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const revenueWhere = { created_at: { [Op.gte]: since }, payment_status: { [Op.in]: ['paid', 'cod_collected', 'partially_refunded'] } };
  const [queues, todayCount, revenue, revenueOrders, lowStock, openReturns, newLeads] = await Promise.all([
    Order.findAll({ attributes: ['status', [fn('COUNT', col('id')), 'n']], where: { status: { [Op.in]: ['placed', 'confirmed', 'packed', 'shipped', 'out_for_delivery', 'rto', 'pending_payment'] } }, group: ['status'], raw: true }),
    Order.count({ where: { created_at: { [Op.gte]: today }, status: { [Op.notIn]: ['pending_payment', 'payment_failed'] } } }),
    Order.sum('grand_total_paise', { where: revenueWhere }),
    Order.count({ where: revenueWhere }),
    Variant.findAll({ where: { is_active: true, [Op.and]: literal('stock_on_hand - stock_reserved <= low_stock_threshold') }, include: [{ model: Product, as: 'product', attributes: ['name'] }], limit: 20 }),
    ReturnRequest.count({ where: { status: 'requested' } }),
    Lead.count({ where: { status: 'new' } }),
  ]);
  const pendingReviews = await pendingReviewCount();
  const shippingExceptions = await Shipment.count({ where: { status: 'undelivered', provider: 'shiprocket' } });
  const settings = await getSettings();
  const deliveryIssues = await Order.count({ where: { status: { [Op.in]: ['shipped', 'out_for_delivery'] } }, include: [{ model: Shipment, as: 'shipments', where: { status: 'undelivered' }, required: true }], distinct: true });
  res.json({
    queues: { ...Object.fromEntries(queues.map((q) => [q.status, Number(q.n)])), delivery_issues: deliveryIssues },
    todayOrders: todayCount,
    revenue30dPaise: revenue || 0,
    orders30d: revenueOrders,
    averageOrderPaise: revenueOrders ? Math.round((revenue || 0) / revenueOrders) : 0,
    lowStock: lowStock.map((vr) => ({ id: vr.id, sku: vr.sku, label: vr.label, product: vr.product?.name, available: available(vr) })),
    openReturns,
    newLeads,
    pendingReviews,
    shippingExceptions,
    integrations: {
      razorpay: config.razorpay.enabled,
      razorpayWebhook: Boolean(config.razorpay.webhookSecret),
      email: config.mail.enabled,
      whatsapp: config.whatsapp.enabled,
      shiprocket: config.shiprocket.enabled,
      shiprocketWebhook: Boolean(config.shiprocket.webhookToken),
      metaPixel: Boolean(config.meta.pixelId),
      metaCapi: config.meta.capiEnabled,
    },
    setupWarnings: [
      !settings.store.gstin && 'GSTIN is not set (Settings → Business details). Invoices need it.',
      !settings.store.fssaiLicense && 'FSSAI licence number is not set. It must appear on the site and invoices.',
      !settings.store.supportPhone && 'Support phone number is not set.',
      !settings.store.pincode && 'Pickup pincode is not set; delivery estimates use default days.',
    ].filter(Boolean),
  });
}));

// ---- Orders --------------------------------------------------------------------------------

const QUEUE_FILTERS = {
  to_confirm: { status: 'placed' },
  to_pack: { status: 'confirmed' },
  to_ship: { status: 'packed' },
  in_transit: { status: { [Op.in]: ['shipped', 'out_for_delivery'] } },
  delivered: { status: 'delivered' },
  problems: { status: { [Op.in]: ['rto', 'rto_received'] } },
  cancelled: { status: 'cancelled' },
  unpaid: { status: { [Op.in]: ['pending_payment', 'payment_failed'] } },
  delivery_issues: { status: { [Op.in]: ['shipped', 'out_for_delivery'] }, '$shipments.status$': 'undelivered' },
};

r.get(
  '/orders',
  validate({ query: z.object({ queue: z.enum(Object.keys(QUEUE_FILTERS)).optional(), q: z.string().trim().max(60).optional(), page: z.coerce.number().int().min(1).default(1), from: z.coerce.date().optional(), to: z.coerce.date().optional() }) }),
  wrap(async (req, res) => {
    const { queue, q, page, from, to } = req.validQuery;
    const where = queue ? { ...QUEUE_FILTERS[queue] } : { status: { [Op.notIn]: ['pending_payment', 'payment_failed'] } };
    if (from || to) where.created_at = { ...(from ? { [Op.gte]: from } : {}), ...(to ? { [Op.lt]: to } : {}) };
    const needsShipments = queue === 'delivery_issues';
    if (q) {
      const like = { [Op.like]: `%${q}%` };
      where[Op.or] = [{ order_number: like }, { ship_name: like }, { ship_phone: like }, { ship_pincode: q }];
    }
    const { rows, count } = await Order.findAndCountAll({
      where,
      include: [
        { model: OrderItem, as: 'items', attributes: ['product_name', 'variant_label', 'quantity'] },
        ...(needsShipments ? [{ model: Shipment, as: 'shipments', attributes: ['status'], required: true }] : []),
      ],
      subQuery: false,
      order: [['created_at', queue === 'to_confirm' || queue === 'to_pack' || queue === 'to_ship' ? 'ASC' : 'DESC']],
      limit: 25,
      offset: (page - 1) * 25,
      distinct: true,
    });
    res.json({
      total: count,
      page,
      orders: rows.map((o) => ({
        id: o.id, orderNumber: o.order_number, status: o.status, statusLabel: STATUS_LABELS[o.status], paymentMethod: o.payment_method,
        paymentStatus: o.payment_status, paymentStatusLabel: orders.PAYMENT_STATUS_LABELS[o.payment_status] || o.payment_status, grandTotalPaise: o.grand_total_paise, name: o.ship_name, city: o.ship_city,
        pincode: o.ship_pincode, createdAt: o.created_at,
        items: o.items.map((i) => `${i.quantity} × ${i.product_name} ${i.variant_label}`),
      })),
    });
  }),
);

async function loadAdminOrder(orderNumber) {
  const order = await Order.findOne({
    where: { order_number: orderNumber },
    include: [
      { model: OrderItem, as: 'items' },
      { model: OrderStatusHistory, as: 'history' },
      { model: Payment, as: 'payments' },
      { model: Refund, as: 'refunds' },
      { model: Shipment, as: 'shipments', include: [{ model: ShipmentEvent, as: 'events' }] },
      { model: ReturnRequest, as: 'returns' },
      { model: User, as: 'user' },
    ],
  });
  if (!order) throw notFound('Order not found.');
  return order;
}

r.get('/orders/:orderNumber', wrap(async (req, res) => {
  const o = await loadAdminOrder(String(req.params.orderNumber));
  const settings = await getSettings();
  const notifications = await Notification.findAll({ where: { order_id: o.id }, order: [['created_at', 'DESC']], limit: 30 });
  const customerOrders = await Order.count({ where: { user_id: o.user_id } });
  res.json({
    order: {
      ...(await orders.serializeOrderDetail(o)),
      id: o.id,
      adminNote: o.admin_note,
      customerNote: o.customer_note,
      billingGstin: o.billing_gstin,
      invoiceNumber: o.invoice_number,
      history: o.history.sort((a, b) => new Date(a.created_at) - new Date(b.created_at)).map((h) => ({ from: h.from_status, to: h.to_status, actor: h.actor_type, note: h.note, at: h.created_at })),
      payments: o.payments.map((p) => ({ id: p.id, provider: p.provider, providerOrderId: p.provider_order_id, providerPaymentId: p.provider_payment_id, amountPaise: p.amount_paise, status: p.status, method: p.method, error: p.error_description, at: p.created_at })),
      shipments: o.shipments.map((s) => ({ id: s.id, provider: s.provider, awb: s.awb, courier: s.courier_name, status: s.status, statusLabel: shipping.SHIPMENT_STATUS_LABELS[s.status], labelUrl: s.label_url, trackingUrl: s.tracking_url, weightGrams: s.weight_grams, events: s.events.sort((a, b) => new Date(b.occurred_at) - new Date(a.occurred_at)).map((e) => ({ status: e.status, raw: e.raw_status, location: e.location, description: e.description, at: e.occurred_at, source: e.source })) })),
      returnsDetail: o.returns.map((rr) => ({ id: rr.id, status: rr.status, reason: RETURN_REASONS[rr.reason], description: rr.description, items: rr.items, photos: (rr.photos || []).map((p) => `/api/private/${p}`), customerUpi: rr.customer_upi, refundPaise: rr.refund_paise, adminNote: rr.admin_note, at: rr.created_at })),
      customer: { id: o.user.id, name: o.user.name, email: o.user.email, phone: o.user.phone, phoneVerified: Boolean(o.user.phone_verified_at), codBlocked: o.user.cod_blocked, rtoCount: o.user.rto_count, orders: customerOrders },
      notifications: notifications.map((n) => ({ channel: n.channel, template: n.template, status: n.status, error: n.error, at: n.created_at })),
      package: shipping.packageDefaults(o.items, settings),
    },
    shiprocketEnabled: config.shiprocket.enabled,
  });
}));

r.post(
  '/orders/:orderNumber/transition',
  validate({ body: z.object({ to: z.enum(['confirmed', 'packed', 'cancelled']), note: z.string().trim().max(300).optional() }).strict() }),
  wrap(async (req, res) => {
    const order = await Order.findOne({ where: { order_number: String(req.params.orderNumber) } });
    if (!order) throw notFound();
    const before = order.status;
    if (req.body.to === 'cancelled') {
      await orders.cancelOrder(order, { actor: 'admin', actorUserId: req.user.id, reason: req.body.note || 'Cancelled by Parosa' });
      const shipment = await Shipment.findOne({ where: { order_id: order.id, status: { [Op.ne]: 'cancelled' } } });
      if (shipment) await shipping.cancelShipment(shipment.id).catch(() => null);
    } else {
      await sequelize.transaction((transaction) => transition(order, req.body.to, { actor: 'admin', actorUserId: req.user.id, note: req.body.note, transaction }));
    }
    await audit(req, 'order.transition', { entityType: 'order', entityId: order.order_number, before: { status: before }, after: { status: req.body.to, note: req.body.note } });
    res.json({ ok: true });
  }),
);

r.post(
  '/orders/:orderNumber/ship',
  validate({
    body: z.discriminatedUnion('mode', [
      z.object({ mode: z.literal('shiprocket'), weightGrams: z.coerce.number().int().min(50).max(50000), lengthCm: z.coerce.number().int().min(1).max(200), breadthCm: z.coerce.number().int().min(1).max(200), heightCm: z.coerce.number().int().min(1).max(200), courierId: z.coerce.number().int().optional() }).strict(),
      z.object({ mode: z.literal('manual'), courierName: z.string().trim().min(2).max(80), awb: z.string().trim().regex(/^[A-Za-z0-9-]{4,40}$/, 'Enter the AWB / tracking number'), trackingUrl: z.string().trim().url().max(500).optional().or(z.literal('')) }).strict(),
    ]),
  }),
  wrap(async (req, res) => {
    const order = await Order.findOne({ where: { order_number: String(req.params.orderNumber) } });
    if (!order) throw notFound();
    const s = req.body.mode === 'shiprocket'
      ? await shipping.createShipment(order.id, req.body, req.user.id)
      : await shipping.addManualShipment(order.id, req.body, req.user.id);
    await audit(req, 'shipment.create', { entityType: 'order', entityId: order.order_number, after: { mode: req.body.mode, awb: s.awb, courier: s.courier_name } });
    res.json({ ok: true, awb: s.awb });
  }),
);

r.post('/shipments/:id/sync', validate({ params: z.object({ id: v.id }) }), wrap(async (req, res) => {
  const s = await Shipment.findByPk(req.params.id);
  if (!s) throw notFound();
  res.json(await shipping.syncShipment(s));
}));

r.post('/shipments/:id/cancel', validate({ params: z.object({ id: v.id }) }), wrap(async (req, res) => {
  await shipping.cancelShipment(req.params.id);
  await audit(req, 'shipment.cancel', { entityType: 'shipment', entityId: req.params.id });
  res.json({ ok: true });
}));

r.post(
  '/shipments/:id/status',
  validate({ params: z.object({ id: v.id }), body: z.object({ status: z.enum(['in_transit', 'out_for_delivery', 'delivered', 'undelivered', 'rto_initiated', 'rto_delivered']), location: z.string().trim().max(160).optional(), note: z.string().trim().max(300).optional() }).strict() }),
  wrap(async (req, res) => {
    const s = await Shipment.findByPk(req.params.id);
    if (!s) throw notFound();
    if (s.provider === 'shiprocket' && config.shiprocket.enabled) throw badRequest('Shiprocket updates this shipment automatically. Use "Refresh tracking".');
    await shipping.manualShipmentUpdate(s.id, req.body, req.user.id);
    await audit(req, 'shipment.status', { entityType: 'shipment', entityId: s.id, after: req.body });
    res.json({ ok: true });
  }),
);

r.post(
  '/orders/:orderNumber/refund',
  owner,
  validate({ body: z.object({ amountPaise: paise.refine((n) => n > 0), reason: z.string().trim().min(2).max(300), method: z.enum(['gateway', 'upi', 'bank']).default('gateway'), reference: z.string().trim().max(120).optional() }).strict() }),
  wrap(async (req, res) => {
    const order = await Order.findOne({ where: { order_number: String(req.params.orderNumber) } });
    if (!order) throw notFound();
    if (req.body.method === 'gateway') {
      const payment = await Payment.findOne({ where: { order_id: order.id, status: { [Op.in]: ['captured', 'partially_refunded'] }, provider: 'razorpay' } });
      if (!payment) throw badRequest('No online payment to refund. Use UPI/bank and enter the reference.');
      await orders.refundPayment(order.id, payment.id, req.body.amountPaise, req.body.reason, req.user.id);
    } else {
      if (!req.body.reference) throw badRequest('Enter the UPI / bank transaction reference.');
      const already = (await Refund.sum('amount_paise', { where: { order_id: order.id, status: { [Op.ne]: 'failed' } } })) || 0;
      if (already + req.body.amountPaise > order.grand_total_paise) throw badRequest('Refund would exceed the order total.');
      await orders.recordManualRefund(order.id, { amountPaise: req.body.amountPaise, method: req.body.method, reference: req.body.reference, reason: req.body.reason, actorUserId: req.user.id });
    }
    await audit(req, 'refund.create', { entityType: 'order', entityId: order.order_number, after: { amountPaise: req.body.amountPaise, method: req.body.method } });
    res.json({ ok: true });
  }),
);

r.post('/orders/:orderNumber/note', validate({ body: z.object({ note: z.string().trim().max(2000) }).strict() }), wrap(async (req, res) => {
  const order = await Order.findOne({ where: { order_number: String(req.params.orderNumber) } });
  if (!order) throw notFound();
  const before = order.admin_note;
  await order.update({ admin_note: req.body.note });
  await audit(req, 'order.note', { entityType: 'order', entityId: order.order_number, before: { note: before }, after: { note: req.body.note } });
  res.json({ ok: true });
}));

r.post('/orders/:orderNumber/resend', validate({ body: z.object({ event: z.enum(['placed', 'shipped', 'out_for_delivery', 'delivered', 'cancelled']) }).strict() }), wrap(async (req, res) => {
  const order = await Order.findOne({ where: { order_number: String(req.params.orderNumber) } });
  if (!order) throw notFound();
  notifyOrder(order.id, req.body.event);
  res.json({ ok: true });
}));

r.get('/orders/:orderNumber/invoice', wrap(async (req, res) => {
  const order = await Order.findOne({ where: { order_number: String(req.params.orderNumber) } });
  if (!order) throw notFound();
  if (!order.invoice_number) {
    if (!['packed', 'shipped', 'out_for_delivery', 'delivered'].includes(order.status)) throw badRequest('Invoices are issued from the packed stage onwards.');
    await issueInvoice(order.id);
  }
  const pdf = await renderInvoicePdf(order.id);
  const fresh = await Order.findByPk(order.id);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${fresh.invoice_number.replaceAll('/', '-')}.pdf"`);
  res.send(pdf);
}));

// ---- Returns ---------------------------------------------------------------------------------

r.get('/returns', validate({ query: z.object({ status: z.enum(['requested', 'closed', 'rejected']).default('requested') }) }), wrap(async (req, res) => {
  const rows = await ReturnRequest.findAll({ where: { status: req.validQuery.status }, include: [{ model: Order, as: 'order', attributes: ['order_number', 'ship_name', 'payment_method', 'grand_total_paise'] }], order: [['created_at', 'ASC']], limit: 100 });
  res.json({ returns: rows.map((rr) => ({ id: rr.id, orderNumber: rr.order.order_number, name: rr.order.ship_name, paymentMethod: rr.order.payment_method, reason: RETURN_REASONS[rr.reason], items: rr.items, status: rr.status, at: rr.created_at })) });
}));

r.post(
  '/returns/:id/decide',
  owner,
  validate({ params: z.object({ id: v.id }), body: z.object({ decision: z.enum(['approve', 'reject']), refundPaise: paise.optional(), note: z.string().trim().max(500).optional(), manualReference: z.string().trim().max(120).optional() }).strict() }),
  wrap(async (req, res) => {
    const rr = await decideReturn(req.params.id, req.body, req.user.id);
    await audit(req, 'return.decide', { entityType: 'return', entityId: rr.id, after: req.body });
    res.json({ ok: true });
  }),
);

// ---- Catalogue (owner only) ---------------------------------------------------------------

const variantSchema = z
  .object({
    id: v.id.optional(),
    sku: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{2,40}$/, 'SKU: letters, numbers and dashes'),
    label: z.string().trim().min(1).max(40),
    netQtyValue: z.coerce.number().positive().max(100000).nullable().optional(),
    netQtyUnit: z.enum(['g', 'kg', 'ml', 'l']).nullable().optional(),
    mrpPaise: paise,
    pricePaise: paise.refine((n) => n > 0, 'Price must be more than zero'),
    weightGrams: z.coerce.number().int().min(1).max(50000),
    lengthCm: z.coerce.number().int().min(1).max(200),
    breadthCm: z.coerce.number().int().min(1).max(200),
    heightCm: z.coerce.number().int().min(1).max(200),
    lowStockThreshold: z.coerce.number().int().min(0).max(10000).default(5),
    isDefault: z.boolean().default(false),
    isActive: z.boolean().default(true),
    // What one pack costs us (product + pack). Used by automatic pricing.
    costPaise: paise.nullable().optional(),
    autoPrice: z.boolean().default(true),
  })
  .strict()
  .refine((x) => x.pricePaise <= x.mrpPaise, { message: 'Selling price cannot be more than MRP', path: ['pricePaise'] });

const productSchema = z
  .object({
    categoryId: v.id,
    name: z.string().trim().min(2).max(160),
    nameHi: z.string().trim().max(160).optional().nullable(),
    slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Slug: lowercase words joined by dashes').max(160),
    subtitle: z.string().trim().max(160).optional().nullable(),
    shortDescription: z.string().trim().max(300).optional().nullable(),
    color: z.enum(['haldi', 'mirch', 'aasmani', 'dhania', 'sarson', 'haze']).optional().nullable(),
    description: z.string().trim().max(10000).optional().nullable(),
    highlights: z.array(z.string().trim().min(1).max(120)).max(8).default([]),
    ingredients: z.string().trim().max(2000).optional().nullable(),
    storageInstructions: z.string().trim().max(1000).optional().nullable(),
    shelfLifeDays: z.coerce.number().int().min(1).max(3650).optional().nullable(),
    reorderDays: z.coerce.number().int().min(7).max(365).optional().nullable(),
    countryOfOrigin: z.string().trim().max(60).default('India'),
    hsnCode: z.string().trim().regex(/^(\d{4,8})?$/, 'HSN code is 4–8 digits').optional().nullable(),
    gstRateBp: z.coerce.number().int().refine((n) => [0, 500, 1200, 1800, 2800].includes(n), 'GST rate must be 0, 5, 12, 18 or 28%'),
    seoTitle: z.string().trim().max(70).optional().nullable(),
    seoDescription: z.string().trim().max(170).optional().nullable(),
    isActive: z.boolean().default(true),
    isFeatured: z.boolean().default(false),
    sortOrder: z.coerce.number().int().min(0).max(1000).default(0),
    variants: z.array(variantSchema).min(1, 'Add at least one pack size').max(12),
  })
  .strict();

const productRow = (b) => ({
  category_id: b.categoryId, name: b.name, name_hi: b.nameHi || null, slug: b.slug, subtitle: b.subtitle || null,
  short_description: b.shortDescription || null, color: b.color || null, description: b.description || null, highlights: b.highlights,
  ingredients: b.ingredients || null, storage_instructions: b.storageInstructions || null, shelf_life_days: b.shelfLifeDays || null, reorder_days: b.reorderDays || null,
  country_of_origin: b.countryOfOrigin, hsn_code: b.hsnCode || null, gst_rate_bp: b.gstRateBp, seo_title: b.seoTitle || null,
  seo_description: b.seoDescription || null, is_active: b.isActive, is_featured: b.isFeatured, sort_order: b.sortOrder,
});
const variantRow = (x, i) => ({
  sku: x.sku, label: x.label, net_qty_value: x.netQtyValue ?? null, net_qty_unit: x.netQtyUnit ?? null, mrp_paise: x.mrpPaise,
  price_paise: x.pricePaise, weight_grams: x.weightGrams, length_cm: x.lengthCm, breadth_cm: x.breadthCm, height_cm: x.heightCm,
  low_stock_threshold: x.lowStockThreshold, is_default: x.isDefault, is_active: x.isActive, sort_order: i,
  cost_paise: x.costPaise ?? null, auto_price: x.autoPrice,
});

const parseNote = (s) => {
  try {
    return s ? JSON.parse(s) : null;
  } catch {
    return null;
  }
};

function adminProduct(p) {
  return {
    id: p.id, categoryId: p.category_id, name: p.name, nameHi: p.name_hi, slug: p.slug, subtitle: p.subtitle,
    shortDescription: p.short_description, color: p.color, description: p.description, highlights: p.highlights || [], ingredients: p.ingredients,
    storageInstructions: p.storage_instructions, shelfLifeDays: p.shelf_life_days, reorderDays: p.reorder_days, countryOfOrigin: p.country_of_origin,
    hsnCode: p.hsn_code, gstRateBp: p.gst_rate_bp, seoTitle: p.seo_title, seoDescription: p.seo_description,
    isActive: p.is_active, isFeatured: p.is_featured, sortOrder: p.sort_order,
    images: (p.images || []).sort((a, b) => a.sort_order - b.sort_order).map((i) => ({ id: i.id, path: i.path, alt: i.alt })),
    variants: (p.variants || []).sort((a, b) => a.sort_order - b.sort_order).map((x) => ({
      id: x.id, sku: x.sku, label: x.label, netQtyValue: x.net_qty_value != null ? Number(x.net_qty_value) : null, netQtyUnit: x.net_qty_unit,
      mrpPaise: x.mrp_paise, pricePaise: x.price_paise, weightGrams: x.weight_grams, lengthCm: x.length_cm, breadthCm: x.breadth_cm,
      heightCm: x.height_cm, lowStockThreshold: x.low_stock_threshold, isDefault: x.is_default, isActive: x.is_active,
      stockOnHand: x.stock_on_hand, stockReserved: x.stock_reserved, available: available(x),
      costPaise: x.cost_paise, autoPrice: x.auto_price, pricing: parseNote(x.pricing_note),
    })),
    isAutoBundle: Boolean(p.is_auto_bundle),
  };
}

r.get('/categories', wrap(async (_req, res) => {
  const rows = await Category.findAll({ order: [['sort_order', 'ASC']] });
  res.json({ categories: rows.map((c) => ({ id: c.id, name: c.name, slug: c.slug, description: c.description, color: c.color, sortOrder: c.sort_order, isActive: c.is_active })) });
}));

const categorySchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(80),
  description: z.string().trim().max(1000).optional().nullable(),
  color: z.enum(['haldi', 'mirch', 'aasmani', 'dhania', 'sarson', 'haze']),
  sortOrder: z.coerce.number().int().min(0).max(1000).default(0),
  isActive: z.boolean().default(true),
}).strict();

r.post('/categories', owner, validate({ body: categorySchema }), wrap(async (req, res) => {
  const b = req.body;
  const c = await Category.create({ name: b.name, slug: b.slug, description: b.description || null, color: b.color, sort_order: b.sortOrder, is_active: b.isActive });
  await audit(req, 'category.create', { entityType: 'category', entityId: c.id, after: b });
  res.status(201).json({ id: c.id });
}));

r.put('/categories/:id', owner, validate({ params: z.object({ id: v.id }), body: categorySchema }), wrap(async (req, res) => {
  const c = await Category.findByPk(req.params.id);
  if (!c) throw notFound();
  const before = c.toJSON();
  const b = req.body;
  await c.update({ name: b.name, slug: b.slug, description: b.description || null, color: b.color, sort_order: b.sortOrder, is_active: b.isActive });
  await audit(req, 'category.update', { entityType: 'category', entityId: c.id, before, after: b });
  res.json({ ok: true });
}));

r.get('/products', wrap(async (_req, res) => {
  const rows = await Product.findAll({ include: [{ model: Variant, as: 'variants' }, { model: ProductImage, as: 'images' }, { model: Category, as: 'category' }], order: [['sort_order', 'ASC'], ['id', 'ASC']] });
  res.json({ products: rows.map((p) => ({ ...adminProduct(p), categoryName: p.category?.name })) });
}));

r.get('/products/:id', validate({ params: z.object({ id: v.id }) }), wrap(async (req, res) => {
  const p = await Product.findByPk(req.params.id, { include: [{ model: Variant, as: 'variants' }, { model: ProductImage, as: 'images' }] });
  if (!p) throw notFound();
  res.json({ product: adminProduct(p) });
}));

// With automatic pricing on, a saved cost changes the selling price straight away.
async function repriceAfterSave() {
  try {
    const out = await autoPricing.applyPrices();
    return out.skipped ? null : { updated: out.updated };
  } catch (err) {
    logger.warn({ err: err.message }, 'automatic repricing after save failed');
    return null;
  }
}

async function saveVariants(product, variants, transaction) {
  const existing = await Variant.findAll({ where: { product_id: product.id }, transaction });
  const keep = new Set();
  const hasDefault = variants.some((x) => x.isDefault);
  for (const [i, x] of variants.entries()) {
    const row = { ...variantRow(x, i), is_default: hasDefault ? x.isDefault : i === 0 };
    if (x.id) {
      const cur = existing.find((e) => e.id === x.id);
      if (!cur) throw badRequest(`Unknown pack size id ${x.id}`);
      await cur.update(row, { transaction });
      keep.add(cur.id);
    } else {
      const created = await Variant.create({ ...row, product_id: product.id, stock_on_hand: 0, stock_reserved: 0 }, { transaction });
      keep.add(created.id);
    }
  }
  // Pack sizes removed from the form are deactivated, not deleted (orders reference them).
  for (const e of existing) if (!keep.has(e.id)) await e.update({ is_active: false, is_default: false }, { transaction });
}

r.post('/products', owner, validate({ body: productSchema }), wrap(async (req, res) => {
  const p = await sequelize.transaction(async (transaction) => {
    const created = await Product.create(productRow(req.body), { transaction });
    await saveVariants(created, req.body.variants, transaction);
    return created;
  });
  await audit(req, 'product.create', { entityType: 'product', entityId: p.id, after: req.body });
  const pricing = await repriceAfterSave();
  res.status(201).json({ id: p.id, pricing });
}));

r.put('/products/:id', owner, validate({ params: z.object({ id: v.id }), body: productSchema }), wrap(async (req, res) => {
  const p = await Product.findByPk(req.params.id, { include: [{ model: Variant, as: 'variants' }] });
  if (!p) throw notFound();
  const before = adminProduct(p);
  await sequelize.transaction(async (transaction) => {
    await p.update(productRow(req.body), { transaction });
    await saveVariants(p, req.body.variants, transaction);
  });
  await audit(req, 'product.update', { entityType: 'product', entityId: p.id, before, after: req.body });
  const pricing = await repriceAfterSave();
  res.json({ ok: true, pricing });
}));

r.post('/products/:id/images', owner, imageUpload(6).array('images', 6), wrap(async (req, res) => {
  const p = await Product.findByPk(Number(req.params.id));
  if (!p) throw notFound();
  const alt = z.string().trim().min(3, 'Describe the image for screen readers (alt text)').max(200).parse(req.body.alt);
  let order = (await ProductImage.max('sort_order', { where: { product_id: p.id } })) ?? -1;
  const created = [];
  for (const f of req.files || []) {
    const saved = await saveProductImage(f.buffer);
    order += 1;
    created.push(await ProductImage.create({ product_id: p.id, path: saved.path, alt, width: saved.width, height: saved.height, sort_order: order }));
  }
  await audit(req, 'product.images.add', { entityType: 'product', entityId: p.id, after: { count: created.length } });
  res.status(201).json({ images: created.map((i) => ({ id: i.id, path: i.path, alt: i.alt })) });
}));

r.put('/products/:id/images', owner, validate({ params: z.object({ id: v.id }), body: z.object({ images: z.array(z.object({ id: v.id, alt: z.string().trim().min(3).max(200) }).strict()).max(20) }).strict() }), wrap(async (req, res) => {
  const current = await ProductImage.findAll({ where: { product_id: req.params.id } });
  const ids = new Set(req.body.images.map((i) => i.id));
  await sequelize.transaction(async (transaction) => {
    for (const img of current) if (!ids.has(img.id)) await img.destroy({ transaction });
    for (const [i, x] of req.body.images.entries()) await ProductImage.update({ alt: x.alt, sort_order: i }, { where: { id: x.id, product_id: req.params.id }, transaction });
  });
  await audit(req, 'product.images.update', { entityType: 'product', entityId: req.params.id });
  res.json({ ok: true });
}));

// ---- Inventory -----------------------------------------------------------------------------------

r.get('/inventory', wrap(async (_req, res) => {
  const rows = await Variant.findAll({ include: [{ model: Product, as: 'product', attributes: ['name', 'slug', 'is_active'] }], order: [['product_id', 'ASC'], ['sort_order', 'ASC']] });
  res.json({ variants: rows.map((x) => ({ id: x.id, sku: x.sku, label: x.label, product: x.product?.name, productActive: x.product?.is_active, isActive: x.is_active, onHand: x.stock_on_hand, reserved: x.stock_reserved, available: available(x), lowStockThreshold: x.low_stock_threshold })) });
}));

r.post(
  '/inventory/:variantId/adjust',
  validate({ params: z.object({ variantId: v.id }), body: z.object({ delta: z.coerce.number().int().min(-100000).max(100000).refine((n) => n !== 0), reason: z.enum(['restock', 'adjustment', 'damaged', 'count']), note: z.string().trim().max(255).optional() }).strict() }),
  wrap(async (req, res) => {
    const vr = await Variant.findByPk(req.params.variantId);
    if (!vr) throw notFound();
    if (await isBundle(vr.id)) throw badRequest('This combo has no stock of its own. Its stock follows the packs inside it; adjust those instead.');
    if (vr.stock_on_hand + req.body.delta < vr.stock_reserved) throw badRequest(`Stock cannot go below the ${vr.stock_reserved} units reserved for open orders.`);
    await sequelize.transaction((transaction) => adjust(vr.id, req.body.delta, { reason: req.body.reason, actorUserId: req.user.id, note: req.body.note }, transaction));
    await audit(req, 'inventory.adjust', { entityType: 'variant', entityId: vr.sku, before: { onHand: vr.stock_on_hand }, after: { delta: req.body.delta, reason: req.body.reason } });
    res.json({ ok: true });
  }),
);

r.get('/inventory/:variantId/movements', validate({ params: z.object({ variantId: v.id }) }), wrap(async (req, res) => {
  const rows = await InventoryMovement.findAll({ where: { variant_id: req.params.variantId }, order: [['created_at', 'DESC']], limit: 100 });
  res.json({ movements: rows.map((m) => ({ deltaOnHand: m.delta_on_hand, deltaReserved: m.delta_reserved, reason: m.reason, ref: m.ref_type ? `${m.ref_type}#${m.ref_id}` : null, note: m.note, at: m.created_at })) });
}));

// ---- Coupons ------------------------------------------------------------------------------------

const couponSchema = z
  .object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,40}$/, 'Code: 3–40 letters/numbers'),
    description: z.string().trim().max(200).optional().nullable(),
    type: z.enum(['percent', 'flat', 'free_shipping']),
    value: z.coerce.number().int().min(0).max(100_000_00),
    maxDiscountPaise: paise.optional().nullable(),
    minOrderPaise: paise.default(0),
    startsAt: z.coerce.date().optional().nullable(),
    expiresAt: z.coerce.date().optional().nullable(),
    usageLimitTotal: z.coerce.number().int().min(1).optional().nullable(),
    usageLimitPerUser: z.coerce.number().int().min(1).optional().nullable(),
    firstOrderOnly: z.boolean().default(false),
    isActive: z.boolean().default(true),
  })
  .strict()
  .refine((c) => c.type !== 'percent' || (c.value >= 1 && c.value <= 90), { message: 'Percent must be 1–90', path: ['value'] });
const couponRow = (b) => ({
  code: b.code, description: b.description || null, type: b.type, value: b.type === 'free_shipping' ? 0 : b.value,
  max_discount_paise: b.maxDiscountPaise ?? null, min_order_paise: b.minOrderPaise, starts_at: b.startsAt ?? null,
  expires_at: b.expiresAt ?? null, usage_limit_total: b.usageLimitTotal ?? null, usage_limit_per_user: b.usageLimitPerUser ?? null,
  first_order_only: b.firstOrderOnly, is_active: b.isActive,
});

r.get('/coupons', owner, wrap(async (_req, res) => {
  const rows = await Coupon.findAll({ order: [['created_at', 'DESC']] });
  res.json({ coupons: rows.map((c) => ({ id: c.id, code: c.code, description: c.description, type: c.type, value: c.value, maxDiscountPaise: c.max_discount_paise, minOrderPaise: c.min_order_paise, startsAt: c.starts_at, expiresAt: c.expires_at, usageLimitTotal: c.usage_limit_total, usageLimitPerUser: c.usage_limit_per_user, firstOrderOnly: c.first_order_only, isActive: c.is_active, usedCount: c.used_count })) });
}));
r.post('/coupons', owner, validate({ body: couponSchema }), wrap(async (req, res) => {
  const c = await Coupon.create(couponRow(req.body));
  await audit(req, 'coupon.create', { entityType: 'coupon', entityId: c.code, after: req.body });
  res.status(201).json({ id: c.id });
}));
r.put('/coupons/:id', owner, validate({ params: z.object({ id: v.id }), body: couponSchema }), wrap(async (req, res) => {
  const c = await Coupon.findByPk(req.params.id);
  if (!c) throw notFound();
  const before = c.toJSON();
  await c.update(couponRow(req.body));
  await audit(req, 'coupon.update', { entityType: 'coupon', entityId: c.code, before, after: req.body });
  res.json({ ok: true });
}));

// ---- Reviews (owner approves; nothing is public until approved) ----------------------------------

r.get('/reviews', owner, validate({ query: z.object({ status: z.enum(REVIEW_STATUSES).default('pending'), page: z.coerce.number().int().min(1).default(1) }) }), wrap(async (req, res) => {
  res.json(await adminListReviews(req.validQuery));
}));

r.post('/reviews/:id/decide', owner, validate({ params: z.object({ id: v.id }), body: z.object({ decision: z.enum(['approve', 'reject']), note: z.string().trim().max(300).optional() }).strict() }), wrap(async (req, res) => {
  const { review, before } = await decideReview(req.params.id, req.body, req.user.id);
  await audit(req, `review.${req.body.decision}`, { entityType: 'review', entityId: review.id, before: { status: before }, after: { status: review.status, note: req.body.note } });
  resetPopularityCache();
  res.json({ ok: true, status: review.status });
}));

// ---- FAQs: per product, or site-wide (productId null) ----------------------------------------------

const faqSchema = z.object({
  productId: v.id.nullable().optional(),
  question: z.string().trim().min(5).max(300),
  answer: z.string().trim().min(2).max(4000),
  sortOrder: z.coerce.number().int().min(0).max(1000).default(0),
  isActive: z.boolean().default(true),
}).strict();

r.get('/faqs', validate({ query: z.object({ productId: v.id.optional() }) }), wrap(async (req, res) => res.json({ faqs: await adminFaqs(req.validQuery.productId ?? null) })));
r.post('/faqs', owner, validate({ body: faqSchema }), wrap(async (req, res) => {
  const faq = await createFaq(req.body);
  await audit(req, 'faq.create', { entityType: 'faq', entityId: faq.id, after: faq });
  res.status(201).json({ faq });
}));
r.put('/faqs/:id', owner, validate({ params: z.object({ id: v.id }), body: faqSchema.omit({ productId: true }).partial() }), wrap(async (req, res) => {
  const { before, after } = await updateFaq(req.params.id, req.body);
  await audit(req, 'faq.update', { entityType: 'faq', entityId: req.params.id, before, after });
  res.json({ faq: after });
}));
r.delete('/faqs/:id', owner, validate({ params: z.object({ id: v.id }) }), wrap(async (req, res) => {
  const before = await deleteFaq(req.params.id);
  await audit(req, 'faq.delete', { entityType: 'faq', entityId: req.params.id, before });
  res.json({ ok: true });
}));

// ---- Customers -----------------------------------------------------------------------------------

r.get('/customers', owner, validate({ query: z.object({ q: z.string().trim().max(80).optional(), page: z.coerce.number().int().min(1).default(1), segment: z.enum(Object.keys(SEGMENTS)).default('all'), format: z.enum(['json', 'csv']).default('json') }) }), wrap(async (req, res) => {
  const { q, page, segment, format } = req.validQuery;
  const byCode = q ? parseCustomerCode(q) : null;
  let rows = await customersWithStats({ segment, q: byCode ? undefined : q });
  if (byCode) rows = rows.filter((r) => r.id === byCode);
  if (format === 'csv') {
    await audit(req, 'customers.export', { entityType: 'user', after: { segment, count: rows.length } });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="parosa-customers-${segment}-${new Date().toISOString().slice(0, 10)}.csv"`);
    return res.send(customersCsv(rows));
  }
  res.json({ total: rows.length, page, segments: SEGMENTS, customers: rows.slice((page - 1) * 30, page * 30) });
}));

r.get('/customers/:id', owner, validate({ params: z.object({ id: v.id }) }), wrap(async (req, res) => {
  const u = await User.findByPk(req.params.id);
  if (!u) throw notFound();
  const [addresses, userOrders] = await Promise.all([
    Address.findAll({ where: { user_id: u.id, deleted_at: null } }),
    Order.findAll({ where: { user_id: u.id }, order: [['created_at', 'DESC']], limit: 50 }),
  ]);
  res.json({
    points: (await getSettings()).rewards.enabled ? { balance: await rewards.balance(u.id), history: await rewards.history(u.id, { limit: 20 }), referralCode: rewards.referralCode(u.id) } : null,
    customer: { id: u.id, customerCode: customerCode(u.id), name: u.name, email: u.email, phone: u.phone, emailVerified: Boolean(u.email_verified_at), phoneVerified: Boolean(u.phone_verified_at), status: u.status, codBlocked: u.cod_blocked, rtoCount: u.rto_count, createdAt: u.created_at, lastLoginAt: u.last_login_at },
    addresses: addresses.map((a) => ({ id: a.id, text: `${a.full_name}, ${a.line1}, ${a.city} ${a.pincode}`, isDefault: a.is_default })),
    orders: userOrders.map((o) => ({ orderNumber: o.order_number, status: o.status, statusLabel: STATUS_LABELS[o.status], grandTotalPaise: o.grand_total_paise, paymentMethod: o.payment_method, createdAt: o.created_at })),
  });
}));

r.patch('/customers/:id', owner, validate({ params: z.object({ id: v.id }), body: z.object({ status: z.enum(['active', 'blocked']).optional(), codBlocked: z.boolean().optional() }).strict() }), wrap(async (req, res) => {
  const u = await User.findByPk(req.params.id);
  if (!u || u.role !== 'customer') throw notFound();
  const before = { status: u.status, codBlocked: u.cod_blocked };
  await u.update({ ...(req.body.status ? { status: req.body.status } : {}), ...(req.body.codBlocked !== undefined ? { cod_blocked: req.body.codBlocked } : {}) });
  await audit(req, 'customer.update', { entityType: 'user', entityId: u.id, before, after: req.body });
  res.json({ ok: true });
}));

r.post('/customers/:id/points', owner, validate({ params: z.object({ id: v.id }), body: z.object({ points: z.coerce.number().int().min(-100000).max(100000).refine((n) => n !== 0, 'Enter points to add or remove'), note: z.string().trim().min(3).max(200) }).strict() }), wrap(async (req, res) => {
  const u = await User.findByPk(req.params.id);
  if (!u || u.role !== 'customer') throw notFound();
  if (req.body.points < 0 && (await rewards.balance(u.id)) + req.body.points < 0) throw badRequest('That would take the balance below zero.');
  await rewards.adjustPoints(u.id, req.body.points, req.body.note);
  await audit(req, 'customer.points', { entityType: 'user', entityId: u.id, after: req.body });
  res.json({ balance: await rewards.balance(u.id) });
}));

// ---- Analytics ------------------------------------------------------------------------------------

r.get('/analytics', owner, validate({ query: z.object({ days: z.coerce.number().int().refine((d) => [7, 30, 90, 365].includes(d)).default(30) }) }), wrap(async (req, res) => {
  res.json(await overview({ days: req.validQuery.days }));
}));

// ---- Shipping exceptions, return pickups, manifests -------------------------------------------------

r.get('/shipping/exceptions', wrap(async (_req, res) => res.json({ shipments: await shipping.listExceptions(), shiprocket: config.shiprocket.enabled })));
r.get('/shipping/pickups', wrap(async (_req, res) => res.json({ shipments: await shipping.pendingPickups(), shiprocket: config.shiprocket.enabled })));

r.post('/shipments/:id/ndr', validate({ params: z.object({ id: v.id }), body: z.object({ action: z.enum(['reattempt', 'return']), comments: z.string().trim().max(200).optional() }).strict() }), wrap(async (req, res) => {
  await shipping.ndrAction(req.params.id, req.body);
  await audit(req, `shipment.ndr.${req.body.action}`, { entityType: 'shipment', entityId: req.params.id, after: req.body });
  res.json({ ok: true });
}));

r.post('/shipping/manifest', validate({ body: z.object({ shipmentIds: z.array(v.id).min(1).max(100) }).strict() }), wrap(async (req, res) => {
  const out = await shipping.generateManifest(req.body.shipmentIds);
  await audit(req, 'shipment.manifest', { entityType: 'shipment', after: { count: req.body.shipmentIds.length } });
  res.json(out);
}));

r.post('/returns/:id/pickup', validate({ params: z.object({ id: v.id }) }), wrap(async (req, res) => {
  const rr = await ReturnRequest.findByPk(req.params.id);
  if (!rr) throw notFound();
  if (rr.status === 'rejected') throw badRequest('This return was rejected.');
  const shipment = await shipping.createReturnPickup(rr, req.user.id);
  await audit(req, 'return.pickup', { entityType: 'return_request', entityId: rr.id, after: { shipmentId: shipment.id } });
  res.status(201).json({ shipmentId: shipment.id, awb: shipment.awb });
}));

// ---- Settings (incl. COD rules) --------------------------------------------------------------------

r.get('/settings', owner, wrap(async (_req, res) => res.json({ settings: await getSettings({ fresh: true }), states: v.INDIAN_STATES })));

r.put('/settings/:group', owner, validate({ params: z.object({ group: z.enum(['store', 'shipping', 'cod', 'orders', 'notifications', 'organic', 'reminders', 'rewards', 'pricing']) }) }), wrap(async (req, res) => {
  const { before, after } = await updateSettingGroup(req.params.group, req.body, req.user.id);
  await audit(req, `settings.${req.params.group}`, { entityType: 'settings', entityId: req.params.group, before, after });
  res.json({ settings: await getSettings({ fresh: true }) });
}));

// ---- Automatic pricing and combos (owner only) ---------------------------------------------------

r.get('/pricing/preview', owner, wrap(async (_req, res) => {
  const [prices, combos] = await Promise.all([autoPricing.previewPrices(), autoPricing.planCombos()]);
  const settings = await getSettings({ fresh: true });
  res.json({ ...prices, settings: settings.pricing, shiprocketConnected: config.shiprocket.enabled, combos: { candidates: combos.candidates, chosen: combos.chosen } });
}));

r.post('/pricing/apply', owner, wrap(async (req, res) => {
  const settings = await getSettings({ fresh: true });
  if (!settings.pricing.enabled) throw badRequest('Turn on automatic pricing first, then apply.');
  autoPricing.resetQuoteCache();
  const out = await autoPricing.applyPrices();
  resetPopularityCache();
  await audit(req, 'pricing.apply', { entityType: 'settings', entityId: 'pricing', after: { updated: out.updated, changes: out.changes?.slice(0, 50), combos: out.combos } });
  res.json(out);
}));

r.post('/pricing/combos', owner, wrap(async (req, res) => {
  const out = await autoPricing.applyCombos();
  await audit(req, 'pricing.combos', { entityType: 'settings', entityId: 'pricing', after: out });
  res.json(out);
}));

// ---- Stores (store finder) ----------------------------------------------------------------------------

const storeSchema = z.object({
  name: z.string().trim().min(2).max(120),
  address: z.string().trim().min(5).max(300),
  city: z.string().trim().min(2).max(80),
  state: z.enum(v.INDIAN_STATES),
  pincode: z.string().trim().regex(/^(\d{6})?$/).optional().nullable(),
  phone: z.string().trim().max(15).optional().nullable(),
  lat: z.coerce.number().min(6).max(38).optional().nullable(),
  lng: z.coerce.number().min(68).max(98).optional().nullable(),
  mapsUrl: z.string().trim().url().max(500).optional().nullable().or(z.literal('')),
  hours: z.string().trim().max(120).optional().nullable(),
  isActive: z.boolean().default(true),
}).strict();
const storeRow = (b) => ({ name: b.name, address: b.address, city: b.city, state: b.state, pincode: b.pincode || null, phone: b.phone || null, lat: b.lat ?? null, lng: b.lng ?? null, maps_url: b.mapsUrl || null, hours: b.hours || null, is_active: b.isActive });

r.get('/stores', owner, wrap(async (_req, res) => {
  const rows = await Store.findAll({ order: [['city', 'ASC']] });
  res.json({ stores: rows.map((s) => ({ id: s.id, name: s.name, address: s.address, city: s.city, state: s.state, pincode: s.pincode, phone: s.phone, lat: s.lat != null ? Number(s.lat) : null, lng: s.lng != null ? Number(s.lng) : null, mapsUrl: s.maps_url, hours: s.hours, isActive: s.is_active })) });
}));
r.post('/stores', owner, validate({ body: storeSchema }), wrap(async (req, res) => {
  const s = await Store.create(storeRow(req.body));
  await audit(req, 'store.create', { entityType: 'store', entityId: s.id, after: req.body });
  res.status(201).json({ id: s.id });
}));
r.put('/stores/:id', owner, validate({ params: z.object({ id: v.id }), body: storeSchema }), wrap(async (req, res) => {
  const s = await Store.findByPk(req.params.id);
  if (!s) throw notFound();
  await s.update(storeRow(req.body));
  await audit(req, 'store.update', { entityType: 'store', entityId: s.id, after: req.body });
  res.json({ ok: true });
}));
r.delete('/stores/:id', owner, validate({ params: z.object({ id: v.id }) }), wrap(async (req, res) => {
  await Store.destroy({ where: { id: req.params.id } });
  await audit(req, 'store.delete', { entityType: 'store', entityId: req.params.id });
  res.json({ ok: true });
}));

// ---- Leads (distributor, organic waitlist, contact) ------------------------------------------------------

r.get('/leads', validate({ query: z.object({ type: z.enum(['distributor', 'organic_waitlist', 'contact']).optional(), status: z.enum(['new', 'contacted', 'converted', 'closed']).optional() }) }), wrap(async (req, res) => {
  const where = {};
  if (req.validQuery.type) where.type = req.validQuery.type;
  if (req.validQuery.status) where.status = req.validQuery.status;
  const rows = await Lead.findAll({ where, order: [['created_at', 'DESC']], limit: 200 });
  res.json({ leads: rows.map((l) => ({ id: l.id, type: l.type, name: l.name, phone: l.phone, email: l.email, firmName: l.firm_name, city: l.city, state: l.state, gstin: l.gstin, message: l.message, status: l.status, adminNote: l.admin_note, at: l.created_at })) });
}));
r.patch('/leads/:id', validate({ params: z.object({ id: v.id }), body: z.object({ status: z.enum(['new', 'contacted', 'converted', 'closed']), adminNote: z.string().trim().max(500).optional() }).strict() }), wrap(async (req, res) => {
  const l = await Lead.findByPk(req.params.id);
  if (!l) throw notFound();
  await l.update({ status: req.body.status, ...(req.body.adminNote !== undefined ? { admin_note: req.body.adminNote } : {}) });
  await audit(req, 'lead.update', { entityType: 'lead', entityId: l.id, after: req.body });
  res.json({ ok: true });
}));

// ---- Audit log ---------------------------------------------------------------------------------------------

r.get('/audit-log', owner, validate({ query: z.object({ page: z.coerce.number().int().min(1).default(1) }) }), wrap(async (req, res) => {
  const { rows, count } = await AuditLog.findAndCountAll({ order: [['created_at', 'DESC']], limit: 50, offset: (req.validQuery.page - 1) * 50 });
  const users = await User.findAll({ where: { id: [...new Set(rows.map((x) => x.actor_user_id).filter(Boolean))] }, attributes: ['id', 'name', 'email'] });
  const who = new Map(users.map((u) => [u.id, u.name || u.email]));
  res.json({ total: count, page: req.validQuery.page, pageSize: 50, entries: rows.map((x) => ({ id: x.id, actor: who.get(x.actor_user_id) || x.actor_role, action: x.action, entity: x.entity_type ? `${x.entity_type} ${x.entity_id}` : null, before: x.before, after: x.after, at: x.created_at })) });
}));

export default r;
