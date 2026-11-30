import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { FileText, Printer, RefreshCw, Truck, ExternalLink, Send } from 'lucide-react';
import { api } from '../../lib/api.js';
import { noindex } from '../../lib/seo.js';
import { rupees, dateTime } from '../../lib/format.js';
import { useToast } from '../../components/toast.jsx';
import {
  useAdmin, useApi, useAction, PageHeader, Section, Loading, ErrorNote, Empty, Badge, StatusBadge, PaymentBadge, Btn, CopyButton,
  Dialog, Confirm, Text, Money, Select, toPaise, fromPaise, STATUS_TEXT, dl, phone,
} from '../../components/admin/kit.jsx';
import { ReturnDecision } from '../../components/admin/ReturnDecision.jsx';

export const meta = ({ params }) => noindex(`${params.orderNumber} · Orders · Admin`);

const ACTOR = { admin: 'Parosa', customer: 'Customer', system: 'Automatic', gateway: 'Razorpay', courier: 'Courier', 'admin:override': 'Parosa (override)' };
const SHIP_STATUSES = [
  ['in_transit', 'In transit'],
  ['out_for_delivery', 'Out for delivery'],
  ['delivered', 'Delivered'],
  ['undelivered', 'Delivery attempted (not delivered)'],
  ['rto_initiated', 'Returning to us'],
  ['rto_delivered', 'Returned to us'],
];
const RESEND = [['placed', 'Order placed'], ['shipped', 'Shipped'], ['out_for_delivery', 'Out for delivery'], ['delivered', 'Delivered'], ['cancelled', 'Cancelled']];
const CANCELLABLE = ['pending_payment', 'payment_failed', 'placed', 'confirmed', 'packed'];
const INVOICEABLE = ['packed', 'shipped', 'out_for_delivery', 'delivered'];

const addressText = (a) => [a.name, a.line1, a.line2, a.landmark, `${a.city}, ${a.state} ${a.pincode}`, phone(a.phone)].filter(Boolean).join('\n');

