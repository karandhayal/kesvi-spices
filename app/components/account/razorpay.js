// Razorpay Checkout, loaded only on the pages that take payment, and only once.
import { api } from '../../lib/api.js';

const SRC = 'https://checkout.razorpay.com/v1/checkout.js';
let loading = null;

export function loadRazorpay() {
  if (typeof window === 'undefined') return Promise.reject(new Error('Payments open in the browser.'));
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${SRC}"]`);
      const s = existing || document.createElement('script');
      s.addEventListener('load', () => resolve(window.Razorpay));
      s.addEventListener('error', () => {
        loading = null;
        s.remove();
        reject(new Error('The payment window could not load. Check your internet connection and try again.'));
      });
      if (!existing) {
        s.src = SRC;
        s.async = true;
        document.head.appendChild(s);
      }
    });
  }
  return loading;
}

/**
 * Opens Razorpay for a payment returned by the API and verifies it on success.
 * Resolves { ok: true, orderNumber } or { ok: false, reason: 'dismissed' | 'failed' | 'unverified', message }.
 */
export async function payWithRazorpay(payment, { user } = {}) {
  if (!payment?.keyId || !payment?.razorpayOrderId) {
    return { ok: false, reason: 'failed', message: 'Online payment is unavailable right now.' };
  }
  const Razorpay = await loadRazorpay();
  return new Promise((resolve) => {
    let failure = null;
    let settled = false;
    const done = (v) => {
      if (!settled) {
        settled = true;
        resolve(v);
      }
    };
    const rzp = new Razorpay({
      key: payment.keyId,
      order_id: payment.razorpayOrderId,
      amount: payment.amountPaise,
      currency: payment.currency || 'INR',
      name: 'Parosa',
      description: `Order ${payment.orderNumber}`,
      image: '/brand/icon-192.png',
      prefill: {
        name: payment.prefill?.name || user?.name || '',
        email: payment.prefill?.email || user?.email || '',
        contact: payment.prefill?.contact || user?.phone || '',
      },
      notes: { order_number: payment.orderNumber },
      theme: { color: '#1D2B4F' },
      modal: {
        confirm_close: true,
        ondismiss: () => done({ ok: false, reason: failure ? 'failed' : 'dismissed', message: failure }),
      },
      handler: async (resp) => {
        try {
          const r = await api('/payments/razorpay/verify', {
            method: 'POST',
            body: {
              razorpayOrderId: resp.razorpay_order_id,
              razorpayPaymentId: resp.razorpay_payment_id,
              razorpaySignature: resp.razorpay_signature,
            },
          });
          done({ ok: true, orderNumber: r.orderNumber || payment.orderNumber, status: r.status });
        } catch (err) {
          done({
            ok: false,
            reason: 'unverified',
            message: `${err.message} If money was taken, your order will update by itself within a few minutes.`,
          });
        }
      },
    });
    // Razorpay keeps its window open after a failed attempt so the customer can try another
    // method; remember the reason and report it if they close the window.
    rzp.on('payment.failed', (resp) => {
      failure = resp?.error?.description || null;
    });
    rzp.open();
  });
}

/** Ask the server for a (new or reused) Razorpay order for an unpaid order, then open it. */
export async function retryPayment(orderNumber, opts) {
  const { payment } = await api(`/orders/${encodeURIComponent(orderNumber)}/pay`, { method: 'POST' });
  return payWithRazorpay(payment, opts);
}
