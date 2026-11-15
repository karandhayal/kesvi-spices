import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Search } from 'lucide-react';
import { noindex } from '../../lib/seo.js';
import { rupees, dateTime } from '../../lib/format.js';
import {
  useAdmin, useApi, PageHeader, TabLinks, Loading, ErrorNote, Empty, Table, Tr, th, td, StatusBadge, PaymentBadge, Pager, inputCls, Btn,
} from '../../components/admin/kit.jsx';

export const meta = () => noindex('Orders · Admin');

const TABS = [
  ['to_confirm', 'To confirm', 'placed'],
  ['to_pack', 'To pack', 'confirmed'],
  ['to_ship', 'To ship', 'packed'],
  ['in_transit', 'In transit'],
  ['delivered', 'Delivered'],
  ['problems', 'Coming back', 'rto'],
  ['cancelled', 'Cancelled'],
  ['unpaid', 'Unpaid'],
  ['', 'All'],
];

const EMPTY = {
  to_confirm: 'Nothing to confirm. New COD orders land here.',
  to_pack: 'Nothing to pack right now.',
  to_ship: 'Nothing waiting for a courier.',
  in_transit: 'No parcels on the road.',
  problems: 'No parcels coming back. Good.',
  unpaid: 'No abandoned online payments.',
};

export default function Orders() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { summary } = useAdmin();
  const queue = params.get('queue') || '';
  const q = params.get('q') || '';
  const page = Number(params.get('page') || 1);
  const [text, setText] = useState(q);
  useEffect(() => setText(q), [q]);

  const qs = new URLSearchParams();
  if (queue) qs.set('queue', queue);
  if (q) qs.set('q', q);
  if (page > 1) qs.set('page', String(page));
  const { data, error, loading, reload } = useApi(`/admin/orders?${qs}`);

  const set = (patch) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
    if (!('page' in patch)) next.delete('page');
    setParams(next);
  };

  const tabs = TABS.map(([value, label, key]) => ({
    value,
    label,
    to: value ? `/admin/orders?queue=${value}` : '/admin/orders',
    count: key ? summary?.queues?.[key] : undefined,
  }));
  const title = TABS.find(([v]) => v === queue)?.[1] || 'Orders';

  return (
    <>
      <PageHeader title={queue ? title : 'Orders'}>
        <form
          role="search"
          className="flex w-full gap-2 sm:w-auto"
          onSubmit={(e) => {
            e.preventDefault();
            set({ q: text.trim() });
          }}
        >
          <label htmlFor="order-search" className="sr-only">Search orders</label>
          <div className="relative flex-1 sm:w-72">
            <Search size={18} strokeWidth={1.75} aria-hidden className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate" />
            <input id="order-search" type="search" className={`${inputCls} pl-9`} placeholder="Order, name, phone or PIN" value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <Btn type="submit">Search</Btn>
        </form>
      </PageHeader>

      <TabLinks tabs={tabs} current={queue} label="Order queues" />

      {q && (
        <p className="mb-3 text-[0.9375rem] text-slate">
          Showing results for <strong className="text-neel">“{q}”</strong>{' '}
          <button type="button" className="min-h-9 rounded-control px-1 font-semibold text-neel underline" onClick={() => set({ q: '' })}>Clear</button>
        </p>
      )}

      {error ? <ErrorNote error={error} onRetry={reload} /> : !data ? <Loading /> : data.orders.length === 0 ? (
        <Empty>{q ? 'No orders match that search.' : EMPTY[queue] || 'No orders here.'}</Empty>
      ) : (
        <div aria-busy={loading || undefined} className={loading ? 'opacity-60' : ''}>
          {/* Desktop: dense table */}
          <Table label={`${title}, page ${page}`} className="hidden md:block">
            <thead>
              <tr>
                <th className={th} scope="col">Order</th>
                <th className={th} scope="col">Customer</th>
                <th className={th} scope="col">Items</th>
                <th className={th} scope="col">Status</th>
                <th className={th} scope="col">Payment</th>
                <th className={`${th} text-right`} scope="col">Total</th>
              </tr>
            </thead>
            <tbody>
              {data.orders.map((o) => (
                <Tr key={o.id} className="cursor-pointer" onClick={(e) => { if (!e.target.closest('a')) navigate(`/admin/orders/${o.orderNumber}`); }}>
                  <td className={td}>
                    <Link to={`/admin/orders/${o.orderNumber}`} className="tnum font-semibold hover:underline">{o.orderNumber}</Link>
                    <div className="text-[0.8125rem] text-slate tnum">{dateTime(o.createdAt)}</div>
                  </td>
                  <td className={td}>
                    {o.name}
                    <div className="text-[0.8125rem] text-slate">{o.city} <span className="tnum">{o.pincode}</span></div>
                  </td>
                  <td className={`${td} max-w-[22rem] text-[0.875rem]`}>
                    {o.items.slice(0, 3).map((i) => <div key={i} className="truncate">{i}</div>)}
                    {o.items.length > 3 && <div className="text-slate">+{o.items.length - 3} more</div>}
                  </td>
                  <td className={td}><StatusBadge status={o.status} /></td>
                  <td className={td}><PaymentBadge status={o.paymentStatus} method={o.paymentMethod} /></td>
                  <td className={`${td} tnum text-right font-semibold`}>{rupees(o.grandTotalPaise)}</td>
                </Tr>
              ))}
            </tbody>
          </Table>

          {/* Mobile: stacked list */}
          <ul className="divide-y divide-rule border-y border-rule md:hidden">
            {data.orders.map((o) => (
              <li key={o.id}>
                <Link to={`/admin/orders/${o.orderNumber}`} className="block py-3 active:bg-dhundh">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="tnum font-semibold">{o.orderNumber}</span>
                    <span className="tnum font-semibold">{rupees(o.grandTotalPaise)}</span>
                  </div>
                  <div className="mt-0.5 flex justify-between gap-3 text-[0.875rem] text-slate">
                    <span className="truncate">{o.name} · {o.city} {o.pincode}</span>
                    <span className="tnum shrink-0">{dateTime(o.createdAt)}</span>
                  </div>
                  <div className="mt-1 truncate text-[0.875rem]">{o.items.join(', ')}</div>
                  <div className="mt-2 flex flex-wrap gap-1.5"><StatusBadge status={o.status} /><PaymentBadge status={o.paymentStatus} method={o.paymentMethod} /></div>
                </Link>
              </li>
            ))}
          </ul>
          <Pager page={data.page} total={data.total} pageSize={25} onPage={(p) => set({ page: p > 1 ? String(p) : '' })} />
        </div>
      )}
    </>
  );
}
