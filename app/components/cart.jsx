import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { track, rupeesValue } from '../lib/pixel.js';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Link, useLocation } from 'react-router';
import { Minus, Plus, Trash2, X } from 'lucide-react';
import { api } from '../lib/api.js';
import { rupees } from '../lib/format.js';
import { useToast } from './toast.jsx';
import { Button, ProductImage } from './ui.jsx';

const CartCtx = createContext(null);

export function CartProvider({ children }) {
  const [cart, setCart] = useState(null);
  const [open, setOpen] = useState(false);
  const [flight, setFlight] = useState(null);
  const [bump, setBump] = useState(0);
  const cartIconRef = useRef(null);
  const { toast, announce } = useToast();
  const location = useLocation();
  const reduce = useReducedMotion();

  const refresh = useCallback(async () => {
    try {
      const { cart: c } = await api('/cart');
      setCart(c);
      return c;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);
  useEffect(() => setOpen(false), [location.pathname]);

  /** Add a pack size. `fromEl` (the pack image) makes it fly to the cart icon. */
  const add = useCallback(
    async (variantId, quantity = 1, { name, fromEl, openSheet = false } = {}) => {
      try {
        const res = await api('/cart/items', { method: 'POST', body: { variantId, quantity } });
        setCart(res.cart);
        const line = res.cart?.items?.find((i) => i.variant?.id === variantId);
        const unit = line?.variant?.pricePaise;
        track('AddToCart', { content_ids: [String(variantId)], content_type: 'product', currency: 'INR', ...(unit ? { value: rupeesValue(unit * quantity) } : {}) });
        if (fromEl && cartIconRef.current && !reduce) {
          const a = fromEl.getBoundingClientRect();
          const b = cartIconRef.current.getBoundingClientRect();
          setFlight({ src: fromEl.currentSrc || fromEl.src, from: a, to: b, key: Date.now() });
        } else setBump((n) => n + 1);
        announce(`${name || 'Item'} added to cart`);
        if (res.result?.capped) toast('We added as many as we have in stock.');
        if (openSheet) setOpen(true);
        return true;
      } catch (err) {
        toast(err.message, { tone: 'error' });
        return false;
      }
    },
    [announce, toast, reduce],
  );

  const setQty = useCallback(async (itemId, quantity) => {
    try {
      const res = await api(`/cart/items/${itemId}`, { method: 'PATCH', body: { quantity } });
      setCart(res.cart);
      if (res.result?.capped) toast('That is all we have in stock.');
    } catch (err) {
      toast(err.message, { tone: 'error' });
    }
  }, [toast]);

  const remove = useCallback(async (itemId) => {
    try {
      const res = await api(`/cart/items/${itemId}`, { method: 'DELETE' });
      setCart(res.cart);
    } catch (err) {
      toast(err.message, { tone: 'error' });
    }
  }, [toast]);

  const value = { cart, setCart, refresh, add, setQty, remove, open, setOpen, cartIconRef, bump, count: cart?.itemCount || 0 };
  return (
    <CartCtx.Provider value={value}>
      {children}
      <AnimatePresence>
        {flight && (
          <motion.img
            key={flight.key}
            src={flight.src}
            alt=""
            aria-hidden
            className="pointer-events-none fixed z-[95] object-contain"
            style={{ left: 0, top: 0, width: 56, height: 56 }}
            initial={{ x: flight.from.left + flight.from.width / 2 - 28, y: flight.from.top + flight.from.height / 2 - 28, scale: 1, opacity: 1 }}
            animate={{
              x: [flight.from.left + flight.from.width / 2 - 28, (flight.from.left + flight.to.left) / 2, flight.to.left + flight.to.width / 2 - 28],
              y: [flight.from.top + flight.from.height / 2 - 28, Math.min(flight.from.top, flight.to.top) - 60, flight.to.top + flight.to.height / 2 - 28],
              scale: [1, 0.7, 0.3],
              opacity: [1, 1, 0],
            }}
            transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1], times: [0, 0.5, 1] }}
            onAnimationComplete={() => {
              setFlight(null);
              setBump((n) => n + 1);
            }}
          />
        )}
      </AnimatePresence>
      <MiniCart />
    </CartCtx.Provider>
  );
}

export const useCart = () => useContext(CartCtx);

export function FreeDeliveryMeter({ totals, settings }) {
  const threshold = settings?.shipping?.freeShippingThresholdPaise || 0;
  if (!threshold || !totals) return null;
  const remaining = totals.freeShippingRemainingPaise;
  const progress = remaining ? Math.max(0, Math.min(1, 1 - remaining / threshold)) : 1;
  return (
    <div>
      <p className="t-meta">{remaining ? <>Add {rupees(remaining)} more for free delivery</> : <span className="text-dhania">Free delivery on this order</span>}</p>
      <div className="mt-2 h-1 w-full bg-dhundh" aria-hidden>
        <div className={`h-1 origin-left transition-transform duration-[320ms] ${remaining ? 'bg-neel' : 'bg-dhania'}`} style={{ transform: `scaleX(${progress})` }} />
      </div>
    </div>
  );
}

