// Webhooks are authenticated by signature/token, not by cookies, and are exempt from
// the CSRF check. They always answer quickly; processing is idempotent.
import express, { Router } from 'express';
import config from '../config.js';
import { Payment, PaymentWebhookEvent, Refund } from '../models/index.js';
import { verifyWebhookSignature } from '../lib/razorpay.js';
import { safeEqual } from '../lib/crypto.js';
import logger from '../lib/logger.js';
import { settleRazorpayPayment, updateRefundStatus } from '../services/orders.js';
import { processTrackingPayload } from '../services/shipping.js';

const r = Router();

r.post('/razorpay', express.raw({ type: 'application/json', limit: '256kb' }), async (req, res) => {
  const raw = req.body instanceof Buffer ? req.body : Buffer.from('');
  if (!verifyWebhookSignature(raw, req.get('x-razorpay-signature'))) return res.status(400).json({ error: 'bad signature' });
  let event;
  try {
    event = JSON.parse(raw.toString('utf8'));
  } catch {
    return res.status(400).json({ error: 'bad json' });
  }
  const eventId = req.get('x-razorpay-event-id') || `${event.event}:${event.payload?.payment?.entity?.id || event.payload?.refund?.entity?.id || event.created_at}`;
  let record;
  try {
    record = await PaymentWebhookEvent.create({ provider: 'razorpay', event_id: eventId.slice(0, 80), event_type: String(event.event).slice(0, 60), payload: event });
  } catch (err) {
    if (err.name === 'SequelizeUniqueConstraintError') return res.json({ ok: true, duplicate: true });
    throw err;
  }
  try {
    const pay = event.payload?.payment?.entity;
    if (['payment.captured', 'payment.failed', 'order.paid'].includes(event.event) && pay?.order_id) {
      const payment = await Payment.findOne({ where: { provider: 'razorpay', provider_order_id: pay.order_id } });
      if (payment) await settleRazorpayPayment(payment, pay, 'gateway');
    }
    if (['refund.processed', 'refund.failed'].includes(event.event)) {
      const ref = event.payload?.refund?.entity;
      const refund = ref?.id ? await Refund.findOne({ where: { provider_refund_id: ref.id } }) : null;
      if (refund) {
        await refund.update({ status: event.event === 'refund.processed' ? 'processed' : 'failed', processed_at: event.event === 'refund.processed' ? new Date() : null });
        await updateRefundStatus(refund.order_id);
      }
    }
    await record.update({ processed_at: new Date() });
  } catch (err) {
    logger.error({ err: err.message, eventId }, 'razorpay webhook processing failed');
    await record.update({ error: String(err.message).slice(0, 300) });
  }
  res.json({ ok: true });
});

// Shiprocket refuses webhook URLs that contain "shiprocket", "kartrocket", "sr" or "kr",
// so the address given to Shiprocket is /api/webhooks/courier-tracking. The old path stays
// as an alias. When Shiprocket checks a new webhook it sends a request with no shipment in
// it; that gets a 200 so the webhook can be saved, but nothing is processed without the token.
async function trackingWebhook(req, res) {
  const token = req.get('x-api-key') || '';
  const authorised = Boolean(config.shiprocket.webhookToken) && safeEqual(token, config.shiprocket.webhookToken);
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const hasShipment = Boolean(body.awb || body.awb_code || body.shipment_id || body.order_id);
  if (!hasShipment) return res.json({ ok: true });
  if (!authorised) return res.status(401).json({ error: 'unauthorized' });
  try {
    await processTrackingPayload(body, 'webhook');
  } catch (err) {
    logger.error({ err: err.message }, 'courier tracking webhook failed');
  }
  res.json({ ok: true });
}
const trackingJson = express.json({ limit: '256kb', type: () => true });
r.post('/courier-tracking', trackingJson, trackingWebhook);
r.post('/shiprocket', trackingJson, trackingWebhook);

export default r;
