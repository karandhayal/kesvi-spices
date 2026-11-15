import { useEffect, useState } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router';
import { ChevronRight } from 'lucide-react';
import { api } from '../../lib/api.js';
import { date, rupees } from '../../lib/format.js';
import { noindex } from '../../lib/seo.js';
import { Button } from '../../components/ui.jsx';
import { Notice, Thumb, plural, useDelayed } from '../../components/account/kit.jsx';
import { deliveryLine, statusTone } from '../../components/account/OrderBits.jsx';

export const meta = () => noindex('My orders');

export default function Orders() {
  const { onApiError } = useOutletContext();
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get('page')) || 1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const slow = useDelayed(!data && !error);

  useEffect(() => {
    let live = true;
    setData(null);
    api(`/orders?page=${page}`)
      .then((r) => live && setData(r))
      .catch((err) => live && !onApiError(err) && setError(err.message));
    return () => {
      live = false;
    };
  }, [page, onApiError]);

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6">
        <h1 className="t-h1">My orders</h1>
        {data?.total > 0 && <p className="text-slate">{plural(data.total, 'order')}</p>}
      </div>
      {error && <Notice tone="error" className="mt-6">{error}</Notice>}

      {!data && !error && (
        <div className="mt-8 space-y-4" aria-busy="true">
          {slow && [0, 1, 2].map((i) => <div key={i} className="skeleton h-36" />)}
        </div>
      )}

      {data?.total === 0 && (
        <div className="mt-8 bg-dhundh px-6 py-10 md:px-10">
          <p className="t-h3">No orders yet</p>
          <p className="mt-2 max-w-[48ch] text-slate">When you order, it shows up here with its delivery date and every step of the way to your door.</p>
          <Button to="/products" className="mt-6">Browse the shop</Button>
        </div>
      )}

      {data?.orders?.length > 0 && (
        <ul className="mt-8 divide-y divide-rule border-y border-rule">
          {data.orders.map((o) => (
            <li key={o.orderNumber}>
              <OrderRow o={o} />
            </li>
          ))}
        </ul>
      )}

      {pages > 1 && (
        <nav aria-label="Pages" className="mt-8 flex items-center justify-between gap-4">
          <Button variant="secondary" disabled={page <= 1} onClick={() => setParams({ page: String(page - 1) })}>Newer</Button>
          <p className="tnum text-slate">Page {page} of {pages}</p>
          <Button variant="secondary" disabled={page >= pages} onClick={() => setParams({ page: String(page + 1) })}>Older</Button>
        </nav>
      )}
    </div>
  );
}

function OrderRow({ o }) {
  const line = deliveryLine(o);
  const shown = o.items.slice(0, 4);
  const names = o.items.map((i) => `${i.name} ${i.variantLabel}`);
  return (
    <Link to={`/account/orders/${o.orderNumber}`} className="group grid gap-4 py-6 md:grid-cols-[1fr_auto] md:items-center md:gap-8">
      <div className="min-w-0">
        <p className={`t-h3 ${statusTone(o.status)}`}>
          {line || o.statusLabel}
        </p>
        {line && o.status !== 'delivered' && <p className="t-meta text-slate">{o.statusLabel}</p>}
        {o.status === 'pending_payment' && <p className="t-meta text-mirch">Complete the payment to place this order</p>}

        <div className="mt-4 flex items-center gap-4">
          <div className="flex shrink-0 -space-x-0 gap-1.5">
            {shown.map((it, i) => (
              <Thumb key={i} imagePath={it.imagePath} color={it.color} size={56} />
            ))}
          </div>
          <p className="line-clamp-2 min-w-0 text-[0.9375rem]">
            {names.slice(0, 2).join(', ')}
            {names.length > 2 ? ` and ${names.length - 2} more` : ''}
          </p>
        </div>
      </div>
      <div className="flex items-center justify-between gap-6 md:justify-end">
        <dl className="t-meta grid grid-cols-[auto_auto] gap-x-4 gap-y-0.5 text-slate">
          <dt>Order</dt>
          <dd className="tnum text-neel">{o.orderNumber}</dd>
          <dt>Placed</dt>
          <dd className="tnum text-neel">{date(o.createdAt)}</dd>
          <dt>Total</dt>
          <dd className="tnum font-semibold text-neel">{rupees(o.grandTotalPaise)}</dd>
        </dl>
        <ChevronRight size={20} strokeWidth={1.75} aria-hidden className="text-slate transition-transform duration-[120ms] group-hover:translate-x-0.5" />
      </div>
    </Link>
  );
}
