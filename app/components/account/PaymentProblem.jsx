// Shown when an online payment did not complete: retry on the same order, never a duplicate order.
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { retryPayment } from './razorpay.js';
import { BusyButton } from './kit.jsx';

const time = (d) => new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

export function PaymentProblem({ orderNumber, reason, expiresAt, user, title = "Payment didn't go through.", showOrderLink = true, onPaid, headingRef }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(reason || '');

  async function retry() {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      const r = await retryPayment(orderNumber, { user });
      if (r.ok) {
        if (onPaid) onPaid(r);
        else navigate(`/order/${r.orderNumber}/placed`, { replace: true });
        return;
      }
      setMessage(r.reason === 'dismissed' ? 'The payment window was closed before paying.' : r.message || '');
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="pay-problem-title" className="bg-dhundh px-5 py-5 md:px-6">
      <h2 id="pay-problem-title" ref={headingRef} tabIndex={-1} className="t-h3 outline-none">{title}</h2>
      <p className="mt-1.5 max-w-[56ch]">No money was taken, or it will be returned by your bank.</p>
      {expiresAt && (
        <p className="t-meta mt-1 text-slate">
          Your items are held for you until {time(expiresAt)}. After that the order is closed and they go back to your cart.
        </p>
      )}
      {message && (
        <p role="alert" className="t-meta mt-3 text-mirch">
          {message}
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
        <BusyButton busy={busy} onClick={retry}>Retry payment</BusyButton>
        {showOrderLink && (
          <Link to={`/account/orders/${orderNumber}`} className="font-semibold underline">
            See order {orderNumber}
          </Link>
        )}
      </div>
    </section>
  );
}
