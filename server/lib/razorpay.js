// Minimal Razorpay REST client (orders, payments, refunds) using the secret key on
// the server only. Docs: https://razorpay.com/docs/api/
import crypto from 'node:crypto';
import config from '../config.js';
import { safeEqual } from './crypto.js';

const BASE = 'https://api.razorpay.com/v1';

async function call(method, path, body) {
  if (!config.razorpay.enabled) throw Object.assign(new Error('Online payments are not configured.'), { status: 503, expose: true });
  const auth = Buffer.from(`${config.razorpay.keyId}:${config.razorpay.keySecret}`).toString('base64');
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(`Razorpay ${method} ${path} failed: ${data?.error?.description || res.status}`);
    err.provider = data?.error;
    throw err;
  }
  return data;
}

export const razorpay = {
  createOrder: ({ amountPaise, receipt, notes }) =>
    call('POST', '/orders', { amount: amountPaise, currency: 'INR', receipt, notes, payment_capture: 1 }),
  fetchPayment: (paymentId) => call('GET', `/payments/${encodeURIComponent(paymentId)}`),
  capturePayment: (paymentId, amountPaise) =>
    call('POST', `/payments/${encodeURIComponent(paymentId)}/capture`, { amount: amountPaise, currency: 'INR' }),
  fetchOrderPayments: (orderId) => call('GET', `/orders/${encodeURIComponent(orderId)}/payments`),
  refund: (paymentId, amountPaise, notes) =>
    call('POST', `/payments/${encodeURIComponent(paymentId)}/refund`, { amount: amountPaise, speed: 'normal', notes }),
};

export function verifyCheckoutSignature(orderId, paymentId, signature) {
  const expected = crypto.createHmac('sha256', config.razorpay.keySecret).update(`${orderId}|${paymentId}`).digest('hex');
  return safeEqual(expected, signature);
}

export function verifyWebhookSignature(rawBody, signature) {
  if (!config.razorpay.webhookSecret || !signature) return false;
  const expected = crypto.createHmac('sha256', config.razorpay.webhookSecret).update(rawBody).digest('hex');
  return safeEqual(expected, signature);
}
