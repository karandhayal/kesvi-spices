// Retention messages: abandoned cart, back in stock, review request, reorder reminder.
// Each is sent once (a column or row marks it), only to customers who have not switched
// reminders off, and every email carries a one-click unsubscribe link.
import crypto from 'node:crypto';
import { Op } from 'sequelize';
import config from '../config.js';
import { Cart, CartItem, Notification, Order, OrderItem, Product, Review, StockAlert, User, Variant, sequelize } from '../models/index.js';
import { sendMail } from '../lib/mailer.js';
import { sendWhatsappTemplate } from '../lib/whatsapp.js';
import { formatINR } from '../lib/money.js';
import logger from '../lib/logger.js';
import { getSettings } from './settings.js';
import { available } from './catalogue.js';

// WhatsApp templates (Marketing category) to get approved in Meta Business Manager. See DEPLOY.md.
export const REMINDER_TEMPLATES = {
  cart: { name: 'parosa_cart_reminder', params: (name) => [name] },
  back_in_stock: { name: 'parosa_back_in_stock', params: (name, product) => [name, product] },
  review_request: { name: 'parosa_review_request', params: (name, orderNumber) => [name, orderNumber] },
  reorder: { name: 'parosa_reorder_reminder', params: (name, product) => [name, product] },
};

