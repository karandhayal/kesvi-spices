import { useEffect, useState } from 'react';
import { track, rupeesValue } from '../lib/pixel.js';
import { Link, redirect, useParams, useRouteLoaderData } from 'react-router';
import { motion, useReducedMotion } from 'framer-motion';
import { api } from '../lib/api.js';
import { rupees } from '../lib/format.js';
import { noindex } from '../lib/seo.js';
import { Button } from '../components/ui.jsx';
import { AddressLines } from '../components/account/AddressForm.jsx';
import { OrderItems } from '../components/account/OrderBits.jsx';
import { PaymentProblem } from '../components/account/PaymentProblem.jsx';
import { Notice, PriceRows, arriving, breakupRows, loginUrl, useDelayed } from '../components/account/kit.jsx';

export const meta = ({ params }) => noindex(`Order ${params.orderNumber}`);

export function loader({ context, params }) {
  if (!context.user) throw redirect(loginUrl(`/order/${params.orderNumber}/placed`));
  return null;
}

export default function OrderPlaced() {
  const { orderNumber } = useParams();
  const user = useRouteLoaderData('root')?.user;
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');
  const slow = useDelayed(!order && !error);

  const load = () =>
    api(`/orders/${encodeURIComponent(orderNumber)}`)
      .then((r) => setOrder(r.order))
      .catch((err) => setError(err.status === 404 ? 'We could not find this order on your account.' : err.message));

  // Same event ID as the server's Conversions API event, so Meta counts the sale once.
  useEffect(() => {
    if (!order || ['pending_payment', 'payment_failed', 'cancelled'].includes(order.status)) return;
    const key = `parosa:px:${order.orderNumber}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
    } catch {
      /* private mode: may send twice; Meta de-duplicates by event ID */
    }
    track(
      'Purchase',
      {
        currency: 'INR',
        value: rupeesValue(order.totals?.grandTotalPaise ?? order.grandTotalPaise),
        content_type: 'product',
        content_ids: (order.items || []).map((i) => String(i.variantId)).filter((x) => x !== 'undefined'),
        contents: (order.items || []).map((i) => ({ id: String(i.variantId), quantity: i.quantity })),
        num_items: (order.items || []).reduce((n, i) => n + i.quantity, 0),
      },
      `purchase-${order.orderNumber}`,
    );
  }, [order]);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderNumber]);

  if (error) {
    return (
      <div className="page py-16">
        <h1 className="t-h1">Order {orderNumber}</h1>
        <Notice tone="error" className="mt-6 max-w-xl">{error}</Notice>
        <Button to="/account/orders" className="mt-6">Go to my orders</Button>
      </div>
    );
  }
  if (!order) {
    return (
      <div className="page flex flex-col items-center py-16" aria-busy="true">
        {slow && (
          <>
            <div className="skeleton h-24 w-72" />
            <div className="skeleton mt-6 h-2 w-80" />
            <div className="skeleton mt-8 h-6 w-64" />
          </>
        )}
      </div>
    );
  }

  if (order.status === 'pending_payment') {
    return (
      <div className="page max-w-[760px] py-12 md:py-16">
        <h1 className="t-h1">Payment pending</h1>
        <p className="mt-3 text-slate">
          Order <span className="tnum font-semibold text-neel">{order.orderNumber}</span> is saved. Pay {rupees(order.grandTotalPaise)} to place it.
        </p>
        <div className="mt-8">
          {order.actions.canPay ? (
            <PaymentProblem orderNumber={order.orderNumber} expiresAt={order.paymentExpiresAt} user={user} title="Your payment is not complete yet." onPaid={() => load()} />
          ) : (
            <Notice>The time to pay for this order has run out. Your items are back in your cart.</Notice>
          )}
        </div>
      </div>
    );
  }

  if (order.status === 'payment_failed' || order.status === 'cancelled') {
    return (
      <div className="page max-w-[760px] py-12 md:py-16">
        <h1 className="t-h1">{order.status === 'cancelled' ? 'This order was cancelled' : 'Payment not completed'}</h1>
        <p className="mt-3 max-w-[52ch] text-slate">
          {order.status === 'cancelled'
            ? 'Nothing more to do here. Any payment made is refunded to the original method.'
            : 'The order was closed because the payment did not finish in time. Nothing was charged, and your items are back in your cart.'}
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Button to="/cart">Go to cart</Button>
          <Button to={`/account/orders/${order.orderNumber}`} variant="secondary">See order</Button>
        </div>
      </div>
    );
  }

  const cod = order.paymentMethod === 'cod';
  return (
    <div className="page py-12 md:py-16">
      <div className="flex flex-col items-center text-center">
        <Stamp />
        <h1 className="sr-only">Order placed</h1>
        <p className="mt-8 text-lg">
          Thank you{user?.name ? `, ${user.name.split(' ')[0]}` : ''}. Your order number is{' '}
          <span className="tnum font-semibold">{order.orderNumber}</span>.
        </p>
        {order.expectedDeliveryDate && <p className="t-h3 mt-2">Arriving by {arriving(order.expectedDeliveryDate)}</p>}
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Button to={`/account/orders/${order.orderNumber}`} size="lg">View order</Button>
          <Button to="/products" size="lg" variant="secondary">Continue shopping</Button>
        </div>
      </div>

      <div className="mx-auto mt-16 grid max-w-[1000px] gap-x-16 gap-y-12 border-t border-rule pt-10 md:grid-cols-12">
        <section aria-labelledby="next-title" className="md:col-span-7">
          <h2 id="next-title" className="t-h2">What happens next</h2>
          <ol className="mt-5 space-y-4">
            <NextStep n={1}>
              We confirm and pack your order{order.status === 'confirmed' ? ' (already confirmed)' : ''}. {user?.email ? 'Updates come to your email' : 'Updates come to you'}
              {user?.phone ? ' and WhatsApp' : ''}.
            </NextStep>
            <NextStep n={2}>When it ships, the courier and every scan show up in My orders by themselves. No tracking number to copy.</NextStep>
            <NextStep n={3}>
              {cod ? `Keep ${rupees(order.grandTotalPaise)} ready. Pay the courier in cash or by UPI.` : 'You have paid. Nothing more to do but open the door.'}
            </NextStep>
          </ol>

          <h2 className="t-h3 mt-10">{order.items.reduce((s, i) => s + i.quantity, 0) === 1 ? 'Your item' : 'Your items'}</h2>
          <div className="mt-2">
            <OrderItems items={order.items} size={64} />
          </div>
        </section>

        <aside className="space-y-8 md:col-span-5">
          <div>
            <h2 className="t-meta text-slate">Delivering to</h2>
            <AddressLines a={order.address} className="mt-1" />
          </div>
          <div>
            <h2 className="t-meta text-slate">Payment</h2>
            <p className="mt-1 font-semibold">{cod ? 'Cash on delivery' : 'Paid online'}</p>
            <p className="text-slate">{order.paymentStatusLabel}</p>
          </div>
          <PriceRows rows={breakupRows(order.totals, { couponCode: order.couponCode })} total={order.totals.grandTotalPaise} />
        </aside>
      </div>
    </div>
  );
}

function NextStep({ n, children }) {
  return (
    <li className="grid grid-cols-[2rem_1fr] gap-2">
      <span className="t-h3 tnum text-slate" aria-hidden>{n}</span>
      <span>{children}</span>
    </li>
  );
}

// "Order placed" rubber stamp: lands once with a small settle; leheriya band wipes in beneath.
function Stamp() {
  const reduce = useReducedMotion();
  return (
    <div className="flex flex-col items-center" aria-hidden>
      <motion.div
        initial={reduce ? false : { scale: 1.15, rotate: -9, opacity: 0 }}
        animate={{ scale: 1, rotate: -4, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 220, damping: 26 }}
        className="rounded-control border-[3px] border-neel px-6 py-3 md:px-8 md:py-4"
      >
        <p className="t-display whitespace-nowrap text-[clamp(2.75rem,1.6rem+4.5vw,4.75rem)] text-neel">Order placed</p>
      </motion.div>
      <motion.div
        className="leheriya mt-7 w-[min(26rem,86vw)] origin-left"
        initial={reduce ? false : { scaleX: 0 }}
        animate={{ scaleX: 1 }}
        transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1], delay: reduce ? 0 : 0.18 }}
      />
    </div>
  );
}
