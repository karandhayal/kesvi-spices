// Order notifications by email and WhatsApp, sent after the database change commits.
// Each attempt is logged in the notifications table; a failure never breaks the order.
import config from '../config.js';
import { Notification, Order, OrderItem, User } from '../models/index.js';
import { sendMail } from '../lib/mailer.js';
import { sendWhatsappTemplate } from '../lib/whatsapp.js';
import { formatINR } from '../lib/money.js';
import logger from '../lib/logger.js';
import { getSettings } from './settings.js';

// WhatsApp utility templates to create and get approved in Meta Business Manager.
// Body parameters are listed in order ({{1}}, {{2}}, …). See DEPLOY.md.
export const WHATSAPP_TEMPLATES = {
  placed: { name: 'parosa_order_placed', params: (o, n) => [n, o.order_number, formatINR(o.grand_total_paise)] },
  shipped: { name: 'parosa_order_shipped', params: (o, n) => [n, o.order_number] },
  out_for_delivery: { name: 'parosa_out_for_delivery', params: (o, n) => [n, o.order_number] },
  delivered: { name: 'parosa_order_delivered', params: (o, n) => [n, o.order_number] },
  cancelled: { name: 'parosa_order_cancelled', params: (o, n) => [n, o.order_number] },
  refund_initiated: { name: 'parosa_refund_initiated', params: (o, n) => [n, o.order_number] },
};

const COPY = {
  placed: (o) => ({
    subject: `Order ${o.order_number} placed`,
    lead: o.payment_method === 'cod'
      ? `Thank you. We have received your order. Please keep ${formatINR(o.grand_total_paise)} ready at delivery.`
      : `Thank you. We have received your payment of ${formatINR(o.grand_total_paise)} and your order is confirmed.`,
  }),
  shipped: (o) => ({ subject: `Order ${o.order_number} is on its way`, lead: 'Your order has left our unit. You can follow every step from My Orders.' }),
  out_for_delivery: (o) => ({ subject: `Order ${o.order_number} is out for delivery`, lead: 'Your order will reach you today.' }),
  undelivered: (o) => ({ subject: `We could not deliver order ${o.order_number}`, lead: 'The courier tried to deliver your order and will try again. Reply to this email if you need help.' }),
  delivered: (o) => ({ subject: `Order ${o.order_number} delivered`, lead: 'Your order has been delivered. If anything is not right, report it from the order page.' }),
  cancelled: (o) => ({
    subject: `Order ${o.order_number} cancelled`,
    lead: o.payment_status === 'paid' || o.payment_status === 'refunded' || o.payment_status === 'partially_refunded'
      ? 'Your order has been cancelled. Your refund has been started and will reach your original payment method in 5–7 working days.'
      : 'Your order has been cancelled. You have not been charged.',
  }),
  refund_initiated: (o) => ({ subject: `Refund started for order ${o.order_number}`, lead: 'Your refund has been started. Banks usually take 5–7 working days to show it.' }),
  refund_processed: (o) => ({ subject: `Refund completed for order ${o.order_number}`, lead: 'Your refund has been completed.' }),
  rto: (o) => ({ subject: `Order ${o.order_number} is returning to us`, lead: 'The courier could not deliver your order and is returning it to us. We will contact you.' }),
};

const firstName = (o, u) => (u?.name || o.ship_name || 'there').split(' ')[0];

async function log(row) {
  try {
    await Notification.create(row);
  } catch (err) {
    logger.error({ err: err.message }, 'notification log failed');
  }
}

/** Fire-and-forget. */
export function notifyOrder(orderId, event) {
  if (config.isTest && !process.env.TEST_NOTIFICATIONS) return;
  setImmediate(() => deliver(orderId, event).catch((err) => logger.error({ err: err.message, event }, 'notify failed')));
}

