import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../../lib/api.js';
import { noindex } from '../../lib/seo.js';
import { rupees, date, dateTime } from '../../lib/format.js';
import { useToast } from '../../components/toast.jsx';
import {
  useAdmin, useApi, useAction, PageHeader, Section, Loading, ErrorNote, Empty, Table, Tr, th, td, StatusBadge, Toggle, Confirm, dl, phone, Btn, inputCls,
} from '../../components/admin/kit.jsx';

export const meta = () => noindex('Customer · Admin');

export default function Customer() {
  const { id } = useParams();
  const { isOwner } = useAdmin();
  const { toast } = useToast();
  const { data, error, reload } = useApi(isOwner ? `/admin/customers/${id}` : null);
  const { busy, run } = useAction(toast);
  const [confirm, setConfirm] = useState(null);
  const [pts, setPts] = useState({ points: '', note: '' });
  if (!isOwner) return <p>Only the owner can see customer records.</p>;
  if (error) return <><PageHeader title="Customer" back={{ to: '/admin/customers', label: 'Customers' }} /><ErrorNote error={error} onRetry={reload} /></>;
  if (!data) return <Loading />;
  const c = data.customer;
  const patch = (body, msg) => run('patch', () => api(`/admin/customers/${c.id}`, { method: 'PATCH', body }), { success: msg, onDone: () => { setConfirm(null); reload(); } });
  const spent = data.orders.filter((o) => !['pending_payment', 'payment_failed', 'cancelled'].includes(o.status)).reduce((s, o) => s + o.grandTotalPaise, 0);

  return (
    <>
      <PageHeader title={c.name || c.email || phone(c.phone)} back={{ to: '/admin/customers', label: 'Customers' }} sub={`${c.customerCode} · Customer since ${date(c.createdAt)}${c.lastLoginAt ? ` · last login ${dateTime(c.lastLoginAt)}` : ''}`} />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(18rem,1fr)]">
        <Section title={`Orders · ${data.orders.length} · ${rupees(spent)} spent`}>
          {data.orders.length === 0 ? <Empty>No orders yet.</Empty> : (
            <Table label="Orders by this customer">
              <thead><tr><th className={th}>Order</th><th className={th}>Status</th><th className={`${th} hidden sm:table-cell`}>Payment</th><th className={`${th} text-right`}>Total</th></tr></thead>
              <tbody>
                {data.orders.map((o) => (
                  <Tr key={o.orderNumber}>
                    <td className={td}><Link to={`/admin/orders/${o.orderNumber}`} className="tnum font-semibold hover:underline">{o.orderNumber}</Link><div className="tnum text-[0.8125rem] text-slate">{dateTime(o.createdAt)}</div></td>
                    <td className={td}><StatusBadge status={o.status} /></td>
                    <td className={`${td} hidden sm:table-cell`}>{o.paymentMethod === 'cod' ? 'COD' : 'Online'}</td>
                    <td className={`${td} tnum text-right font-semibold`}>{rupees(o.grandTotalPaise)}</td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </Section>
        <aside className="space-y-8" aria-label="Customer details">
          <Section title="Contact">
            <dl className={dl}>
              <dt className="text-slate">Email</dt>
              <dd className="min-w-0 truncate">{c.email ? <a href={`mailto:${c.email}`} className="underline">{c.email}</a> : '—'} {c.email && !c.emailVerified && <span className="text-[0.8125rem] text-slate">(not verified)</span>}</dd>
              <dt className="text-slate">Phone</dt>
              <dd>{c.phone ? <a href={`tel:${c.phone}`} className="tnum underline">{phone(c.phone)}</a> : '—'} {c.phone && !c.phoneVerified && <span className="text-[0.8125rem] text-slate">(not verified)</span>}</dd>
              <dt className="text-slate">Returned parcels</dt>
              <dd className={c.rtoCount ? 'font-semibold text-mirch' : ''}>{c.rtoCount}</dd>
            </dl>
          </Section>
          <Section title="Addresses">
            {data.addresses.length === 0 ? <p className="text-slate">None saved.</p> : (
              <ul className="space-y-2 text-[0.9375rem]">{data.addresses.map((a) => <li key={a.id}>{a.text}{a.isDefault && <span className="text-[0.8125rem] text-slate"> · default</span>}</li>)}</ul>
            )}
          </Section>
          {data.points && (
            <Section title={`Points · ${data.points.balance}`}>
              <p className="text-[0.875rem] text-slate">Referral code <span className="font-mono font-semibold text-neel">{data.points.referralCode}</span></p>
              {data.points.history.length > 0 && (
                <ul className="mt-2 space-y-1 text-[0.875rem]">
                  {data.points.history.slice(0, 8).map((h) => (
                    <li key={h.id} className="flex justify-between gap-3"><span className="truncate">{h.note || h.kind} <span className="text-slate">· {date(h.createdAt)}</span></span><span className={`tnum font-semibold ${h.points > 0 ? 'text-dhania' : ''}`}>{h.points > 0 ? '+' : ''}{h.points}</span></li>
                  ))}
                </ul>
              )}
              <form className="mt-3 grid gap-2" onSubmit={(e) => { e.preventDefault(); run('pts', () => api(`/admin/customers/${c.id}/points`, { method: 'POST', body: { points: Number(pts.points), note: pts.note } }), { success: 'Points updated.', onDone: () => { setPts({ points: '', note: '' }); reload(); } }); }}>
                <div className="flex gap-2">
                  <input aria-label="Points to add (use minus to remove)" className={`${inputCls} w-28`} inputMode="numeric" placeholder="+50 / -20" value={pts.points} onChange={(e) => setPts({ ...pts, points: e.target.value })} />
                  <input aria-label="Reason" className={`${inputCls} flex-1`} placeholder="Reason, e.g. late delivery" value={pts.note} onChange={(e) => setPts({ ...pts, note: e.target.value })} maxLength={200} />
                </div>
                <Btn type="submit" size="sm" busy={busy === 'pts'} disabled={!pts.points || pts.note.trim().length < 3}>Adjust points</Btn>
              </form>
            </Section>
          )}
          <Section title="Restrictions">
            <div className="space-y-2">
              <Toggle label="Block cash on delivery" hint={`They can still pay online. Turned on automatically after repeated refused parcels.`} checked={c.codBlocked} disabled={busy === 'patch'} onChange={(x) => patch({ codBlocked: x }, x ? 'COD blocked for this customer.' : 'COD allowed again.')} />
              <Toggle label="Block account" hint="They cannot log in or order. Open orders are not cancelled." checked={c.status === 'blocked'} disabled={busy === 'patch'} onChange={(x) => (x ? setConfirm('block') : patch({ status: 'active' }, 'Account unblocked.'))} />
            </div>
          </Section>
        </aside>
      </div>
      <Confirm
        open={confirm === 'block'}
        onClose={() => setConfirm(null)}
        title="Block this account?"
        body="They will be logged out and cannot log in or place orders until you unblock them."
        confirmLabel="Block account"
        tone="danger"
        busy={busy === 'patch'}
        onConfirm={() => patch({ status: 'blocked' }, 'Account blocked.')}
      />
    </>
  );
}