function MiniCart() {
  const { cart, open, setOpen, setQty, remove } = useCart();
  const panelRef = useRef(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    if (!open) return undefined;
    const prev = document.activeElement;
    panelRef.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
      if (e.key === 'Tab' && panelRef.current) {
        const f = panelRef.current.querySelectorAll('a[href],button:not([disabled]),input');
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      prev?.focus?.();
    };
  }, [open, setOpen]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[80]">
          <motion.div className="absolute inset-0 bg-neel/40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)} />
          <motion.aside
            ref={panelRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label="Your cart"
            className="absolute inset-x-0 bottom-0 flex max-h-[85dvh] flex-col bg-chuna shadow-float outline-none md:inset-y-0 md:left-auto md:right-0 md:max-h-none md:w-[420px]"
            initial={reduce ? { opacity: 0 } : { y: '100%', x: 0 }}
            animate={reduce ? { opacity: 1 } : { y: 0, x: 0 }}
            exit={reduce ? { opacity: 0 } : { y: '100%' }}
            transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="flex items-center justify-between border-b border-dhundh px-5 py-4">
              <h2 className="t-h3">Your cart{cart?.itemCount ? ` (${cart.itemCount})` : ''}</h2>
              <button className="-mr-2 grid h-11 w-11 place-items-center rounded-control hover:bg-dhundh" onClick={() => setOpen(false)} aria-label="Close cart">
                <X size={20} strokeWidth={1.75} />
              </button>
            </div>
            {!cart?.lines?.length ? (
              <div className="px-5 py-10">
                <p className="text-slate">Your cart is empty.</p>
                <Button to="/products" className="mt-5" onClick={() => setOpen(false)}>Browse the shop</Button>
              </div>
            ) : (
              <>
                <ul className="flex-1 divide-y divide-dhundh overflow-y-auto px-5">
                  {cart.lines.map((l) => (
                    <li key={l.id} className="flex gap-4 py-4">
                      <div className={`field-${l.product?.color || 'haze'} h-20 w-20 shrink-0`}>
                        <ProductImage image={l.product?.image} sizes="80px" className="h-full w-full object-contain p-1.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <Link to={`/products/${l.product?.slug}`} className="font-semibold leading-snug hover:underline">{l.product?.name}</Link>
                        <p className="t-meta text-slate">{l.variant?.label}</p>
                        {l.problem && <p className="t-meta text-mirch">{l.problem}</p>}
                        <div className="mt-2 flex items-center justify-between">
                          <QtyStepper value={l.quantity} max={l.variant?.maxQty || 20} onChange={(q) => setQty(l.id, q)} label={l.product?.name} />
                          <span className="t-price">{rupees((l.variant?.pricePaise || 0) * l.quantity)}</span>
                        </div>
                      </div>
                      <button className="-mr-2 grid h-11 w-11 shrink-0 place-items-center self-start rounded-control text-slate hover:bg-dhundh hover:text-neel" onClick={() => remove(l.id)} aria-label={`Remove ${l.product?.name} ${l.variant?.label}`}>
                        <Trash2 size={18} strokeWidth={1.75} />
                      </button>
                    </li>
                  ))}
                </ul>
                <div className="space-y-4 border-t border-dhundh px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-4">
                  <MiniMeter />
                  <div className="flex items-baseline justify-between">
                    <span className="font-semibold">Subtotal</span>
                    <span className="t-price text-xl">{rupees(cart.totals.itemsSubtotalPaise - cart.totals.discountPaise)}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <Button variant="secondary" to="/cart">View cart</Button>
                    <Button to="/checkout" disabled={!cart.canCheckout}>Checkout</Button>
                  </div>
                </div>
              </>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}

function MiniMeter() {
  const { cart } = useCart();
  const [settings, setSettings] = useState(null);
  useEffect(() => {
    api('/settings/public').then(setSettings).catch(() => {});
  }, []);
  return <FreeDeliveryMeter totals={cart?.totals} settings={settings} />;
}

export function QtyStepper({ value, max = 20, min = 0, onChange, label = 'item' }) {
  // min=0 (default): at 1 the minus becomes "remove" (cart lines). min>=1: minus stops at min (PDP).
  const removes = min < 1 && value <= 1;
  return (
    <div className="inline-flex items-center rounded-control ring-1 ring-inset ring-rule">
      <button type="button" className="grid h-11 w-11 place-items-center disabled:opacity-40" onClick={() => onChange(value - 1)} disabled={min >= 1 && value <= min} aria-label={removes ? `Remove ${label}` : `Decrease quantity of ${label}`}>
        {removes ? <Trash2 size={16} strokeWidth={1.75} /> : <Minus size={16} strokeWidth={1.75} />}
      </button>
      <span className="tnum w-8 text-center font-semibold" aria-live="polite">{value}</span>
      <button type="button" className="grid h-11 w-11 place-items-center disabled:opacity-40" onClick={() => onChange(value + 1)} disabled={value >= max} aria-label={`Increase quantity of ${label}`}>
        <Plus size={16} strokeWidth={1.75} />
      </button>
    </div>
  );
}
