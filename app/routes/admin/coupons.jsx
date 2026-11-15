import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { api } from '../../lib/api.js';
import { noindex } from '../../lib/seo.js';
import { rupees, date } from '../../lib/format.js';
import { useToast } from '../../components/toast.jsx';
import {
  useAdmin, useApi, useAction, PageHeader, Loading, ErrorNote, Empty, Table, Tr, th, td, Btn, Dialog, Text, Money, Select, Check2, Badge, toPaise, fromPaise,
} from '../../components/admin/kit.jsx';

export const meta = () => noindex('Coupons · Admin');

const istDay = (d) => (d ? new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) : '');
const blank = { code: '', description: '', type: 'percent', value: '', maxDiscount: '', minOrder: '', startsAt: '', expiresAt: '', usageLimitTotal: '', usageLimitPerUser: '1', firstOrderOnly: false, isActive: true };

export function describe(c) {
  const what = c.type === 'percent' ? `${c.value}% off${c.maxDiscountPaise ? ` (up to ${rupees(c.maxDiscountPaise)})` : ''}` : c.type === 'flat' ? `${rupees(c.value)} off` : 'Free delivery';
  return `${what}${c.minOrderPaise ? ` on orders over ${rupees(c.minOrderPaise)}` : ''}${c.firstOrderOnly ? ', first order only' : ''}`;
}

function state(c) {
  const now = new Date();
  if (!c.isActive) return ['Off', 'slate'];
  if (c.expiresAt && new Date(c.expiresAt) < now) return ['Expired', 'slate'];
  if (c.startsAt && new Date(c.startsAt) > now) return ['Scheduled', 'aasmani'];
  if (c.usageLimitTotal && c.usedCount >= c.usageLimitTotal) return ['Used up', 'slate'];
  return ['Live', 'dhania'];
}

export default function Coupons() {
  const { isOwner } = useAdmin();
  const { data, error, reload } = useApi(isOwner ? '/admin/coupons' : null);
  const [editing, setEditing] = useState(null);
  if (!isOwner) return <><PageHeader title="Coupons" /><p>Only the owner can manage coupons.</p></>;
  return (
    <>
      <PageHeader title="Coupons">
        <Btn tone="primary" onClick={() => setEditing({})}><Plus size={18} strokeWidth={1.75} aria-hidden /> New coupon</Btn>
      </PageHeader>
      {error ? <ErrorNote error={error} onRetry={reload} /> : !data ? <Loading /> : data.coupons.length === 0 ? <Empty>No coupons yet. Make one for a festival, a first order or free delivery.</Empty> : (
        <Table label="Coupons">
          <thead>
            <tr>
              <th className={th} scope="col">Code</th>
              <th className={th} scope="col">Offer</th>
              <th className={`${th} hidden md:table-cell`} scope="col">Valid</th>
              <th className={`${th} text-right`} scope="col">Used</th>
              <th className={th} scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {data.coupons.map((c) => {
              const [label, tone] = state(c);
              return (
                <Tr key={c.id}>
                  <td className={td}>
                    <button type="button" className="min-h-9 rounded-control font-semibold tnum underline-offset-2 hover:underline" onClick={() => setEditing(c)} aria-label={`Edit coupon ${c.code}`}>{c.code}</button>
                    {c.description && <div className="text-[0.8125rem] text-slate">{c.description}</div>}
                  </td>
                  <td className={`${td} text-[0.9375rem]`}>{describe(c)}</td>
                  <td className={`${td} hidden whitespace-nowrap text-[0.875rem] md:table-cell`}>{c.startsAt || c.expiresAt ? `${c.startsAt ? date(c.startsAt) : 'Now'} – ${c.expiresAt ? date(c.expiresAt) : 'no end'}` : 'Always'}</td>
                  <td className={`${td} tnum text-right`}>{c.usedCount}{c.usageLimitTotal ? <span className="text-slate"> / {c.usageLimitTotal}</span> : ''}</td>
                  <td className={td}><Badge tone={tone}>{label}</Badge></td>
                </Tr>
              );
            })}
          </tbody>
        </Table>
      )}
      <CouponDialog coupon={editing} onClose={() => setEditing(null)} onDone={reload} />
    </>
  );
}

