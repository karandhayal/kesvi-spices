import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router';
import { ArrowLeft, ImagePlus, X } from 'lucide-react';
import { api } from '../../lib/api.js';
import { date, dateTime, rupees } from '../../lib/format.js';
import { noindex } from '../../lib/seo.js';
import { useCart } from '../../components/cart.jsx';
import { useToast } from '../../components/toast.jsx';
import { AddressLines } from '../../components/account/AddressForm.jsx';
import { OrderItems, ShipmentEvents, Tracker, deliveryLine, statusTone } from '../../components/account/OrderBits.jsx';
import { PaymentProblem } from '../../components/account/PaymentProblem.jsx';
import { BusyButton, Dialog, Notice, PriceRows, Thumb, breakupRows } from '../../components/account/kit.jsx';

export const meta = ({ params }) => noindex(`Order ${params.orderNumber}`);

const REFUND_STATUS = { initiated: 'Started', processed: 'Done', failed: 'Failed, our team is on it', pending: 'Pending' };
const REFUND_METHOD = { gateway: 'to your original payment method', upi: 'by UPI', bank_transfer: 'by bank transfer', cash: 'in cash' };
const RETURN_STATUS = { requested: 'We are looking into it', approved: 'Approved', rejected: 'Not approved', closed: 'Resolved' };