export default function OrderDetail() {
  const { orderNumber } = useParams();
  const { isOwner, refreshSummary } = useAdmin();
  const { toast } = useToast();
  const { data, error, reload } = useApi(`/admin/orders/${orderNumber}`);
  const { busy, setErrors, run } = useAction(toast);
  const [dialog, setDialog] = useState(null); // 'ship' | 'track' | 'cancel' | 'refund' | 'resend' | {return}
  const close = () => {
    setDialog(null);
    setErrors({});
  };
  const after = () => {
    reload();
    refreshSummary();
  };

  if (error) return <><PageHeader title={orderNumber} back={{ to: '/admin/orders', label: 'Orders' }} /><ErrorNote error={error} onRetry={reload} /></>;
  if (!data) return <Loading label="Loading order" />;
  const o = data.order;
  const live = o.shipments.find((s) => s.status !== 'cancelled');
  const manual = live && (live.provider !== 'shiprocket' || !data.shiprocketEnabled);
  const refunded = o.refunds.filter((r) => r.status !== 'failed').reduce((s, r) => s + r.amountPaise, 0);

  const transition = (to, success) => run(to, () => api(`/admin/orders/${o.orderNumber}/transition`, { method: 'POST', body: { to } }), { success, onDone: after });

  // One primary next step per status.
  let next = null;
  if (o.status === 'placed') next = <Btn tone="primary" busy={busy === 'confirmed'} onClick={() => transition('confirmed', 'Order confirmed. It is now in To pack.')}>Confirm order</Btn>;
  else if (o.status === 'confirmed') next = <Btn tone="primary" busy={busy === 'packed'} onClick={() => transition('packed', 'Marked packed. Ship it next.')}>Mark packed</Btn>;
  else if (o.status === 'packed' && !live?.awb) next = <Btn tone="primary" onClick={() => setDialog('ship')}><Truck size={18} strokeWidth={1.75} aria-hidden /> Ship</Btn>;
  else if (live && ['packed', 'shipped', 'out_for_delivery', 'rto'].includes(o.status)) {
    next = manual
      ? <Btn tone="primary" onClick={() => setDialog('track')}>Update tracking</Btn>
      : <Btn tone="primary" busy={busy === 'sync'} onClick={() => run('sync', () => api(`/admin/shipments/${live.id}/sync`, { method: 'POST' }), { success: 'Tracking refreshed.', onDone: after })}><RefreshCw size={18} strokeWidth={1.75} aria-hidden /> Refresh tracking</Btn>;
  }

  return (
    <>
      <PageHeader
        title={<span className="tnum">{o.orderNumber}</span>}
        back={{ to: '/admin/orders', label: 'Orders' }}
        sub={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge status={o.status} />
            <PaymentBadge status={o.paymentStatus} method={o.paymentMethod} />
            <span className="tnum">Placed {dateTime(o.createdAt)}</span>
          </span>
        }
      >
        {next}
        {(o.invoiceNumber || INVOICEABLE.includes(o.status)) && (
          <Btn href={`/api/admin/orders/${o.orderNumber}/invoice`} target="_blank" rel="noopener">
            <FileText size={18} strokeWidth={1.75} aria-hidden /> Invoice
          </Btn>
        )}
        {live?.labelUrl && (
          <Btn href={live.labelUrl} target="_blank" rel="noopener">
            <Printer size={18} strokeWidth={1.75} aria-hidden /> Label
          </Btn>
        )}
      </PageHeader>

      {o.customerNote && (
        <p className="mb-5 flex gap-3 rounded-control bg-dhundh px-4 py-3">
          <span aria-hidden className="mt-2 h-2 w-2 shrink-0 rounded-full bg-haldi" />
          <span><strong>Customer’s note:</strong> {o.customerNote}</span>
        </p>
      )}
      {o.cancelled && o.cancelReason && <p className="mb-5 rounded-control bg-dhundh px-4 py-3"><strong>Cancelled:</strong> {o.cancelReason}</p>}

      <div className="grid gap-x-8 gap-y-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(18rem,1fr)]">
        <div className="min-w-0 space-y-8">
          <Section title={`Pick list · ${o.items.reduce((s, i) => s + i.quantity, 0)} units`}>
            <ul className="divide-y divide-rule border-y border-rule">
              {o.items.map((i) => (
                <li key={i.id} className="flex items-center gap-3 py-2.5">
                  <span className="tnum grid h-10 w-12 shrink-0 place-items-center rounded-control bg-dhundh text-[1.125rem] font-bold" aria-label={`Quantity ${i.quantity}`}>{i.quantity}×</span>
                  {i.imagePath ? <img src={`${i.imagePath}-480.webp`} alt="" width="40" height="40" className="h-10 w-10 shrink-0 object-contain" /> : null}
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">{i.name} <span className="font-normal text-slate">{i.variantLabel}</span></div>
                    <div className="tnum text-[0.8125rem] text-slate">{i.sku} · {rupees(i.unitPricePaise)} each</div>
                  </div>
                  <div className="tnum text-right font-semibold">{rupees(i.lineTotalPaise)}</div>
                </li>
              ))}
            </ul>
            <dl className="mt-3 ml-auto max-w-xs space-y-1 text-[0.9375rem]">
              {[
                ['Items', o.totals.itemsSubtotalPaise],
                o.totals.discountPaise ? [`Discount${o.couponCode ? ` (${o.couponCode})` : ''}`, -o.totals.discountPaise] : null,
                o.totals.pointsDiscountPaise ? [`Points (${o.totals.pointsRedeemed})`, -o.totals.pointsDiscountPaise] : null,
                ['Delivery', o.totals.shippingFeePaise],
                o.totals.codFeePaise ? ['COD fee', o.totals.codFeePaise] : null,
              ].filter(Boolean).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4"><dt className="text-slate">{k}</dt><dd className="tnum">{v < 0 ? `− ${rupees(-v)}` : v === 0 && k === 'Delivery' ? 'Free' : rupees(v)}</dd></div>
              ))}
              <div className="flex justify-between gap-4 border-t border-rule pt-1.5 font-bold"><dt>Total</dt><dd className="tnum">{rupees(o.totals.grandTotalPaise)}</dd></div>
              <div className="flex justify-between gap-4 text-[0.8125rem] text-slate"><dt>incl. GST</dt><dd className="tnum">{rupees(o.totals.taxTotalPaise)}</dd></div>
              {refunded > 0 && <div className="flex justify-between gap-4 font-semibold text-mirch"><dt>Refunded</dt><dd className="tnum">− {rupees(refunded)}</dd></div>}
            </dl>
          </Section>

          <Section title="Shipment">
            {o.shipments.length === 0 ? (
              <Empty>{['placed', 'confirmed'].includes(o.status) ? 'Ship after the order is packed.' : o.status === 'packed' ? 'Packed and waiting for a courier.' : 'No shipment.'}</Empty>
            ) : (
              <div className="space-y-4">
                {o.shipments.map((s) => (
                  <div key={s.id} className={s.status === 'cancelled' ? 'opacity-60' : ''}>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      <Badge tone={s.status === 'delivered' ? 'dhania' : ['rto_initiated', 'rto_delivered', 'undelivered', 'lost'].includes(s.status) ? 'mirch' : s.status === 'cancelled' ? 'slate' : 'aasmani'}>{s.statusLabel}</Badge>
                      <span className="font-semibold">{s.courier || 'Courier not set'}</span>
                      <span className="tnum">AWB {s.awb || '—'}</span>
                      {s.awb && <CopyButton text={s.awb} label="Copy AWB" />}
                      {s.trackingUrl && <a href={s.trackingUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-1 font-medium underline">Courier page <ExternalLink size={14} aria-hidden /></a>}
                      <span className="text-[0.8125rem] text-slate">{s.provider === 'shiprocket' ? 'Shiprocket' : 'Added by hand'}{s.weightGrams ? ` · ${s.weightGrams} g` : ''}</span>
                    </div>
                    {s.events.length > 0 && (
                      <ol className="mt-2 space-y-1.5 border-l-2 border-rule pl-4">
                        {s.events.map((e, i) => (
                          <li key={i} className="text-[0.875rem]">
                            <span className="font-medium">{e.raw || e.status}</span>
                            {e.location && <span className="text-slate"> · {e.location}</span>}
                            {e.description && e.description !== e.raw && <span className="text-slate"> · {e.description}</span>}
                            <span className="tnum block text-[0.8125rem] text-slate">{dateTime(e.at)} · {e.source === 'manual' ? 'by hand' : e.source}</span>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Section>

          {o.returnsDetail.length > 0 && (
            <Section title="Returns and problems">
              <div className="space-y-4">
                {o.returnsDetail.map((r) => (
                  <div key={r.id} className="rounded-control bg-dhundh p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">#{r.id} · {r.reason}</span>
                        <Badge tone={r.status === 'requested' ? 'haldi' : r.status === 'rejected' ? 'slate' : 'dhania'}>{r.status === 'requested' ? 'Waiting for you' : r.status === 'closed' ? 'Refunded' : 'Rejected'}</Badge>
                      </div>
                      {r.status === 'requested' && isOwner && <Btn size="sm" tone="primary" onClick={() => setDialog({ return: r })}>Decide</Btn>}
                    </div>
                    <p className="tnum mt-0.5 text-[0.8125rem] text-slate">{dateTime(r.at)}</p>
                    <ul className="mt-2 text-[0.9375rem]">{r.items.map((i) => <li key={i.orderItemId}>{i.quantity} × {i.name} {i.variantLabel}</li>)}</ul>
                    {r.description && <p className="mt-2 text-[0.9375rem]">“{r.description}”</p>}
                    {r.customerUpi && <p className="mt-1 text-[0.875rem]">Customer UPI: <span className="tnum font-medium">{r.customerUpi}</span></p>}
                    {r.photos.length > 0 && (
                      <ul className="mt-3 flex flex-wrap gap-2">
                        {r.photos.map((p, i) => (
                          <li key={p}>
                            <a href={p} target="_blank" rel="noopener" className="block">
                              <img src={p} alt={`Customer photo ${i + 1} for return ${r.id}`} className="h-24 w-24 rounded-control bg-chuna object-cover" loading="lazy" />
                            </a>
                          </li>
                        ))}
                      </ul>
                    )}
                    {r.refundPaise ? <p className="mt-2 font-medium">Refunded {rupees(r.refundPaise)}</p> : null}
                    {r.adminNote && <p className="mt-1 text-[0.875rem] text-slate">Note: {r.adminNote}</p>}
                  </div>
                ))}
              </div>
            </Section>
          )}

          <Section title="Timeline">
            <ol className="space-y-2.5 border-l-2 border-rule pl-4">
              {o.history.map((h, i) => (
                <li key={i}>
                  <div className="text-[0.9375rem]">
                    <span className="font-semibold">{STATUS_TEXT[h.to] || h.to}</span>
                  </div>
                  <div className="tnum text-[0.8125rem] text-slate">{dateTime(h.at)} · {ACTOR[h.actor] || h.actor}</div>
                  {h.note && <div className="text-[0.875rem]">{h.note}</div>}
                </li>
              ))}
            </ol>
          </Section>
        </div>

        <aside className="min-w-0 space-y-8" aria-label="Customer and payment">
          <Section title="Customer">
            <div className="space-y-1">
              <div className="font-semibold">
                {isOwner ? <Link to={`/admin/customers/${o.customer.id}`} className="underline">{o.customer.name || 'No name'}</Link> : o.customer.name || 'No name'}
              </div>
              {o.customer.phone && (
                <div className="flex items-center gap-2">
                  <a href={`tel:${o.customer.phone}`} className="tnum underline">{phone(o.customer.phone)}</a>
                  {o.customer.phoneVerified ? <span className="text-[0.8125rem] text-slate">verified</span> : <span className="text-[0.8125rem] font-medium text-mirch">not verified</span>}
                </div>
              )}
              {o.customer.email && <a href={`mailto:${o.customer.email}`} className="block truncate underline">{o.customer.email}</a>}
              <div className="text-[0.875rem] text-slate">{o.customer.orders} {o.customer.orders === 1 ? 'order' : 'orders'} in total</div>
              {(o.customer.codBlocked || o.customer.rtoCount > 0) && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {o.customer.codBlocked && <Badge tone="mirch">COD blocked</Badge>}
                  {o.customer.rtoCount > 0 && <Badge tone="mirch">{o.customer.rtoCount} returned {o.customer.rtoCount === 1 ? 'parcel' : 'parcels'}</Badge>}
                </div>
              )}
            </div>
          </Section>

          <Section title="Ship to" actions={<CopyButton text={addressText(o.address)} label="Copy address" />}>
            <address className="not-italic leading-snug">
              <div className="font-semibold">{o.address.name}</div>
              <div>{o.address.line1}</div>
              {o.address.line2 && <div>{o.address.line2}</div>}
              {o.address.landmark && <div className="text-slate">Landmark: {o.address.landmark}</div>}
              <div>{o.address.city}, {o.address.state} <span className="tnum font-semibold">{o.address.pincode}</span></div>
              <a href={`tel:${o.address.phone}`} className="tnum underline">{phone(o.address.phone)}</a>
            </address>
            {o.billingGstin && <p className="mt-2 text-[0.875rem]">Buyer GSTIN <span className="tnum font-medium">{o.billingGstin}</span></p>}
            {o.expectedDeliveryDate && <p className="mt-1 text-[0.875rem] text-slate">Promised by {new Date(o.expectedDeliveryDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</p>}
          </Section>

          <AdminNote key={o.adminNote || ''} order={o} onSaved={reload} />

          <Section title="Payment">
            <dl className={dl}>
              <dt className="text-slate">Method</dt><dd>{o.paymentMethod === 'cod' ? 'Cash on delivery' : 'Online (Razorpay)'}</dd>
              <dt className="text-slate">Status</dt><dd>{o.paymentStatusLabel}</dd>
              {o.invoiceNumber && <><dt className="text-slate">Invoice</dt><dd className="tnum">{o.invoiceNumber}</dd></>}
            </dl>
            {o.payments.length > 0 && (
              <ul className="mt-2 divide-y divide-rule text-[0.875rem]">
                {o.payments.map((p) => (
                  <li key={p.id} className="py-1.5">
                    <div className="flex justify-between gap-2"><span className="font-medium">{p.provider === 'cod' ? 'Cash on delivery' : 'Razorpay'} · {p.status}{p.method && p.method !== 'cod' ? ` · ${p.method}` : ''}</span><span className="tnum">{rupees(p.amountPaise)}</span></div>
                    {(p.providerPaymentId || p.providerOrderId) && <div className="tnum truncate text-[0.8125rem] text-slate">{p.providerPaymentId || p.providerOrderId}</div>}
                    {p.error && <div className="text-[0.8125rem] text-mirch">{p.error}</div>}
                    <div className="tnum text-[0.8125rem] text-slate">{dateTime(p.at)}</div>
                  </li>
                ))}
              </ul>
            )}
            {o.refunds.length > 0 && (
              <>
                <h3 className="mt-3 text-[0.9375rem] font-semibold">Refunds</h3>
                <ul className="divide-y divide-rule text-[0.875rem]">
                  {o.refunds.map((r, i) => (
                    <li key={i} className="py-1.5">
                      <div className="flex justify-between gap-2"><span className="font-medium">{r.method} · {r.status}</span><span className="tnum">{rupees(r.amountPaise)}</span></div>
                      {r.reference && <div className="tnum truncate text-[0.8125rem] text-slate">Ref. {r.reference}</div>}
                      <div className="tnum text-[0.8125rem] text-slate">{dateTime(r.createdAt)}</div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Section>

          <Section title="Messages sent" actions={<Btn size="sm" tone="ghost" onClick={() => setDialog('resend')}><Send size={16} strokeWidth={1.75} aria-hidden /> Resend</Btn>}>
            {o.notifications.length === 0 ? <p className="text-[0.875rem] text-slate">Nothing sent yet.</p> : (
              <ul className="divide-y divide-rule text-[0.875rem]">
                {o.notifications.map((n, i) => (
                  <li key={i} className="flex justify-between gap-2 py-1.5">
                    <span>
                      <span className="font-medium">{n.template.replaceAll('_', ' ')}</span> <span className="text-slate">· {n.channel}</span>
                      {n.error && <span className="block text-[0.8125rem] text-mirch">{n.error}</span>}
                    </span>
                    <span className="shrink-0 text-right">
                      <span className={n.status === 'failed' ? 'font-medium text-mirch' : ''}>{n.status}</span>
                      <span className="tnum block text-[0.8125rem] text-slate">{dateTime(n.at)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="More actions">
            <div className="flex flex-wrap gap-2">
              {isOwner && o.paymentStatus !== 'refunded' && ['paid', 'partially_refunded', 'cod_collected'].includes(o.paymentStatus) && (
                <Btn onClick={() => setDialog('refund')}>Issue refund</Btn>
              )}
              {CANCELLABLE.includes(o.status) && <Btn tone="danger" onClick={() => setDialog('cancel')}>Cancel order</Btn>}
              {live && live.status !== 'delivered' && o.status === 'packed' && (
                <Btn tone="ghost" busy={busy === 'cancelShipment'} onClick={() => setDialog('cancelShipment')}>Cancel shipment</Btn>
              )}
            </div>
          </Section>
        </aside>
      </div>

      <ShipDialog open={dialog === 'ship'} onClose={close} order={o} shiprocket={data.shiprocketEnabled} onDone={after} />
      {live && <TrackDialog open={dialog === 'track'} onClose={close} shipment={live} onDone={after} />}
      <CancelDialog open={dialog === 'cancel'} onClose={close} order={o} onDone={after} />
      {isOwner && <RefundDialog open={dialog === 'refund'} onClose={close} order={o} refunded={refunded} onDone={after} />}
      <ResendDialog open={dialog === 'resend'} onClose={close} order={o} onDone={reload} />
      <Confirm
        open={dialog === 'cancelShipment'}
        onClose={close}
        title="Cancel this shipment?"
        body="The courier booking is cancelled and the order goes back to “To ship”. Use this if the AWB was wrong or the pickup will not happen."
        confirmLabel="Cancel shipment"
        tone="danger"
        busy={busy === 'cancelShipment'}
        onConfirm={() => run('cancelShipment', () => api(`/admin/shipments/${live.id}/cancel`, { method: 'POST' }), { success: 'Shipment cancelled.', onDone: () => { close(); after(); } })}
      />
      <ReturnDecision open={Boolean(dialog?.return)} onClose={close} request={dialog?.return} paymentMethod={o.paymentMethod} onDone={after} />
    </>
  );
}

function AdminNote({ order, onSaved }) {
  const { toast } = useToast();
  const [text, setText] = useState(order.adminNote || '');
  const { busy, errors, run } = useAction(toast);
  const dirty = text !== (order.adminNote || '');
  return (
    <Section title="Internal note">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run('note', () => api(`/admin/orders/${order.orderNumber}/note`, { method: 'POST', body: { note: text } }), { success: 'Note saved.', onDone: onSaved });
        }}
      >
        <Text label="Only Parosa staff see this" rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} error={errors.note} placeholder="e.g. Called at 11:20, confirmed. Wants delivery after 5 pm." />
        {dirty && <Btn type="submit" size="sm" tone="primary" className="mt-2" busy={busy === 'note'}>Save note</Btn>}
      </form>
    </Section>
  );
}

function ShipDialog({ open, onClose, order, shiprocket, onDone }) {
  const { toast } = useToast();
  const { busy, errors, setErrors, run } = useAction(toast);
  const [mode, setMode] = useState(shiprocket ? 'shiprocket' : 'manual');
  const [pkg, setPkg] = useState(order.package);
  const [courierId, setCourierId] = useState('');
  const [manual, setManual] = useState({ courierName: '', awb: '', trackingUrl: '' });
  useEffect(() => {
    if (open) {
      setPkg(order.package);
      setErrors({});
    }
  }, [open, order.package, setErrors]);
  const submit = (e) => {
    e.preventDefault();
    const body = mode === 'shiprocket'
      ? { mode, weightGrams: pkg.weightGrams, lengthCm: pkg.lengthCm, breadthCm: pkg.breadthCm, heightCm: pkg.heightCm, ...(courierId ? { courierId } : {}) }
      : { mode, courierName: manual.courierName, awb: manual.awb, trackingUrl: manual.trackingUrl };
    run('ship', () => api(`/admin/orders/${order.orderNumber}/ship`, { method: 'POST', body }), {
      success: mode === 'shiprocket' ? 'Courier booked. Print the label.' : 'Tracking added. The customer has been told.',
      onDone: () => { onClose(); onDone(); },
    });
  };
  const num = (k) => ({ value: pkg[k] ?? '', onChange: (e) => setPkg({ ...pkg, [k]: e.target.value.replace(/\D/g, '') }), inputMode: 'numeric', error: errors[k] });
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Ship ${order.orderNumber}`}
      footer={<><Btn tone="ghost" onClick={onClose}>Cancel</Btn><Btn type="submit" form="ship-form" tone="primary" busy={busy === 'ship'}>{mode === 'shiprocket' ? 'Book courier' : 'Save tracking'}</Btn></>}
    >
      <form id="ship-form" onSubmit={submit} className="space-y-4" noValidate>
        <fieldset>
          <legend className="label">How is it going?</legend>
          <div className="flex gap-2">
            {[['shiprocket', 'Book with Shiprocket'], ['manual', 'Enter courier and AWB']].map(([v, l]) => (
              <label key={v} className={`flex min-h-11 flex-1 items-center gap-2 rounded-control px-3 text-[0.9375rem] ring-1 ring-inset ${v === 'shiprocket' && !shiprocket ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'} ${mode === v ? 'bg-dhundh font-semibold ring-neel' : 'ring-rule'}`}>
                <input type="radio" name="mode" value={v} checked={mode === v} disabled={v === 'shiprocket' && !shiprocket} onChange={() => setMode(v)} className="accent-[var(--color-neel)]" />
                {l}
              </label>
            ))}
          </div>
          {!shiprocket && <p className="hint">Shiprocket is not connected, so book the courier yourself and enter the AWB here.</p>}
        </fieldset>
        {mode === 'shiprocket' ? (
          <>
            <p className="text-[0.875rem] text-slate">Weight is the packs plus packaging. Check it on the scale; couriers charge for the difference.</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Text label="Weight (g)" {...num('weightGrams')} />
              <Text label="Length (cm)" {...num('lengthCm')} />
              <Text label="Breadth (cm)" {...num('breadthCm')} />
              <Text label="Height (cm)" {...num('heightCm')} />
            </div>
            <Text label="Courier ID (optional)" hint="Leave empty to let Shiprocket pick its recommended courier." inputMode="numeric" value={courierId} onChange={(e) => setCourierId(e.target.value.replace(/\D/g, ''))} error={errors.courierId} />
          </>
        ) : (
          <>
            <Text label="Courier" placeholder="e.g. India Post, Delhivery, DTDC" value={manual.courierName} onChange={(e) => setManual({ ...manual, courierName: e.target.value })} error={errors.courierName} required />
            <Text label="AWB / tracking number" value={manual.awb} onChange={(e) => setManual({ ...manual, awb: e.target.value.trim() })} error={errors.awb} className="tnum" autoComplete="off" required />
            <Text label="Tracking link (optional)" type="url" placeholder="https://" value={manual.trackingUrl} onChange={(e) => setManual({ ...manual, trackingUrl: e.target.value })} error={errors.trackingUrl} />
          </>
        )}
      </form>
    </Dialog>
  );
}

function TrackDialog({ open, onClose, shipment, onDone }) {
  const { toast } = useToast();
  const { busy, errors, run } = useAction(toast);
  const [form, setForm] = useState({ status: 'in_transit', location: '', note: '' });
  useEffect(() => {
    if (open) setForm({ status: shipment.status === 'in_transit' ? 'out_for_delivery' : shipment.status === 'out_for_delivery' ? 'delivered' : 'in_transit', location: '', note: '' });
  }, [open, shipment.status]);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Update tracking"
      footer={<><Btn tone="ghost" onClick={onClose}>Cancel</Btn><Btn type="submit" form="track-form" tone="primary" busy={busy === 'track'}>Save update</Btn></>}
    >
      <form
        id="track-form"
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const body = { status: form.status, ...(form.location ? { location: form.location } : {}), ...(form.note ? { note: form.note } : {}) };
          run('track', () => api(`/admin/shipments/${shipment.id}/status`, { method: 'POST', body }), { success: 'Tracking updated.', onDone: () => { onClose(); onDone(); } });
        }}
      >
        <p className="text-[0.875rem] text-slate">{shipment.courier} · AWB <span className="tnum">{shipment.awb}</span> · now “{shipment.statusLabel}”. Check the courier’s site, then record what it says.</p>
        <Select label="New status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} error={errors.status}>
          {SHIP_STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </Select>
        {form.status === 'delivered' && <p className="rounded-control bg-dhundh px-3 py-2 text-[0.875rem]">Marking delivered also marks cash on delivery as collected and starts the return window.</p>}
        <Text label="Location (optional)" value={form.location} maxLength={160} onChange={(e) => setForm({ ...form, location: e.target.value })} error={errors.location} />
        <Text label="Note (optional)" value={form.note} maxLength={300} onChange={(e) => setForm({ ...form, note: e.target.value })} error={errors.note} />
      </form>
    </Dialog>
  );
}

function CancelDialog({ open, onClose, order, onDone }) {
  const { toast } = useToast();
  const { busy, errors, run } = useAction(toast);
  const [reason, setReason] = useState('');
  useEffect(() => { if (open) setReason(''); }, [open]);
  const prepaidPaid = order.paymentMethod === 'prepaid' && ['paid', 'partially_refunded'].includes(order.paymentStatus);
  return (
    <Confirm
      open={open}
      onClose={onClose}
      title={`Cancel ${order.orderNumber}?`}
      confirmLabel="Cancel order"
      tone="danger"
      busy={busy === 'cancel'}
      onConfirm={() => run('cancel', () => api(`/admin/orders/${order.orderNumber}/transition`, { method: 'POST', body: { to: 'cancelled', note: reason || undefined } }), { success: 'Order cancelled.', onDone: () => { onClose(); onDone(); } })}
      body={
        <div className="space-y-2">
          <p>Stock goes back on the shelf and the customer is told by email/WhatsApp.</p>
          {prepaidPaid && <p className="rounded-control bg-dhundh px-3 py-2 font-medium text-neel">This order was paid online. The full {rupees(order.grandTotalPaise)} is refunded through Razorpay automatically.</p>}
          {order.shipments.some((s) => s.status !== 'cancelled') && <p>The courier booking will be cancelled too.</p>}
        </div>
      }
    >
      <Text label="Reason (the customer sees this)" className="mt-3" rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} error={errors.note} placeholder="e.g. Customer asked to cancel on the phone" />
    </Confirm>
  );
}

function RefundDialog({ open, onClose, order, refunded, onDone }) {
  const { toast } = useToast();
  const { busy, errors, run } = useAction(toast);
  const prepaid = order.paymentMethod === 'prepaid';
  const max = order.totals.grandTotalPaise - refunded;
  const [form, setForm] = useState({ amount: '', reason: '', method: prepaid ? 'gateway' : 'upi', reference: '' });
  useEffect(() => { if (open) setForm({ amount: fromPaise(max), reason: '', method: prepaid ? 'gateway' : 'upi', reference: '' }); }, [open, max, prepaid]);
  const [confirming, setConfirming] = useState(false);
  useEffect(() => { if (!open) setConfirming(false); }, [open]);
  const submit = () => {
    const body = { amountPaise: toPaise(form.amount), reason: form.reason, method: form.method, ...(form.method !== 'gateway' ? { reference: form.reference } : {}) };
    run('refund', () => api(`/admin/orders/${order.orderNumber}/refund`, { method: 'POST', body }), { success: form.method === 'gateway' ? 'Refund sent to Razorpay.' : 'Refund recorded.', onDone: () => { onClose(); onDone(); } });
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Issue refund"
      footer={
        <>
          <Btn tone="ghost" onClick={onClose}>Cancel</Btn>
          {confirming
            ? <Btn tone="danger" busy={busy === 'refund'} onClick={submit}>Yes, refund ₹{form.amount}</Btn>
            : <Btn tone="primary" disabled={!toPaise(form.amount) || form.reason.trim().length < 2 || (form.method !== 'gateway' && !form.reference.trim())} onClick={() => setConfirming(true)}>Review refund</Btn>}
        </>
      }
    >
      <div className="space-y-4">
        <Money label="Amount" value={form.amount} onChange={(v) => { setForm({ ...form, amount: v }); setConfirming(false); }} error={errors.amountPaise} hint={`Up to ${rupees(max)} (${rupees(order.totals.grandTotalPaise)} total${refunded ? `, ${rupees(refunded)} already refunded` : ''}).`} />
        <Text label="Reason" value={form.reason} maxLength={300} onChange={(e) => setForm({ ...form, reason: e.target.value })} error={errors.reason} placeholder="e.g. One pack arrived damaged" />
        <Select label="How" value={form.method} onChange={(e) => { setForm({ ...form, method: e.target.value }); setConfirming(false); }} error={errors.method}>
          {prepaid && <option value="gateway">Razorpay (back to the original payment)</option>}
          <option value="upi">UPI — I have already paid</option>
          <option value="bank">Bank transfer — I have already paid</option>
        </Select>
        {form.method !== 'gateway' && <Text label="UPI / bank transaction reference" value={form.reference} maxLength={120} onChange={(e) => setForm({ ...form, reference: e.target.value })} error={errors.reference} />}
        {confirming && <p role="alert" className="rounded-control bg-dhundh px-3 py-2 font-medium">Refunds cannot be undone. Press the button again to confirm.</p>}
      </div>
    </Dialog>
  );
}

function ResendDialog({ open, onClose, order, onDone }) {
  const { toast } = useToast();
  const { busy, run } = useAction(toast);
  const [event, setEvent] = useState('placed');
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Resend a message"
      footer={<><Btn tone="ghost" onClick={onClose}>Cancel</Btn><Btn tone="primary" busy={busy === 'resend'} onClick={() => run('resend', () => api(`/admin/orders/${order.orderNumber}/resend`, { method: 'POST', body: { event } }), { success: 'Message queued.', onDone: () => { onClose(); setTimeout(onDone, 1200); } })}>Send</Btn></>}
    >
      <p className="mb-3 text-[0.875rem] text-slate">Sends the update again by email and WhatsApp (whichever are switched on in settings).</p>
      <Select label="Message" value={event} onChange={(e) => setEvent(e.target.value)}>
        {RESEND.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </Select>
    </Dialog>
  );
}
