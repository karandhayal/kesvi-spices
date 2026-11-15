import { useEffect, useState } from 'react';
import { Link, useRouteLoaderData } from 'react-router';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle } from 'lucide-react';
import { api } from '../lib/api.js';
import { rupees } from '../lib/format.js';
import { noindex } from '../lib/seo.js';
import { useCart, QtyStepper, FreeDeliveryMeter } from '../components/cart.jsx';
import { useToast } from '../components/toast.jsx';
import { Button } from '../components/ui.jsx';
import { BusyButton, PriceRows, Thumb, breakupRows, loginUrl, plural, useDelayed } from '../components/account/kit.jsx';

export const meta = () => noindex('Your cart');

export default function CartPage() {
  const root = useRouteLoaderData('root');
  const user = root?.user;
  const settings = root?.settings;
  const { cart, setCart, setQty, remove, refresh } = useCart();
  const [loaded, setLoaded] = useState(false);
  const slow = useDelayed(!loaded);

  // Always show fresh prices and stock on the cart page.
  useEffect(() => {
    refresh().finally(() => setLoaded(true));
  }, [refresh]);

  const checkoutHref = user ? '/checkout' : loginUrl('/checkout');

  if (!loaded && !cart) {
    return (
      <div className="page py-10 md:py-14" aria-busy="true">
        <h1 className="t-h1">Your cart</h1>
        {slow && (
          <div className="mt-8 grid gap-10 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-7">
              {[0, 1].map((i) => (
                <div key={i} className="flex gap-4">
                  <div className="skeleton h-24 w-24 md:h-32 md:w-32" />
                  <div className="flex-1 space-y-3 pt-1">
                    <div className="skeleton h-5 w-2/3" />
                    <div className="skeleton h-4 w-1/4" />
                    <div className="skeleton h-10 w-32 rounded-control" />
                  </div>
                </div>
              ))}
            </div>
            <div className="skeleton h-72 lg:col-span-4 lg:col-start-9" />
          </div>
        )}
      </div>
    );
  }

  if (!cart?.lines?.length) {
    return (
      <div className="page flex flex-col items-center py-20 text-center md:py-28">
        <h1 className="t-h1">Your cart is empty</h1>
        <p className="mt-3 max-w-[40ch] text-slate">Atta from our chakki, masale ground in small lots and kachi ghani sarson tel. Start with what you run out of first.</p>
        <Button to="/products" size="lg" className="mt-8">Browse the shop</Button>
        {!user && (
          <p className="mt-6 text-slate">
            Saved something on another device? <Link to={loginUrl('/cart')} className="font-semibold text-neel underline">Log in</Link> to see it.
          </p>
        )}
      </div>
    );
  }

  const t = cart.totals;
  const problems = cart.lines.filter((l) => l.problem);

  return (
    <div className="page pb-36 pt-8 md:pb-20 md:pt-12">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h1 className="t-h1">Your cart</h1>
        <p className="text-slate">{plural(cart.itemCount, 'item')}</p>
      </div>

      <div className="mt-8 grid gap-x-10 gap-y-10 lg:grid-cols-12">
        <section aria-label="Items" className="lg:col-span-7">
          {problems.length > 0 && (
            <div role="alert" className="mb-6 flex gap-3 bg-mirch/[0.07] px-4 py-3 text-mirch">
              <AlertCircle size={20} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden />
              <p className="font-medium">
                {problems.length === 1 ? 'One item needs your attention.' : `${problems.length} items need your attention.`} Items that are out of stock are left out of your total.
              </p>
            </div>
          )}
          <ul className="divide-y divide-dhundh border-y border-dhundh">
            <AnimatePresence initial={false}>
              {cart.lines.map((l) => (
                <motion.li
                  key={l.id}
                  layout="position"
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.2, ease: [0.5, 0, 0.75, 0] }}
                  className="overflow-hidden"
                >
                  <CartLine line={l} onQty={(q) => setQty(l.id, q)} onRemove={() => remove(l.id)} />
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
          <Link to="/products" className="mt-5 inline-flex min-h-11 items-center font-semibold underline">Continue shopping</Link>
        </section>

        <aside aria-labelledby="summary-title" className="lg:col-span-5 lg:col-start-8 xl:col-span-4 xl:col-start-9">
          <div className="lg:sticky lg:top-[calc(var(--header-h)+32px)]">
            <h2 id="summary-title" className="t-h2">Summary</h2>
            <div className="mt-5">
              <FreeDeliveryMeter totals={t} settings={settings} />
            </div>
            <PriceRows
              className="mt-6"
              rows={breakupRows(t, { couponCode: cart.couponCode })}
              total={t.grandTotalPaise}
              totalLabel="Total"
              totalNote="(incl. all taxes)"
            />
            <p className="t-meta mt-2 text-slate">Cash on delivery adds {rupees(settings?.cod?.feePaise || 0)}. Delivery date is confirmed at checkout.</p>

            <Coupon cart={cart} user={user} onCart={setCart} />

            <div className="mt-8 hidden md:block">
              <Button to={checkoutHref} size="lg" className="w-full" aria-disabled={!cart.canCheckout || undefined} onClick={(e) => !cart.canCheckout && e.preventDefault()}>
                {user ? 'Checkout' : 'Log in to checkout'}
              </Button>
              {!user && <p className="t-meta mt-3 text-slate">Your cart is kept when you log in.</p>}
            </div>
          </div>
        </aside>
      </div>

      {/* Sticky checkout bar on phones */}
      <div className="fixed inset-x-0 bottom-0 z-40 bg-chuna px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 shadow-float md:hidden">
        <div className="flex items-center gap-4">
          <div className="min-w-0 flex-1">
            <p className="t-meta text-slate">Total</p>
            <p className="t-price text-xl leading-tight">{rupees(t.grandTotalPaise)}</p>
          </div>
          <Button to={checkoutHref} size="lg" className="flex-1" aria-disabled={!cart.canCheckout || undefined} onClick={(e) => !cart.canCheckout && e.preventDefault()}>
            {user ? 'Checkout' : 'Log in to checkout'}
          </Button>
        </div>
      </div>
    </div>
  );
}

function CartLine({ line: l, onQty, onRemove }) {
  const v = l.variant;
  const p = l.product;
  const out = l.problem === 'Out of stock' || l.problem === 'No longer available';
  return (
    <div className="flex gap-4 py-5 md:gap-6">
      <Link to={p ? `/products/${p.slug}` : '#'} tabIndex={-1} aria-hidden className={out ? 'opacity-50' : ''}>
        <Thumb color={p?.color} image={p?.image} size={96} className="md:!h-32 md:!w-32" />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <Link to={p ? `/products/${p.slug}` : '#'} className="t-h3 hover:underline">{p?.name || 'Item'}</Link>
            <p className="t-meta text-slate">{v?.label}</p>
          </div>
          <div className="text-right">
            <p className="t-price text-lg">{rupees((v?.pricePaise || 0) * l.quantity)}</p>
            {l.quantity > 1 && <p className="t-meta tnum text-slate">{rupees(v?.pricePaise || 0)} each</p>}
            {!l.quantity || v?.mrpPaise <= v?.pricePaise ? null : (
              <p className="t-meta tnum text-slate">
                <s aria-label={`MRP ${rupees(v.mrpPaise * l.quantity)}`}>{rupees(v.mrpPaise * l.quantity)}</s>
              </p>
            )}
          </div>
        </div>
        {l.problem && (
          <p className="t-meta mt-1.5 flex items-center gap-1.5 text-mirch">
            <AlertCircle size={16} strokeWidth={1.75} aria-hidden />
            {l.problem}
            {out ? '. Remove it to continue with the rest.' : '. We have lowered the quantity at checkout.'}
          </p>
        )}
        {!l.problem && v?.lowStock && <p className="t-meta mt-1.5 text-slate">Only a few left</p>}
        <div className="mt-auto flex items-center gap-4 pt-3">
          {!out && <QtyStepper value={l.quantity} max={v?.maxQty || 20} onChange={onQty} label={`${p?.name} ${v?.label}`} />}
          <button type="button" onClick={onRemove} className="min-h-11 px-1 font-medium text-slate underline hover:text-neel" aria-label={`Remove ${p?.name} ${v?.label}`}>
            Remove
          </button>
        </div>
      </div>
    </div>
  );
}

function Coupon({ cart, user, onCart }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(Boolean(cart.couponCode));
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!user) {
    return (
      <p className="mt-6 border-t border-dhundh pt-5 text-[0.9375rem]">
        Have a coupon? <Link to={loginUrl('/cart')} className="font-semibold underline">Log in to apply it</Link>.
      </p>
    );
  }

  async function apply(e) {
    e.preventDefault();
    if (busy || !code.trim()) return;
    setBusy(true);
    setError('');
    try {
      const res = await api('/cart/coupon', { method: 'POST', body: { code: code.trim() } });
      onCart(res.cart);
      setCode('');
      toast(`Coupon ${res.cart.couponCode} applied`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function removeCoupon() {
    setBusy(true);
    try {
      const res = await api('/cart/coupon', { method: 'DELETE' });
      onCart(res.cart);
    } catch (err) {
      toast(err.message, { tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  if (cart.couponCode) {
    return (
      <div className="mt-6 border-t border-dhundh pt-5">
        <div className="flex items-center justify-between gap-4">
          <p>
            <span className="font-semibold">{cart.couponCode}</span>{' '}
            {cart.couponError ? <span className="text-mirch">not applied</span> : <span className="text-dhania">applied{cart.totals.discountPaise ? `, you save ${rupees(cart.totals.discountPaise)}` : ''}</span>}
          </p>
          <BusyButton variant="ghost" size="sm" busy={busy} onClick={removeCoupon}>Remove</BusyButton>
        </div>
        {cart.couponError && <p className="field-error" role="alert">{cart.couponError}</p>}
      </div>
    );
  }

  return (
    <div className="mt-6 border-t border-dhundh pt-5">
      {!open ? (
        <button type="button" className="min-h-11 font-semibold underline" onClick={() => setOpen(true)} aria-expanded="false">
          Have a coupon code?
        </button>
      ) : (
        <form onSubmit={apply} noValidate>
          <label htmlFor="coupon" className="label">Coupon code</label>
          <div className="flex gap-2">
            <input
              id="coupon"
              className="input"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/\s/g, ''))}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              maxLength={40}
              autoFocus
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'coupon-error' : undefined}
            />
            <BusyButton type="submit" variant="secondary" busy={busy} disabled={!code.trim()}>Apply</BusyButton>
          </div>
          {error && <p id="coupon-error" role="alert" className="field-error">{error}</p>}
        </form>
      )}
    </div>
  );
}