// ---- Unsubscribe links: signed, no login needed ------------------------------------------------
const sign = (s) => crypto.createHmac('sha256', config.secret).update(`unsub:${s}`).digest('base64url').slice(0, 22);
export const unsubscribeToken = (userId) => `${userId}.${sign(String(userId))}`;
export function readUnsubscribeToken(token) {
  const [id, mac] = String(token || '').split('.');
  if (!/^\d{1,10}$/.test(id || '') || !mac) return null;
  const expected = sign(id);
  if (mac.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
  return Number(id);
}
export async function unsubscribe(token) {
  const id = readUnsubscribeToken(token);
  if (!id) return false;
  await User.update({ reminders_opt_in: false, marketing_opt_in: false }, { where: { id } });
  return true;
}

const firstName = (u) => (u?.name || 'there').split(' ')[0];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function html({ name, lead, lines = [], cta, url, unsubUrl, settings }) {
  const rows = lines.map((l) => `<tr><td style="padding:6px 0;border-bottom:1px solid #EEF1F6;font-size:15px">${esc(l)}</td></tr>`).join('');
  return `<!doctype html><html><body style="margin:0;background:#EEF1F6;font-family:Arial,Helvetica,sans-serif;color:#1D2B4F">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:560px;background:#fff;border-radius:4px" cellpadding="0" cellspacing="0">
<tr><td style="padding:28px 28px 0;font-size:22px;font-weight:700">Parosa</td></tr>
<tr><td style="padding:16px 28px 0;font-size:16px;line-height:24px">Hi ${esc(name)},<br>${esc(lead)}</td></tr>
${rows ? `<tr><td style="padding:12px 28px 0"><table width="100%">${rows}</table></td></tr>` : ''}
<tr><td style="padding:20px 28px 28px"><a href="${esc(url)}" style="display:inline-block;background:#1D2B4F;color:#fff;text-decoration:none;padding:12px 20px;border-radius:4px;font-weight:700">${esc(cta)}</a></td></tr>
<tr><td style="padding:0 28px 28px;font-size:12px;color:#5B6478">${esc(settings.store.legalName || 'Parosa')} · You get these because you shop with us. <a href="${esc(unsubUrl)}" style="color:#5B6478">Stop reminders</a></td></tr>
</table></td></tr></table></body></html>`;
}

/** Email (and WhatsApp when the number is verified). Logged in notifications; never throws. */
export async function sendReminder(user, kind, { subject, lead, lines, cta, path, waParams, orderId = null, email = null }) {
  const settings = await getSettings();
  const url = `${config.appUrl}${path}`;
  const unsubUrl = user ? `${config.appUrl}/unsubscribe?t=${unsubscribeToken(user.id)}` : `${config.appUrl}/account`;
  const to = email || user?.email;
  let sent = false;
  if (to && settings.notifications.emailEnabled) {
    try {
      const name = firstName(user);
      const text = `Hi ${name},\n\n${lead}\n\n${(lines || []).join('\n')}\n\n${cta}: ${url}\n\nStop reminders: ${unsubUrl}\nParosa`;
      const r = await sendMail({ to, subject, text, html: html({ name, lead, lines, cta, url, unsubUrl, settings }) });
      await Notification.create({ user_id: user?.id ?? null, order_id: orderId, channel: 'email', template: kind, status: 'sent', provider_message_id: r.id, sent_at: new Date() });
      sent = true;
    } catch (err) {
      await Notification.create({ user_id: user?.id ?? null, order_id: orderId, channel: 'email', template: kind, status: 'failed', error: String(err.message).slice(0, 300) }).catch(() => {});
    }
  }
  const wa = REMINDER_TEMPLATES[kind];
  if (wa && user?.phone && user.phone_verified_at && settings.notifications.whatsappEnabled) {
    try {
      const r = await sendWhatsappTemplate(user.phone, wa.name, waParams || [firstName(user)], `${subject}. ${url}`);
      await Notification.create({ user_id: user.id, order_id: orderId, channel: 'whatsapp', template: kind, status: r.skipped ? 'skipped' : 'sent', provider_message_id: r.id, sent_at: new Date() });
      sent = true;
    } catch (err) {
      await Notification.create({ user_id: user.id, order_id: orderId, channel: 'whatsapp', template: kind, status: 'failed', error: String(err.message).slice(0, 300) }).catch(() => {});
    }
  }
  return sent;
}

const optedIn = { status: 'active', reminders_opt_in: true };

// ---- Abandoned cart --------------------------------------------------------------------------

/** Logged-in carts untouched for N hours (but under 3 days), with something in stock, once per cart change. */
export async function remindAbandonedCarts(now = new Date()) {
  const settings = await getSettings();
  if (!settings.reminders.cartEnabled) return 0;
  const idleSince = new Date(now - settings.reminders.cartDelayHours * 3600e3);
  const notOlder = new Date(now - 72 * 3600e3);
  const carts = await Cart.findAll({
    where: {
      user_id: { [Op.ne]: null },
      updated_at: { [Op.lte]: idleSince, [Op.gte]: notOlder },
      [Op.or]: [{ reminded_at: null }, { reminded_at: { [Op.lt]: sequelize.col('Cart.updated_at') } }],
    },
    include: [
      { model: User, as: 'user', where: optedIn },
      { model: CartItem, as: 'items', required: true, include: [{ model: Variant, as: 'variant', include: [{ model: Product, as: 'product' }] }] },
    ],
    limit: 200,
  });
  let n = 0;
  for (const cart of carts) {
    const inStock = cart.items.filter((i) => i.variant?.is_active && i.variant.product?.is_active && available(i.variant) > 0);
    // Skip if they ordered after leaving the cart.
    const ordered = await Order.count({ where: { user_id: cart.user_id, created_at: { [Op.gte]: cart.updated_at } } });
    // Mark first (silent: keeps updated_at), so a slow send never causes a second reminder.
    await Cart.update({ reminded_at: now }, { where: { id: cart.id }, silent: true });
    if (!inStock.length || ordered) continue;
    const lines = inStock.slice(0, 5).map((i) => `${i.quantity} × ${i.variant.product.name} (${i.variant.label}) · ${formatINR(i.variant.price_paise * i.quantity)}`);
    if (await sendReminder(cart.user, 'cart', { subject: 'You left something in your cart', lead: 'Your cart is saved. Finish your order whenever you are ready.', lines, cta: 'Go to my cart', path: '/cart' })) n++;
  }
  return n;
}

// ---- Back in stock --------------------------------------------------------------------------

export async function subscribeStockAlert({ variantId, user, email }) {
  const variant = await Variant.findOne({ where: { id: variantId, is_active: true }, include: [{ model: Product, as: 'product', where: { is_active: true } }] });
  if (!variant) return { ok: false, reason: 'not_found' };
  if (available(variant) > 0) return { ok: false, reason: 'in_stock' };
  const where = user ? { variant_id: variantId, user_id: user.id } : { variant_id: variantId, email };
  const [alert, created] = await StockAlert.findOrCreate({ where, defaults: { ...where, notified_at: null } });
  if (!created && alert.notified_at) await alert.update({ notified_at: null }); // ask again after a past alert
  return { ok: true };
}

export async function sendBackInStock() {
  const settings = await getSettings();
  if (!settings.reminders.backInStockEnabled) return 0;
  const alerts = await StockAlert.findAll({
    where: { notified_at: null },
    include: [{ model: Variant, as: 'variant', include: [{ model: Product, as: 'product' }] }, { model: User, as: 'user', required: false }],
    limit: 500,
  });
  let n = 0;
  for (const a of alerts) {
    const v = a.variant;
    if (!v?.is_active || !v.product?.is_active || available(v) <= 0) continue;
    if (a.user && (a.user.status !== 'active' || !a.user.reminders_opt_in)) {
      await a.update({ notified_at: new Date() });
      continue;
    }
    await a.update({ notified_at: new Date() });
    const product = `${v.product.name} ${v.label}`;
    if (await sendReminder(a.user, 'back_in_stock', {
      email: a.user ? null : a.email,
      subject: `${product} is back in stock`,
      lead: `You asked us to tell you: ${product} is back in stock at ${formatINR(v.price_paise)}.`,
      cta: 'Buy now',
      path: `/products/${v.product.slug}`,
      waParams: [firstName(a.user), product],
    })) n++;
  }
  return n;
}

// ---- Review request and reorder reminder (after delivery) ------------------------------------

export async function requestReviews(now = new Date()) {
  const settings = await getSettings();
  if (!settings.reminders.reviewRequestEnabled) return 0;
  const before = new Date(now - settings.reminders.reviewRequestDays * 86400e3);
  const orders = await Order.findAll({
    where: { status: 'delivered', review_requested_at: null, delivered_at: { [Op.lte]: before, [Op.gte]: new Date(now - 30 * 86400e3) } },
    include: [{ model: User, as: 'user', where: optedIn }, { model: OrderItem, as: 'items' }],
    limit: 200,
  });
  let n = 0;
  for (const o of orders) {
    await o.update({ review_requested_at: now });
    const reviewed = new Set((await Review.findAll({ where: { user_id: o.user_id }, attributes: ['product_id'] })).map((r) => r.product_id));
    const todo = o.items.filter((i) => i.product_id && !reviewed.has(i.product_id));
    if (!todo.length) continue;
    const first = await Product.findByPk(todo[0].product_id, { attributes: ['slug'] });
    if (await sendReminder(o.user, 'review_request', {
      orderId: o.id,
      subject: 'How was your Parosa order?',
      lead: 'A few words from you help other families choose. It takes a minute.',
      lines: todo.slice(0, 5).map((i) => i.product_name),
      cta: 'Write a review',
      path: first ? `/products/${first.slug}#reviews` : '/account/orders',
      waParams: [firstName(o.user), o.order_number],
    })) n++;
  }
  return n;
}

/** Products with a reorder interval (Admin > Products) get one nudge per delivered order. */
export async function remindReorders(now = new Date()) {
  const settings = await getSettings();
  if (!settings.reminders.reorderEnabled) return 0;
  const orders = await Order.findAll({
    where: { status: 'delivered', reorder_reminded_at: null, delivered_at: { [Op.gte]: new Date(now - 180 * 86400e3) } },
    include: [{ model: User, as: 'user', where: optedIn }, { model: OrderItem, as: 'items', include: [{ model: Product, as: 'product', required: false }] }],
    limit: 300,
  });
  let n = 0;
  for (const o of orders) {
    const due = o.items.filter((i) => i.product?.reorder_days && i.product.is_active && new Date(o.delivered_at).getTime() + i.product.reorder_days * 86400e3 <= now.getTime());
    if (!due.length) continue;
    await o.update({ reorder_reminded_at: now });
    // Skip if they already bought it again since.
    const again = await OrderItem.count({ where: { product_id: due.map((i) => i.product_id) }, include: [{ model: Order, as: 'order', where: { user_id: o.user_id, id: { [Op.ne]: o.id }, created_at: { [Op.gt]: o.delivered_at } } }] });
    if (again) continue;
    const name = due[0].product.name;
    if (await sendReminder(o.user, 'reorder', {
      orderId: o.id,
      subject: `Time to restock ${name.toLowerCase()}?`,
      lead: `Your last pack of ${name.toLowerCase()} from order ${o.order_number} may be running low. Reorder in one tap from your orders.`,
      lines: due.slice(0, 5).map((i) => `${i.product_name} (${i.variant_label})`),
      cta: 'Reorder',
      path: `/account/orders/${o.order_number}`,
      waParams: [firstName(o.user), name],
    })) n++;
  }
  return n;
}

export async function runReminders() {
  const out = {
    carts: await remindAbandonedCarts(),
    backInStock: await sendBackInStock(),
    reviews: await requestReviews(),
    reorders: await remindReorders(),
  };
  if (Object.values(out).some(Boolean)) logger.info(out, 'reminders sent');
  return out;
}
