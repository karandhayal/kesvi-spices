import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { noindex } from '../../lib/seo.js';
import { rupees, dateTime } from '../../lib/format.js';
import { api } from '../../lib/api.js';
import { useToast } from '../../components/toast.jsx';
import { useAdmin, useApi, useAction, PageHeader, TabLinks, Loading, ErrorNote, Empty, Table, Tr, th, td, Btn } from '../../components/admin/kit.jsx';
import { ReturnDecision } from '../../components/admin/ReturnDecision.jsx';

export const meta = () => noindex('Returns · Admin');

const TABS = [['requested', 'To decide'], ['closed', 'Refunded'], ['rejected', 'Rejected']];

export default function Returns() {
  const { isOwner, summary, refreshSummary } = useAdmin();
  const [params] = useSearchParams();
  const status = params.get('status') || 'requested';
  const { data, error, reload } = useApi(`/admin/returns?status=${status}`);
  const [deciding, setDeciding] = useState(null);
  const { toast } = useToast();
  const { busy, run } = useAction(toast);
  // Shiprocket collects the parcel from the customer and brings it to your pickup address.
  const pickup = (r) => run(`pk-${r.id}`, () => api(`/admin/returns/${r.id}/pickup`, { method: 'POST' }), { success: 'Return pickup booked with Shiprocket.', onDone: reload });
  return (
    <>
      <PageHeader title="Returns" sub="Problems reported by customers after delivery. Open the order to see their photos." />
      <TabLinks label="Return status" current={status} tabs={TABS.map(([v, l]) => ({ value: v, label: l, to: `/admin/returns?status=${v}`, count: v === 'requested' ? summary?.openReturns : undefined }))} />
      {error ? <ErrorNote error={error} onRetry={reload} /> : !data ? <Loading /> : data.returns.length === 0 ? (
        <Empty>{status === 'requested' ? 'No return requests waiting.' : 'Nothing here yet.'}</Empty>
      ) : (
        <Table label="Return requests">
          <thead>
            <tr>
              <th className={th} scope="col">Request</th>
              <th className={th} scope="col">Order</th>
              <th className={th} scope="col">Items</th>
              <th className={`${th} hidden md:table-cell`} scope="col">Paid by</th>
              {status === 'requested' && isOwner && <th className={th} scope="col"><span className="sr-only">Decide</span></th>}
            </tr>
          </thead>
          <tbody>
            {data.returns.map((r) => (
              <Tr key={r.id}>
                <td className={td}>
                  <span className="font-semibold">#{r.id} · {r.reason}</span>
                  <div className="tnum text-[0.8125rem] text-slate">{dateTime(r.at)}</div>
                </td>
                <td className={td}>
                  <Link to={`/admin/orders/${r.orderNumber}`} className="tnum font-semibold underline">{r.orderNumber}</Link>
                  <div className="text-[0.8125rem] text-slate">{r.name}</div>
                </td>
                <td className={`${td} text-[0.875rem]`}>
                  {r.items.map((i) => <div key={i.orderItemId}>{i.quantity} × {i.name} {i.variantLabel}</div>)}
                  <div className="tnum text-slate">{rupees(r.items.reduce((s, i) => s + (i.unitPaise || 0) * i.quantity, 0))}</div>
                </td>
                <td className={`${td} hidden md:table-cell`}>{r.paymentMethod === 'cod' ? 'Cash on delivery' : 'Online'}</td>
                {status === 'requested' && isOwner && (
                  <td className={`${td} text-right`}>
                    <div className="flex justify-end gap-1">
                      <Btn size="sm" tone="ghost" busy={busy === `pk-${r.id}`} onClick={() => pickup(r)}>Book pickup</Btn>
                      <Btn size="sm" tone="primary" onClick={() => setDeciding(r)}>Decide</Btn>
                    </div>
                  </td>
                )}
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
      {!isOwner && status === 'requested' && <p className="mt-3 text-[0.875rem] text-slate">Only the owner can approve refunds.</p>}
      <ReturnDecision open={Boolean(deciding)} onClose={() => setDeciding(null)} request={deciding} paymentMethod={deciding?.paymentMethod} onDone={() => { reload(); refreshSummary(); }} />
    </>
  );
}