function CouponDialog({ coupon, onClose, onDone }) {
  const { toast } = useToast();
  const { busy, errors, setErrors, run } = useAction(toast);
  const [f, setF] = useState(blank);
  const isNew = !coupon?.id;
  useEffect(() => {
    if (!coupon) return;
    setErrors({});
    setF(coupon.id ? {
      code: coupon.code, description: coupon.description || '', type: coupon.type,
      value: coupon.type === 'flat' ? fromPaise(coupon.value) : coupon.type === 'percent' ? String(coupon.value) : '',
      maxDiscount: fromPaise(coupon.maxDiscountPaise), minOrder: coupon.minOrderPaise ? fromPaise(coupon.minOrderPaise) : '',
      startsAt: istDay(coupon.startsAt), expiresAt: istDay(coupon.expiresAt), usageLimitTotal: coupon.usageLimitTotal ? String(coupon.usageLimitTotal) : '',
      usageLimitPerUser: coupon.usageLimitPerUser ? String(coupon.usageLimitPerUser) : '', firstOrderOnly: coupon.firstOrderOnly, isActive: coupon.isActive,
    } : blank);
  }, [coupon, setErrors]);
  const set = (p) => setF((x) => ({ ...x, ...p }));
  const submit = (e) => {
    e.preventDefault();
    const body = {
      code: f.code, description: f.description || null, type: f.type,
      value: f.type === 'flat' ? toPaise(f.value) ?? 0 : f.type === 'percent' ? Number(f.value || 0) : 0,
      maxDiscountPaise: f.type === 'percent' ? toPaise(f.maxDiscount) : null, minOrderPaise: toPaise(f.minOrder) ?? 0,
      startsAt: f.startsAt ? `${f.startsAt}T00:00:00+05:30` : null, expiresAt: f.expiresAt ? `${f.expiresAt}T23:59:59+05:30` : null,
      usageLimitTotal: f.usageLimitTotal ? Number(f.usageLimitTotal) : null, usageLimitPerUser: f.usageLimitPerUser ? Number(f.usageLimitPerUser) : null,
      firstOrderOnly: f.firstOrderOnly, isActive: f.isActive,
    };
    run('save', () => api(isNew ? '/admin/coupons' : `/admin/coupons/${coupon.id}`, { method: isNew ? 'POST' : 'PUT', body }), {
      success: isNew ? `Coupon ${body.code.toUpperCase()} created.` : 'Coupon saved.',
      onDone: () => { onClose(); onDone(); },
    });
  };
  const preview = describe({ type: f.type, value: f.type === 'flat' ? toPaise(f.value) || 0 : Number(f.value) || 0, maxDiscountPaise: toPaise(f.maxDiscount), minOrderPaise: toPaise(f.minOrder), firstOrderOnly: f.firstOrderOnly });
  const num = (k) => ({ value: f[k], onChange: (e) => set({ [k]: e.target.value.replace(/\D/g, '') }), inputMode: 'numeric', error: errors[k] });
  return (
    <Dialog
      open={Boolean(coupon)}
      onClose={onClose}
      wide
      title={isNew ? 'New coupon' : `Edit ${coupon?.code}`}
      footer={<><Btn tone="ghost" onClick={onClose}>Cancel</Btn><Btn type="submit" form="coupon-form" tone="primary" busy={busy === 'save'}>{isNew ? 'Create coupon' : 'Save'}</Btn></>}
    >
      <form id="coupon-form" onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
        <Text label="Code" value={f.code} onChange={(e) => set({ code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '') })} error={errors.code} maxLength={40} className="tnum" hint="What customers type, e.g. DIWALI10" />
        <Text label="Description (internal)" value={f.description} onChange={(e) => set({ description: e.target.value })} error={errors.description} maxLength={200} />
        <Select label="Type" value={f.type} onChange={(e) => set({ type: e.target.value, value: '' })} error={errors.type}>
          <option value="percent">Percent off</option>
          <option value="flat">Rupees off</option>
          <option value="free_shipping">Free delivery</option>
        </Select>
        {f.type === 'percent' && <Text label="Percent off" {...num('value')} hint="1 to 90" />}
        {f.type === 'flat' && <Money label="Amount off" value={f.value} onChange={(v) => set({ value: v })} error={errors.value} />}
        {f.type === 'free_shipping' && <div />}
        {f.type === 'percent' && <Money label="Maximum discount (optional)" value={f.maxDiscount} onChange={(v) => set({ maxDiscount: v })} error={errors.maxDiscountPaise} />}
        <Money label="Minimum order (optional)" value={f.minOrder} onChange={(v) => set({ minOrder: v })} error={errors.minOrderPaise} hint="Items total before delivery." />
        <Text label="Starts (optional)" type="date" value={f.startsAt} onChange={(e) => set({ startsAt: e.target.value })} error={errors.startsAt} />
        <Text label="Ends (optional)" type="date" value={f.expiresAt} onChange={(e) => set({ expiresAt: e.target.value })} error={errors.expiresAt} hint="Valid until 11:59 pm that day." />
        <Text label="Total uses (optional)" {...num('usageLimitTotal')} hint="Empty means no limit." />
        <Text label="Uses per customer" {...num('usageLimitPerUser')} hint="Empty means no limit." />
        <div className="sm:col-span-2">
          <Check2 label="First order only" checked={f.firstOrderOnly} onChange={(x) => set({ firstOrderOnly: x })} />
          <Check2 label="Active" checked={f.isActive} onChange={(x) => set({ isActive: x })} />
        </div>
        <p className="rounded-control bg-dhundh px-3 py-2 text-[0.9375rem] sm:col-span-2"><span className="font-semibold tnum">{f.code || 'CODE'}</span>: {preview}.</p>
        {!isNew && <p className="text-[0.875rem] text-slate sm:col-span-2">Used {coupon.usedCount} {coupon.usedCount === 1 ? 'time' : 'times'} so far.</p>}
      </form>
    </Dialog>
  );
}
