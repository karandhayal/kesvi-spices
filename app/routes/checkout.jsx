import { useCallback, useEffect, useRef, useState } from 'react';
import { track, rupeesValue } from '../lib/pixel.js';
import { Link, redirect, useNavigate } from 'react-router';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, Lock } from 'lucide-react';
import { api, idempotencyKey } from '../lib/api.js';
import { rupees, deliveryRange } from '../lib/format.js';
import { noindex } from '../lib/seo.js';
import { useCart } from '../components/cart.jsx';
import { Logo } from '../components/Header.jsx';
import { Button } from '../components/ui.jsx';
import { AddressForm, AddressLines } from '../components/account/AddressForm.jsx';
import { ContactVerify } from '../components/account/ContactVerify.jsx';
import { PaymentProblem } from '../components/account/PaymentProblem.jsx';
import { payWithRazorpay } from '../components/account/razorpay.js';
import { BusyButton, Notice, PriceRows, Thumb, breakupRows, loginUrl, plural } from '../components/account/kit.jsx';

export const meta = () => noindex('Checkout');
export const handle = { bare: true };

export function loader({ context }) {
  if (!context.user) throw redirect(loginUrl('/checkout'));
  return null;
}

const ease = [0.22, 1, 0.36, 1];

export default function Checkout() {
  const navigate = useNavigate();
  const { cart, refresh } = useCart();

  const [me, setMe] = useState(null);
  const [addresses, setAddresses] = useState(null);
  const [states, setStates] = useState([]);
  const [loadError, setLoadError] = useState('');

  const [addressId, setAddressId] = useState(null);
  const [addressDone, setAddressDone] = useState(false);
  const [formFor, setFormFor] = useState(null); // null | 'new' | address

  const [method, setMethod] = useState(null);
  const [quote, setQuote] = useState(null);
  const [usePoints, setUsePoints] = useState(false);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState(null);
  const [verifying, setVerifying] = useState(false);

  const [note, setNote] = useState('');
  const [noteOpen, setNoteOpen] = useState(false);
  const [gstin, setGstin] = useState('');
  const [gstOpen, setGstOpen] = useState(false);
  const [gstError, setGstError] = useState('');

  const [placing, setPlacing] = useState(false);
  const [placeError, setPlaceError] = useState('');
  const [pending, setPending] = useState(null); // prepaid order created but not paid
  const keyRef = useRef(null);
  const paymentHeading = useRef(null);
  const problemHeading = useRef(null);

  const onAuthError = useCallback((err) => {
    if (err?.status === 401) {
      navigate(loginUrl('/checkout'), { replace: true });
      return true;
    }
    return false;
  }, [navigate]);

  // One idempotency key per checkout attempt; a new one only when what is being bought changes.
  useEffect(() => {
    keyRef.current = idempotencyKey();
    setPlaceError('');
  }, [addressId, method]);
  const placedRef = useRef(false);

  useEffect(() => {
    Promise.all([api('/me'), api('/me/addresses'), refresh()])
      .then(([m, a]) => {
        if (!m.user) return navigate(loginUrl('/checkout'), { replace: true });
        setMe(m.user);
        setStates(a.states);
        setAddresses(a.addresses);
        const def = a.addresses.find((x) => x.isDefault) || a.addresses[0];
        if (def) {
          setAddressId(def.id);
          setAddressDone(true);
        } else setFormFor('new');
      })
      .catch((err) => {
        if (!onAuthError(err)) setLoadError(err.message);
      });
  }, [refresh, navigate, onAuthError]);

  const runQuote = useCallback(
    async (wanted) => {
      if (!addressId) return null;
      setQuoting(true);
      try {
        const q = await api('/checkout/quote', { method: 'POST', body: { addressId, paymentMethod: wanted || 'prepaid', usePoints } });
        setQuote(q);
        setQuoteError(null);
        return q;
      } catch (err) {
        if (!onAuthError(err)) setQuoteError({ message: err.message, code: err.code });
        return null;
      } finally {
        setQuoting(false);
      }
    },
    [addressId, onAuthError, usePoints],
  );

  // Re-quote when the address, payment method, points choice or cart changes.
  const cartSig = cart ? `${cart.itemCount}:${cart.totals?.grandTotalPaise}:${cart.couponCode}` : '';
  useEffect(() => {
    if (!addressId || pending || placedRef.current) return;
    runQuote(method).then((q) => {
      if (!q || method) return;
      // First quote: pick a sensible default method.
      setMethod(q.onlinePaymentsEnabled || !q.cod.eligible ? 'prepaid' : 'cod');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addressId, method, cartSig, pending, usePoints]);

  const selected = addresses?.find((a) => a.id === addressId);
  const t = quote?.totals;
  const checkoutTracked = useRef(false);
  useEffect(() => {
    if (checkoutTracked.current || !cart?.items?.length) return;
    checkoutTracked.current = true;
    track('InitiateCheckout', {
      content_ids: cart.items.map((i) => String(i.variant?.id)).filter(Boolean),
      content_type: 'product',
      num_items: cart.items.reduce((n, i) => n + (i.quantity || 0), 0),
      currency: 'INR',
      value: rupeesValue(cart.totals?.grandTotalPaise),
    });
  }, [cart]);
  const codOk = quote?.cod?.eligible;
  const needsWhatsapp = quote && !codOk && /verify your mobile/i.test(quote.cod.reason || '');
  const prepaidOff = quote && !quote.onlinePaymentsEnabled && codOk;
  const lines = (cart?.lines || []).filter((l) => !['Out of stock', 'No longer available'].includes(l.problem));
  const ready = addressDone && selected && quote && method && !quoting && quote.serviceable !== false;

  function confirmAddress() {
    setAddressDone(true);
    requestAnimationFrame(() => paymentHeading.current?.focus());
  }

  async function onAddressSaved(addr) {
    const list = await api('/me/addresses').catch(() => null);
    if (list) setAddresses(list.addresses);
    else setAddresses((xs) => [...(xs || []).filter((x) => x.id !== addr.id), addr]);
    setFormFor(null);
    setAddressId(addr.id);
    confirmAddress();
  }

  async function onWhatsappVerified(user) {
    setMe(user);
    setVerifying(false);
    const q = await runQuote('cod');
    if (q?.cod?.eligible) setMethod('cod');
  }

  async function place() {
    if (placing || !ready) return;
    if (gstin && !/^[0-9A-Z]{15}$/.test(gstin)) {
      setGstError('GSTIN has 15 letters and numbers.');
      document.getElementById('gstin')?.focus();
      return;
    }
    setPlacing(true);
    setPlaceError('');
    try {
      const res = await api('/checkout/place-order', {
        method: 'POST',
        headers: { 'Idempotency-Key': keyRef.current },
        body: {
          addressId,
          paymentMethod: method,
          couponCode: quote.couponCode ?? null,
          ...(quote.rewards?.applied ? { usePoints: true } : {}),
          ...(note.trim() ? { customerNote: note.trim() } : {}),
          ...(gstin ? { gstin } : {}),
        },
      });
      if (res.paymentMethod === 'cod' || res.status !== 'pending_payment') {
        placedRef.current = true;
        refresh();
        navigate(`/order/${res.orderNumber}/placed`, { replace: true });
        return;
      }
      placedRef.current = true;
      const r = await payWithRazorpay(res.payment, { user: me });
      refresh(); // the cart has moved onto the order
      if (r.ok) {
        navigate(`/order/${r.orderNumber}/placed`, { replace: true });
        return;
      }
      setPending({ orderNumber: res.orderNumber, reason: r.reason === 'dismissed' ? '' : r.message, expiresAt: res.payment?.expiresAt });
      requestAnimationFrame(() => problemHeading.current?.focus());
    } catch (err) {
      if (onAuthError(err)) return;
      setPlaceError(err.message);
      if (err.code === 'OUT_OF_STOCK') {
        await refresh();
        runQuote(method);
      }
    } finally {
      setPlacing(false);
    }
  }

  // ---- Render -----------------------------------------------------------------------------

  if (loadError) {
    return (
      <Shell>
        <div className="page py-16">
          <Notice tone="error">{loadError}</Notice>
          <Button className="mt-6" onClick={() => window.location.reload()}>Try again</Button>
        </div>
      </Shell>
    );
  }

  if (pending) {
    return (
      <Shell>
        <div className="page max-w-[760px] py-10 md:py-16">
          <h1 className="t-h1">Almost there</h1>
          <p className="mt-3 text-slate">
            Order <span className="tnum font-semibold text-neel">{pending.orderNumber}</span> is saved and waiting for payment.
          </p>
          <div className="mt-8">
            <PaymentProblem orderNumber={pending.orderNumber} reason={pending.reason} expiresAt={pending.expiresAt} user={me} headingRef={problemHeading} />
          </div>
        </div>
      </Shell>
    );
  }

  const emptyCart = quoteError?.code === 'CART_EMPTY' || (cart && !cart.lines?.length && addresses);
  if (emptyCart) {
    return (
      <Shell>
        <div className="page flex flex-col items-center py-20 text-center">
          <h1 className="t-h1">Your cart is empty</h1>
          <p className="mt-3 text-slate">There is nothing to check out yet.</p>
          <Button to="/products" size="lg" className="mt-8">Browse the shop</Button>
        </div>
      </Shell>
    );
  }

  if (!addresses || !me) {
    return (
      <Shell>
        <div className="page grid gap-10 py-8 lg:grid-cols-12 lg:py-12" aria-busy="true">
          <div className="space-y-4 lg:col-span-7">
            <div className="skeleton h-12 w-48" />
            <div className="skeleton h-28" />
            <div className="skeleton h-28" />
          </div>
          <div className="skeleton hidden h-80 lg:col-span-4 lg:col-start-9 lg:block" />
        </div>
      </Shell>
    );
  }

  const placeLabel = method === 'cod' ? 'Place order' : t ? `Pay ${rupees(t.grandTotalPaise)}` : 'Pay now';

  return (
    <Shell>
      <div className="page pb-16 pt-6 lg:pt-10">
        <MobileTotal quote={quote} cart={cart} />

        <div className="grid gap-x-12 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <h1 className="t-h1 sr-only lg:not-sr-only">Checkout</h1>

            {/* 1. Address */}
            <Step n={1} title="Delivery address" first>
              {addressDone && selected && !formFor ? (
                <div className="flex items-start justify-between gap-6">
                  <div>
                    <AddressLines a={selected} />
                    {quote?.serviceable === false && <p className="field-error">Sorry, we do not deliver to this pincode yet. Choose another address.</p>}
                  </div>
                  <button type="button" className="min-h-11 shrink-0 px-1 font-semibold underline" onClick={() => setAddressDone(false)}>
                    Change
                  </button>
                </div>
              ) : formFor ? (
                <div>
                  {formFor !== 'new' && <p className="mb-4 font-semibold">Edit address</p>}
                  <AddressForm
                    address={formFor === 'new' ? null : formFor}
                    states={states}
                    defaults={{ fullName: me.name || '', phone: me.phone || '' }}
                    submitLabel={formFor === 'new' ? 'Deliver to this address' : 'Save and deliver here'}
                    onSaved={onAddressSaved}
                    onCancel={addresses.length ? () => setFormFor(null) : undefined}
                    showDefaultToggle={addresses.length > 0}
                  />
                </div>
              ) : (
                <AddressPicker
                  addresses={addresses}
                  value={addressId}
                  onChange={setAddressId}
                  onEdit={(a) => setFormFor(a)}
                  onAdd={() => setFormFor('new')}
                  onConfirm={confirmAddress}
                />
              )}
            </Step>

            {/* 2. Payment */}
            <Step n={2} title="Payment" headingRef={paymentHeading} muted={!addressDone}>
              {!addressDone ? (
                <p className="text-slate">Choose a delivery address first.</p>
              ) : !quote ? (
                quoteError ? <QuoteProblem error={quoteError} /> : <div className="space-y-3"><div className="skeleton h-20" /><div className="skeleton h-20" /></div>
              ) : (
                <fieldset>
                  <legend className="sr-only">Payment method</legend>
                  <div className="space-y-3">
                    <PayOption
                      value="prepaid"
                      checked={method === 'prepaid'}
                      onChange={setMethod}
                      disabled={prepaidOff}
                      title="Pay online"
                      detail="UPI, cards, netbanking and wallets, through Razorpay."
                      note={prepaidOff ? 'Online payment is unavailable right now.' : null}
                    />
                    <PayOption
                      value="cod"
                      checked={method === 'cod'}
                      onChange={setMethod}
                      disabled={!codOk}
                      title="Cash on delivery"
                      detail={codOk ? `Pay in cash or UPI when it arrives. ${rupees(quote.cod.feePaise)} fee.` : null}
                      note={!codOk ? quote.cod.reason : null}
                    >
                      {needsWhatsapp && (
                        <div className="mt-3">
                          {verifying ? (
                            <ContactVerify
                              channel="whatsapp"
                              initialDestination={me.phone || selected?.phone || ''}
                              intro="We send a code on WhatsApp. It takes a few seconds, and you only do it once."
                              onVerified={onWhatsappVerified}
                              onCancel={() => setVerifying(false)}
                            />
                          ) : (
                            <BusyButton variant="secondary" size="sm" onClick={() => setVerifying(true)}>Verify on WhatsApp</BusyButton>
                          )}
                        </div>
                      )}
                    </PayOption>
                  </div>
                </fieldset>
              )}
            </Step>

            {/* 3. Review */}
            <Step n={3} title="Review your order" muted={!addressDone}>
              {addressDone && (
                <div>
                  {quote?.expectedDelivery && (
                    <p className="text-lg font-semibold">Arrives {deliveryRange(quote.expectedDelivery)}</p>
                  )}
                  {quote?.notices?.length > 0 && (
                    <Notice tone="error" className="mt-4">
                      <ul className="space-y-1">{quote.notices.map((n) => <li key={n}>{n}</li>)}</ul>
                      <Link to="/cart" className="mt-1 inline-block underline">Review cart</Link>
                    </Notice>
                  )}
                  {quote?.couponError && <Notice tone="error" className="mt-4">Coupon not applied: {quote.couponError}</Notice>}
                  {quote?.rewards?.enabled && quote.rewards.balance > 0 && (
                    <div className="mt-4 rounded-control bg-dhundh p-4">
                      {quote.rewards.usablePoints > 0 ? (
                        <label className="flex cursor-pointer items-start gap-3">
                          <input type="checkbox" checked={usePoints} onChange={(e) => setUsePoints(e.target.checked)} className="mt-1 h-5 w-5 accent-neel" />
                          <span>
                            <span className="font-semibold">Use {quote.rewards.usablePoints} Parosa points</span> and save <span className="tnum font-semibold text-dhania">{rupees(quote.rewards.usableValuePaise)}</span>
                            <span className="t-meta block text-slate">You have {quote.rewards.balance} points.</span>
                          </span>
                        </label>
                      ) : (
                        <p className="t-meta text-slate">You have {quote.rewards.balance} Parosa points. You can use them from {quote.rewards.minRedeemPoints} points.</p>
                      )}
                    </div>
                  )}
                  <ul className="mt-4 divide-y divide-dhundh">
                    {lines.map((l) => (
                      <li key={l.id} className="flex items-center gap-4 py-3">
                        <Thumb color={l.product?.color} image={l.product?.image} size={64} />
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold leading-snug">{l.product?.name}</p>
                          <p className="t-meta tnum text-slate">{l.variant?.label} · Qty {l.quantity}</p>
                        </div>
                        <p className="t-price">{rupees((l.variant?.pricePaise || 0) * l.quantity)}</p>
                      </li>
                    ))}
                  </ul>
                  <Link to="/cart" className="t-meta mt-1 inline-flex min-h-11 items-center font-semibold underline">Change items or coupon</Link>

                  <div className="mt-4 space-y-4 border-t border-dhundh pt-4">
                    <Disclosure open={noteOpen} onToggle={() => setNoteOpen((x) => !x)} label="Add a delivery note">
                      <label htmlFor="note" className="label">Note for the delivery</label>
                      <textarea id="note" className="input min-h-24" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} aria-describedby="note-hint" />
                      <p id="note-hint" className="hint">For example, “Call before coming, gate is round the back.”</p>
                    </Disclosure>
                    <Disclosure open={gstOpen} onToggle={() => setGstOpen((x) => !x)} label="Add GSTIN for a business invoice">
                      <label htmlFor="gstin" className="label">GSTIN</label>
                      <input
                        id="gstin"
                        className="input tnum max-w-xs"
                        value={gstin}
                        maxLength={15}
                        autoCapitalize="characters"
                        spellCheck={false}
                        onChange={(e) => {
                          setGstin(e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, ''));
                          setGstError('');
                        }}
                        aria-invalid={gstError ? true : undefined}
                        aria-describedby="gstin-hint"
                      />
                      <p id="gstin-hint" className={gstError ? 'field-error' : 'hint'}>{gstError || 'Printed on your tax invoice. 15 characters.'}</p>
                    </Disclosure>
                  </div>
                </div>
              )}
            </Step>

            <div className="mt-8 border-t border-rule pt-6 lg:hidden">
              <PlaceBlock t={t} label={placeLabel} busy={placing} disabled={!ready} onPlace={place} error={placeError} method={method} />
            </div>
          </div>

          <aside aria-labelledby="sum-title" className="hidden lg:col-span-5 lg:col-start-8 lg:block xl:col-span-4 xl:col-start-9">
            <div className="sticky top-8 bg-dhundh px-7 py-7">
              <h2 id="sum-title" className="t-h3">Order summary</h2>
              <p className="t-meta mt-1 text-slate">{plural(lines.reduce((s, l) => s + l.quantity, 0), 'item')}</p>
              {t ? (
                <PriceRows className="mt-5" rows={breakupRows(t, { couponCode: quote.couponCode })} total={t.grandTotalPaise} />
              ) : cart?.totals ? (
                <PriceRows className="mt-5" rows={breakupRows(cart.totals, { couponCode: cart.couponCode, deliveryText: 'After address' })} total={cart.totals.itemsSubtotalPaise - cart.totals.discountPaise} totalLabel="Items total" totalNote="" />
              ) : null}
              <div className="mt-6">
                <PlaceBlock t={t} label={placeLabel} busy={placing} disabled={!ready} onPlace={place} error={placeError} method={method} />
              </div>
            </div>
          </aside>
        </div>
      </div>
    </Shell>
  );
}