export default function OrderDetail() {
  const { orderNumber } = useParams();
  const { me, onApiError } = useOutletContext();
  const [order, setOrder] = useState(null);
  const [reasons, setReasons] = useState({});
  const [error, setError] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);

  const load = useCallback(
    () =>
      api(`/orders/${encodeURIComponent(orderNumber)}`)
        .then((r) => {
          setOrder(r.order);
          setReasons(r.returnReasons || {});
          setError('');
        })
        .catch((err) => !onApiError(err) && setError(err.status === 404 ? 'We could not find this order on your account.' : err.message)),
    [orderNumber, onApiError],
  );

  useEffect(() => {
    setOrder(null);
    load();
  }, [load]);

  // Fresh status whenever you come back to the tab.
  useEffect(() => {
    const onVisible = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [load]);

  if (error && !order) {
    return (
      <div>
        <BackLink />
        <h1 className="t-h1 mt-4">Order {orderNumber}</h1>
        <Notice tone="error" className="mt-6">{error}</Notice>
      </div>
    );
  }
  if (!order) {
    return (
      <div aria-busy="true">
        <BackLink />
        <div className="skeleton mt-4 h-12 w-80" />
        <div className="skeleton mt-8 h-28" />
        <div className="skeleton mt-8 h-60" />
      </div>
    );
  }

  const o = order;
  const a = o.actions;
  const line = deliveryLine(o);
  const exception = ['rto', 'rto_received'].includes(o.status);

  return (
    <div>
      <BackLink />
      <div className="mt-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h1 className="t-h2 md:text-[2.25rem]">
          Order <span className="tnum">{o.orderNumber}</span>
        </h1>
        <p className="tnum text-slate">Placed {date(o.createdAt)}</p>
      </div>

      {/* Status */}
      <section aria-labelledby="status-title" className="mt-8">
        <h2 id="status-title" className="sr-only">Status</h2>
        {o.cancelled ? (
          <div className="bg-dhundh px-5 py-5 md:px-6">
            <p className="t-h3">This order was cancelled</p>
            {o.cancelReason && <p className="mt-1 text-slate">Reason: {o.cancelReason}</p>}
            <p className="mt-2">
              {o.paymentMethod === 'cod'
                ? 'Nothing was charged.'
                : o.refunds.length
                  ? 'Your refund is shown below.'
                  : o.paymentStatus === 'paid'
                    ? 'Your refund to the original payment method is being started.'
                    : 'Nothing was charged.'}
            </p>
          </div>
        ) : o.status === 'pending_payment' ? (
          a.canPay ? (
            <PaymentProblem orderNumber={o.orderNumber} expiresAt={o.paymentExpiresAt} user={me} title="Payment pending" showOrderLink={false} onPaid={() => load()} />
          ) : (
            <Notice>The time to pay for this order has run out. It will close shortly and your items go back to your cart.</Notice>
          )
        ) : o.status === 'payment_failed' ? (
          <div className="bg-dhundh px-5 py-5 md:px-6">
            <p className="t-h3">Payment not completed</p>
            <p className="mt-1">The order was closed because the payment did not finish in time. Nothing was charged and the items went back to your cart.</p>
          </div>
        ) : exception ? (
          <div className="bg-dhundh px-5 py-5 md:px-6">
            <p className="t-h3">{o.statusLabel}</p>
            <p className="mt-1">
              The courier could not deliver this parcel and is taking it back to us.
              {o.paymentMethod === 'prepaid' ? ' Your refund starts when it reaches us.' : ''} If this is a mistake, write to us and we will send it again.
            </p>
          </div>
        ) : (
          <>
            <p className={`t-h2 ${statusTone(o.status)}`}>{line || o.statusLabel}</p>
            <div className="mt-6 md:mt-8">
              <Tracker milestones={o.milestones} />
            </div>
          </>
        )}
      </section>

      {/* Courier */}
      {o.shipment && (
        <section aria-labelledby="ship-title" className="mt-10 border-t border-rule pt-8">
          <h2 id="ship-title" className="t-h3">Delivery updates</h2>
          <p className="mt-2 text-slate">
            {o.shipment.courier ? <>Shipped with <span className="text-neel">{o.shipment.courier}</span></> : 'Shipped'}
            {o.shipment.awb ? <> · Tracking number <span className="tnum text-neel">{o.shipment.awb}</span></> : null}
          </p>
          {o.shipment.events?.length ? (
            <div className="mt-5">
              <ShipmentEvents events={o.shipment.events} />
            </div>
          ) : (
            <p className="mt-3">The courier’s first scan will appear here, usually within a day of pickup.</p>
          )}
        </section>
      )}

      {/* Actions */}
      <Actions order={o} onCancel={() => setCancelOpen(true)} onReturn={() => setReturnOpen(true)} onApiError={onApiError} />

      <div className="mt-10 grid gap-x-12 gap-y-10 border-t border-rule pt-8 lg:grid-cols-12">
        <section aria-labelledby="items-title" className="lg:col-span-7">
          <h2 id="items-title" className="t-h3">Items</h2>
          <div className="mt-2">
            <OrderItems items={o.items} />
          </div>
        </section>
        <div className="space-y-8 lg:col-span-5">
          <section aria-labelledby="addr-title">
            <h2 id="addr-title" className="t-meta text-slate">Delivery address</h2>
            <AddressLines a={o.address} className="mt-1" />
          </section>
          <section aria-labelledby="pay-title">
            <h2 id="pay-title" className="t-meta text-slate">Payment</h2>
            <p className="mt-1 font-semibold">{o.paymentMethod === 'cod' ? 'Cash on delivery' : 'Online payment'}</p>
            <p className="text-slate">{o.paymentStatusLabel}</p>
          </section>
          <PriceRows rows={breakupRows(o.totals, { couponCode: o.couponCode })} total={o.totals.grandTotalPaise} />
        </div>
      </div>

      {o.refunds?.length > 0 && (
        <section aria-labelledby="ref-title" className="mt-10 border-t border-rule pt-8">
          <h2 id="ref-title" className="t-h3">Refunds</h2>
          <ul className="mt-3 divide-y divide-dhundh">
            {o.refunds.map((r, i) => (
              <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3">
                <div>
                  <p className="font-semibold">{rupees(r.amountPaise)} {REFUND_METHOD[r.method] || ''}</p>
                  <p className="t-meta tnum text-slate">
                    {dateTime(r.createdAt)}
                    {r.reference ? ` · Ref ${r.reference}` : ''}
                  </p>
                </div>
                <p className={r.status === 'processed' ? 'text-dhania' : 'text-slate'}>{REFUND_STATUS[r.status] || r.status}</p>
              </li>
            ))}
          </ul>
          {o.refunds.some((r) => r.status === 'initiated') && <p className="t-meta mt-2 text-slate">Banks usually take 5 to 7 working days to show a refund.</p>}
        </section>
      )}

      {o.returns?.length > 0 && (
        <section aria-labelledby="ret-title" className="mt-10 border-t border-rule pt-8">
          <h2 id="ret-title" className="t-h3">Problems you reported</h2>
          <ul className="mt-3 divide-y divide-dhundh">
            {o.returns.map((r) => (
              <li key={r.id} className="py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-x-6">
                  <p className="font-semibold">{reasons[r.reason] || r.reason}</p>
                  <p className={r.status === 'closed' ? 'text-dhania' : r.status === 'rejected' ? 'text-mirch' : 'text-slate'}>{RETURN_STATUS[r.status] || r.status}</p>
                </div>
                <p className="t-meta tnum text-slate">Reported {dateTime(r.createdAt)}</p>
                {r.adminNote && <p className="mt-1">{r.adminNote}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <CancelDialog open={cancelOpen} onClose={() => setCancelOpen(false)} order={o} onDone={(fresh) => setOrder(fresh)} onApiError={onApiError} />
      <ReturnDialog open={returnOpen} onClose={() => setReturnOpen(false)} order={o} reasons={reasons} onDone={load} onApiError={onApiError} />
    </div>
  );
}

function BackLink() {
  return (
    <Link to="/account/orders" className="-ml-1 inline-flex min-h-11 items-center gap-1.5 px-1 font-semibold text-slate hover:text-neel">
      <ArrowLeft size={18} strokeWidth={1.75} aria-hidden /> My orders
    </Link>
  );
}

function Actions({ order: o, onCancel, onReturn, onApiError }) {
  const a = o.actions;
  const navigate = useNavigate();
  const { refresh } = useCart();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);

  async function reorder() {
    if (busy) return;
    setBusy(true);
    try {
      const r = await api(`/orders/${o.orderNumber}/reorder`, { method: 'POST' });
      await refresh();
      if (!r.added) toast('These items are out of stock right now.', { tone: 'error' });
      else {
        toast(r.skipped ? `Added ${r.added} items. ${r.skipped} are out of stock.` : 'Added to your cart');
        navigate('/cart');
      }
    } catch (err) {
      if (!onApiError(err)) toast(err.message, { tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  const any = a.canCancel || a.canDownloadInvoice || a.canReorder || a.canReturn;
  if (!any) return null;
  return (
    <div className="mt-8 flex flex-wrap gap-3">
      {a.canReturn && <BusyButton onClick={onReturn}>Report a problem</BusyButton>}
      {a.canReorder && <BusyButton variant={a.canReturn ? 'secondary' : 'primary'} busy={busy} onClick={reorder}>Buy again</BusyButton>}
      {a.canDownloadInvoice && (
        <a href={`/api/orders/${o.orderNumber}/invoice`} download className="inline-flex min-h-12 items-center rounded-control bg-dhundh px-5 font-semibold hover:bg-rule">
          Download invoice
        </a>
      )}
      {a.canCancel && (
        <BusyButton variant="ghost" onClick={onCancel}>Cancel order</BusyButton>
      )}
    </div>
  );
}

const CANCEL_REASONS = [
  'Ordered by mistake',
  'Want to change items or quantity',
  'Want to change the delivery address',
  'Delivery date is too late',
  'Found it cheaper elsewhere',
];

function CancelDialog({ open, onClose, order, onDone, onApiError }) {
  const { toast } = useToast();
  const [choice, setChoice] = useState('');
  const [other, setOther] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const uid = useId();

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const reason = choice === 'other' ? other.trim() : choice;
    if (!reason || reason.length < 2) return setError(choice === 'other' ? 'Tell us in a few words.' : 'Choose a reason.');
    setBusy(true);
    setError('');
    try {
      const r = await api(`/orders/${order.orderNumber}/cancel`, { method: 'POST', body: { reason } });
      onDone(r.order);
      onClose();
      toast('Order cancelled');
    } catch (err) {
      if (!onApiError(err)) setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const prepaidPaid = order.paymentMethod === 'prepaid' && order.paymentStatus === 'paid';
  return (
    <Dialog open={open} onClose={() => !busy && onClose()} title="Cancel this order?">
      <form onSubmit={submit} noValidate>
        <p className="text-slate">
          {prepaidPaid ? `${rupees(order.grandTotalPaise)} goes back to your original payment method. Banks usually take 5 to 7 working days.` : 'Nothing will be charged.'}
        </p>
        <fieldset className="mt-5">
          <legend className="label">Why are you cancelling?</legend>
          <div className="space-y-1">
            {[...CANCEL_REASONS, 'other'].map((r) => (
              <label key={r} className="flex min-h-11 cursor-pointer items-center gap-3">
                <input type="radio" name={`${uid}-reason`} value={r} checked={choice === r} onChange={() => setChoice(r)} className="h-5 w-5 accent-neel" />
                {r === 'other' ? 'Something else' : r}
              </label>
            ))}
          </div>
        </fieldset>
        {choice === 'other' && (
          <div className="mt-3">
            <label htmlFor={`${uid}-other`} className="label">Tell us more</label>
            <textarea id={`${uid}-other`} className="input min-h-20" maxLength={300} value={other} onChange={(e) => setOther(e.target.value)} autoFocus />
          </div>
        )}
        {error && <Notice tone="error" className="mt-4">{error}</Notice>}
        <div className="mt-6 flex flex-wrap gap-3">
          <BusyButton type="submit" variant="danger" busy={busy}>Cancel order</BusyButton>
          <BusyButton variant="ghost" onClick={onClose}>Keep order</BusyButton>
        </div>
      </form>
    </Dialog>
  );
}

const PHOTO_REASONS = ['damaged', 'wrong_item', 'quality', 'expired'];

function ReturnDialog({ open, onClose, order, reasons, onDone, onApiError }) {
  const { toast } = useToast();
  const uid = useId();
  const [picked, setPicked] = useState({}); // orderItemId -> qty
  const [reason, setReason] = useState('');
  const [description, setDescription] = useState('');
  const [photos, setPhotos] = useState([]); // {file, url}
  const [upi, setUpi] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef(null);
  const cod = order.paymentMethod === 'cod';

  const photosRef = useRef(photos);
  photosRef.current = photos;
  useEffect(() => () => photosRef.current.forEach((p) => URL.revokeObjectURL(p.url)), []);

  function addFiles(list) {
    const room = 4 - photos.length;
    const next = Array.from(list || [])
      .filter((f) => f.type.startsWith('image/'))
      .slice(0, room)
      .map((file) => ({ file, url: URL.createObjectURL(file) }));
    if (list?.length > room) setError('You can add up to 4 photos.');
    setPhotos((xs) => [...xs, ...next]);
  }

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const items = Object.entries(picked).filter(([, q]) => q > 0).map(([id, q]) => ({ orderItemId: Number(id), quantity: q }));
    if (!items.length) return setError('Select the items with a problem.');
    if (!reason) return setError('Choose what went wrong.');
    if (PHOTO_REASONS.includes(reason) && !photos.length) return setError('Please add at least one photo so we can sort this out quickly.');
    if (cod && upi && !/^[\w.\-]{2,64}@[A-Za-z]{2,32}$/.test(upi.trim())) return setError('Enter a valid UPI ID, for example name@okbank.');
    setBusy(true);
    setError('');
    const fd = new FormData();
    fd.append('reason', reason);
    if (description.trim()) fd.append('description', description.trim());
    fd.append('items', JSON.stringify(items));
    if (cod && upi.trim()) fd.append('customerUpi', upi.trim());
    photos.forEach((p) => fd.append('photos', p.file));
    try {
      await api(`/orders/${order.orderNumber}/returns`, { method: 'POST', body: fd });
      toast('Thank you. We will look at it and get back to you.');
      setPicked({});
      setReason('');
      setDescription('');
      setPhotos([]);
      setUpi('');
      onClose();
      onDone();
    } catch (err) {
      if (!onApiError(err)) setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onClose={() => !busy && onClose()} title="Report a problem" wide>
      <form onSubmit={submit} noValidate className="space-y-6">
        <fieldset>
          <legend className="label">Which items?</legend>
          <ul className="divide-y divide-dhundh">
            {order.items.map((it) => {
              const on = picked[it.id] > 0;
              return (
                <li key={it.id} className="flex items-center gap-3 py-2.5">
                  <input
                    type="checkbox"
                    id={`${uid}-it-${it.id}`}
                    checked={on}
                    onChange={(e) => setPicked((x) => ({ ...x, [it.id]: e.target.checked ? it.quantity : 0 }))}
                    className="h-5 w-5 shrink-0 accent-neel"
                  />
                  <Thumb imagePath={it.imagePath} size={48} />
                  <label htmlFor={`${uid}-it-${it.id}`} className="min-w-0 flex-1 cursor-pointer">
                    <span className="block font-semibold leading-snug">{it.name}</span>
                    <span className="t-meta text-slate">{it.variantLabel}</span>
                  </label>
                  {on && it.quantity > 1 && (
                    <>
                      <label htmlFor={`${uid}-q-${it.id}`} className="sr-only">Quantity with a problem</label>
                      <select id={`${uid}-q-${it.id}`} className="input w-20 min-h-11 py-1" value={picked[it.id]} onChange={(e) => setPicked((x) => ({ ...x, [it.id]: Number(e.target.value) }))}>
                        {Array.from({ length: it.quantity }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
                      </select>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </fieldset>

        <div>
          <label htmlFor={`${uid}-reason`} className="label">What went wrong?</label>
          <select id={`${uid}-reason`} className="input" value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="">Choose one</option>
            {Object.entries(reasons).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>

        <div>
          <label htmlFor={`${uid}-desc`} className="label">Tell us more <span className="font-normal text-slate">(optional)</span></label>
          <textarea id={`${uid}-desc`} className="input min-h-24" maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>

        <div>
          <p className="label" id={`${uid}-photos`}>Photos {PHOTO_REASONS.includes(reason) ? '' : <span className="font-normal text-slate">(optional)</span>}</p>
          <p className="hint -mt-1 mb-3">A photo of the pack and the problem helps us decide quickly. Up to 4.</p>
          <div className="flex flex-wrap gap-3" aria-labelledby={`${uid}-photos`}>
            {photos.map((p, i) => (
              <div key={p.url} className="relative h-20 w-20">
                <img src={p.url} alt={`Photo ${i + 1}`} className="h-full w-full rounded-control object-cover" />
                <button type="button" onClick={() => { URL.revokeObjectURL(p.url); setPhotos((xs) => xs.filter((x) => x !== p)); }} className="absolute -right-2 -top-2 grid h-8 w-8 place-items-center rounded-full bg-neel text-chuna" aria-label={`Remove photo ${i + 1}`}>
                  <X size={16} strokeWidth={2} />
                </button>
              </div>
            ))}
            {photos.length < 4 && (
              <button type="button" onClick={() => fileRef.current?.click()} className="grid h-20 w-20 place-items-center rounded-control bg-dhundh text-slate hover:bg-rule hover:text-neel" aria-label="Add photos">
                <ImagePlus size={22} strokeWidth={1.75} />
              </button>
            )}
            <input ref={fileRef} type="file" accept="image/*" multiple className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
          </div>
        </div>

        {cod && (
          <div>
            <label htmlFor={`${uid}-upi`} className="label">UPI ID for a refund <span className="font-normal text-slate">(optional)</span></label>
            <input id={`${uid}-upi`} className="input" value={upi} onChange={(e) => setUpi(e.target.value.trim())} placeholder="name@okbank" autoComplete="off" spellCheck={false} aria-describedby={`${uid}-upi-hint`} />
            <p id={`${uid}-upi-hint`} className="hint">You paid cash, so if we refund, we send it here.</p>
          </div>
        )}

        {error && <Notice tone="error">{error}</Notice>}
        <div className="flex flex-wrap gap-3">
          <BusyButton type="submit" busy={busy}>Send to Parosa</BusyButton>
          <BusyButton variant="ghost" onClick={onClose}>Cancel</BusyButton>
        </div>
      </form>
    </Dialog>
  );
}
