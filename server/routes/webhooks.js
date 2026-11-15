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

r.post('/shiprocket', express.json({ limit: '256kb' }), async (req, res) => {
  const token = req.get('x-api-key') || '';
  if (!config.shiprocket.webhookToken || !safeEqual(token, config.shiprocket.webhookToken)) return res.status(401).json({ error: 'unauthorized' });
  try {
    await processTrackingPayload(req.body, 'webhook');
  } catch (err) {
    logger.error({ err: err.message }, 'shiprocket webhook failed');
  }
  res.json({ ok: true });
});

export default r;