export async function deliver(orderId, event) {
  const settings = await getSettings();
  const order = await Order.findByPk(orderId, { include: [{ model: OrderItem, as: 'items' }, { model: User, as: 'user' }] });
  if (!order) return;
  const copy = COPY[event]?.(order);
  const url = `${config.appUrl}/account/orders/${order.order_number}`;
  const name = firstName(order, order.user);

  if (copy && settings.notifications.emailEnabled && (order.user?.email || order.contact_email)) {
    const to = order.user?.email || order.contact_email;
    try {
      const r = await sendMail({ to, subject: copy.subject, text: orderText(order, copy.lead, url, name), html: orderHtml(order, copy.lead, url, name, settings) });
      await log({ user_id: order.user_id, order_id: order.id, channel: 'email', template: event, status: 'sent', provider_message_id: r.id, sent_at: new Date() });
    } catch (err) {
      await log({ user_id: order.user_id, order_id: order.id, channel: 'email', template: event, status: 'failed', error: err.message.slice(0, 300) });
    }
  }

  const wa = WHATSAPP_TEMPLATES[event];
  const phone = order.user?.phone_verified_at ? order.user.phone : null;
  if (wa && phone && settings.notifications.whatsappEnabled) {
    try {
      const r = await sendWhatsappTemplate(phone, wa.name, wa.params(order, name), `${copy?.subject}. ${url}`);
      await log({ user_id: order.user_id, order_id: order.id, channel: 'whatsapp', template: event, status: r.skipped ? 'skipped' : 'sent', provider_message_id: r.id, sent_at: new Date() });
    } catch (err) {
      await log({ user_id: order.user_id, order_id: order.id, channel: 'whatsapp', template: event, status: 'failed', error: err.message.slice(0, 300) });
    }
  }

  // Owner alert for new orders and problems.
  const alertTo = settings.notifications.adminAlertEmail || config.adminAlertEmail;
  if (alertTo && ['placed', 'rto', 'undelivered', 'cancelled'].includes(event)) {
    try {
      await sendMail({
        to: alertTo,
        subject: `[Parosa] ${event.replace('_', ' ')}: ${order.order_number} · ${formatINR(order.grand_total_paise)} · ${order.payment_method.toUpperCase()}`,
        text: `${order.ship_name}, ${order.ship_city} ${order.ship_pincode}\n${order.items.map((i) => `${i.quantity} × ${i.product_name} ${i.variant_label}`).join('\n')}\n\n${config.appUrl}/admin/orders/${order.order_number}`,
      });
    } catch (err) {
      logger.warn({ err: err.message }, 'admin alert failed');
    }
  }
}

function orderText(o, lead, url, name) {
  const lines = o.items.map((i) => `  ${i.quantity} × ${i.product_name} (${i.variant_label})  ${formatINR(i.line_total_paise)}`).join('\n');
  return `Hi ${name},\n\n${lead}\n\nOrder ${o.order_number}\n${lines}\n  Total: ${formatINR(o.grand_total_paise)}\n\nTrack or manage your order: ${url}\n\nParosa`;
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function orderHtml(o, lead, url, name, settings) {
  const rows = o.items
    .map((i) => `<tr><td style="padding:8px 0;border-bottom:1px solid #EEF1F6">${i.quantity} × ${esc(i.product_name)} <span style="color:#5B6478">${esc(i.variant_label)}</span></td><td align="right" style="padding:8px 0;border-bottom:1px solid #EEF1F6">${formatINR(i.line_total_paise)}</td></tr>`)
    .join('');
  return `<!doctype html><html><body style="margin:0;background:#EEF1F6;font-family:Arial,Helvetica,sans-serif;color:#1D2B4F">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:560px;background:#fff;border-radius:4px" cellpadding="0" cellspacing="0">
<tr><td style="padding:28px 28px 0;font-size:22px;font-weight:700">Parosa</td></tr>
<tr><td style="padding:16px 28px 0;font-size:16px;line-height:24px">Hi ${esc(name)},<br>${esc(lead)}</td></tr>
<tr><td style="padding:20px 28px 0;font-size:14px;color:#5B6478">Order ${esc(o.order_number)}</td></tr>
<tr><td style="padding:4px 28px 0"><table width="100%" style="font-size:15px">${rows}<tr><td style="padding:12px 0;font-weight:700">Total</td><td align="right" style="padding:12px 0;font-weight:700">${formatINR(o.grand_total_paise)}</td></tr></table></td></tr>
<tr><td style="padding:12px 28px 28px"><a href="${esc(url)}" style="display:inline-block;background:#1D2B4F;color:#fff;text-decoration:none;padding:12px 20px;border-radius:4px;font-weight:700">View order</a></td></tr>
<tr><td style="padding:0 28px 28px;font-size:12px;color:#5B6478">${esc(settings.store.legalName || 'Parosa')}${settings.store.supportPhone ? ` · ${esc(settings.store.supportPhone)}` : ''} · ${esc(settings.store.supportEmail)}</td></tr>
</table></td></tr></table></body></html>`;
}