function Shell({ children }) {
  return (
    <div className="min-h-dvh bg-chuna">
      <header className="bg-chuna">
        <div className="page flex h-[var(--header-h)] items-center justify-between gap-4">
          <Logo />
          <p className="t-meta flex items-center gap-1.5 text-slate">
            <Lock size={16} strokeWidth={1.75} aria-hidden /> Secure checkout
          </p>
          <Link to="/cart" className="hidden min-h-11 items-center font-semibold underline sm:inline-flex">Back to cart</Link>
        </div>
        <div className="leheriya" aria-hidden />
      </header>
      {children}
    </div>
  );
}

function Step({ n, title, children, headingRef, muted, first }) {
  return (
    <section aria-labelledby={`step-${n}`} className={`${first ? 'mt-4 lg:mt-8' : ''} border-b border-rule py-6 md:py-8`}>
      <h2 id={`step-${n}`} ref={headingRef} tabIndex={-1} className={`t-h2 mb-5 flex items-baseline gap-3 outline-none ${muted ? 'text-slate' : ''}`}>
        <span className="tnum text-slate" aria-hidden>{n}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

function AddressPicker({ addresses, value, onChange, onEdit, onAdd, onConfirm }) {
  return (
    <div>
      <fieldset>
        <legend className="sr-only">Saved addresses</legend>
        <div className="grid gap-3">
          {addresses.map((a) => {
            const on = a.id === value;
            return (
              <div key={a.id} className={`relative rounded-control px-4 py-4 pl-12 transition-shadow duration-[120ms] ${on ? 'ring-2 ring-inset ring-neel' : 'ring-1 ring-inset ring-rule hover:ring-slate'}`}>
                <input
                  type="radio"
                  name="address"
                  id={`addr-${a.id}`}
                  checked={on}
                  onChange={() => onChange(a.id)}
                  className="absolute left-4 top-5 h-5 w-5 accent-neel"
                />
                <label htmlFor={`addr-${a.id}`} className="block cursor-pointer">
                  <span className="t-meta mb-1 block text-slate">
                    {a.type === 'work' ? 'Work' : a.type === 'other' ? 'Other' : 'Home'}
                    {a.isDefault ? ' · Default' : ''}
                  </span>
                  <AddressLines a={a} />
                </label>
                <button type="button" className="absolute right-2 top-2 min-h-11 px-2 font-semibold underline" onClick={() => onEdit(a)} aria-label={`Edit address of ${a.fullName}, ${a.line1}`}>
                  Edit
                </button>
              </div>
            );
          })}
        </div>
      </fieldset>
      <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
        <Button onClick={onConfirm} disabled={!value}>Deliver to this address</Button>
        <button type="button" className="min-h-11 font-semibold underline" onClick={onAdd}>Add a new address</button>
      </div>
    </div>
  );
}

function PayOption({ value, checked, onChange, disabled, title, detail, note, children }) {
  return (
    <div className={`rounded-control px-4 py-4 transition-shadow duration-[120ms] ${checked ? 'ring-2 ring-inset ring-neel' : 'ring-1 ring-inset ring-rule'} ${disabled ? 'bg-dhundh/60' : ''}`}>
      <label className={`flex gap-3 ${disabled ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
        <input type="radio" name="pay" value={value} checked={checked} disabled={disabled} onChange={() => onChange(value)} className="mt-1 h-5 w-5 shrink-0 accent-neel" aria-describedby={note ? `pay-${value}-note` : undefined} />
        <span>
          <span className={`block font-semibold ${disabled ? 'text-slate' : ''}`}>{title}</span>
          {detail && <span className="t-meta block text-slate">{detail}</span>}
          {note && <span id={`pay-${value}-note`} className="t-meta mt-1 block text-neel">{note}</span>}
        </span>
      </label>
      {children && <div className="pl-8">{children}</div>}
    </div>
  );
}

function Disclosure({ open, onToggle, label, children }) {
  return (
    <div>
      <button type="button" className="flex min-h-11 items-center gap-2 font-semibold" aria-expanded={open} onClick={onToggle}>
        <ChevronDown size={18} strokeWidth={1.75} className={`transition-transform duration-[200ms] ${open ? 'rotate-180' : ''}`} aria-hidden />
        {label}
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2, ease }} className="overflow-hidden">
            <div className="pb-2 pl-7 pt-2">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function PlaceBlock({ t, label, busy, disabled, onPlace, error, method }) {
  return (
    <div>
      {error && <Notice tone="error" className="mb-4">{error}</Notice>}
      <BusyButton size="lg" className="w-full" busy={busy} disabled={disabled} onClick={onPlace}>
        {label}
      </BusyButton>
      <p className="t-meta mt-3 text-slate">
        {method === 'cod' ? 'You pay when the parcel arrives.' : 'You will pay on Razorpay’s secure window.'} By placing the order you agree to our{' '}
        <Link to="/terms" className="underline">terms</Link> and <Link to="/refunds" className="underline">refund policy</Link>.
      </p>
      {t && t.taxTotalPaise > 0 && <p className="t-meta mt-1 text-slate">Includes GST of {rupees(t.taxTotalPaise)}.</p>}
    </div>
  );
}

function MobileTotal({ quote, cart }) {
  const [open, setOpen] = useState(false);
  const t = quote?.totals || cart?.totals;
  if (!t) return null;
  return (
    <div className="-mx-4 bg-dhundh px-4 sm:-mx-6 sm:px-6 lg:hidden">
      <button type="button" className="flex min-h-14 w-full items-center justify-between gap-4 text-left" aria-expanded={open} aria-controls="mobile-summary" onClick={() => setOpen((x) => !x)}>
        <span className="flex items-center gap-2 font-semibold">
          {open ? 'Hide' : 'Show'} order summary
          <ChevronDown size={18} strokeWidth={1.75} className={`transition-transform duration-[200ms] ${open ? 'rotate-180' : ''}`} aria-hidden />
        </span>
        <span className="t-price text-xl">{rupees(t.grandTotalPaise)}</span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div id="mobile-summary" initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} transition={{ duration: 0.2, ease }} className="overflow-hidden">
            <PriceRows className="pb-5" rows={breakupRows(t, { couponCode: quote?.couponCode ?? cart?.couponCode })} total={t.grandTotalPaise} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function QuoteProblem({ error }) {
  return (
    <Notice tone="error">
      {error.message}{' '}
      {error.code === 'OUT_OF_STOCK' && <Link to="/cart" className="underline">Go to cart</Link>}
    </Notice>
  );
}
