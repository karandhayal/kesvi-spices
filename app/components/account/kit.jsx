// Small pieces shared by login, cart, checkout and the account area.
import { forwardRef, useEffect, useRef, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { ProductImage, Spinner } from '../ui.jsx';
import { rupees } from '../../lib/format.js';

/** Only same-site relative paths survive as a post-login destination. */
export function safeNext(next, fallback = '/account') {
  if (typeof next !== 'string' || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return fallback;
  if (next.startsWith('/login')) return fallback;
  return next;
}

export const loginUrl = (next) => `/login?next=${encodeURIComponent(next)}`;

/** True only once `flag` has been on for `ms` (so fast loads never flash a skeleton). */
export function useDelayed(flag, ms = 150) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!flag) {
      setOn(false);
      return undefined;
    }
    const t = setTimeout(() => setOn(true), ms);
    return () => clearTimeout(t);
  }, [flag, ms]);
  return on;
}

// Order items carry the pack image but not the category colour; the image name tells us which pack it is.
const FIELD_BY_IMAGE = [
  [/turmeric|haldi/, 'haldi'],
  [/chilli|mirch/, 'mirch'],
  [/coriander|dhania/, 'dhania'],
  [/atta|wheat/, 'aasmani'],
  [/mustard|sarson|oil/, 'sarson'],
];
export function fieldFor({ color, imagePath } = {}) {
  if (color) return color;
  const name = String(imagePath || '').split('/').pop();
  return FIELD_BY_IMAGE.find(([re]) => re.test(name))?.[1] || 'haze';
}

/** A pack on its colour field, sized as a square thumbnail. */
export function Thumb({ color, image, imagePath, size = 80, className = '', alt = '' }) {
  const img = image || (imagePath ? { path: imagePath } : null);
  return (
    <div className={`field-${fieldFor({ color, imagePath: img?.path })} shrink-0 ${className}`} style={{ width: size, height: size }}>
      <ProductImage image={img} alt={alt} sizes={`${size}px`} className="h-full w-full object-contain p-[8%]" />
    </div>
  );
}

/** Button that keeps its width while busy: the label stays (invisible) and a spinner sits on top. */
export const BusyButton = forwardRef(function BusyButton({ busy, children, className = '', variant = 'primary', size = 'md', disabled, onClick, type = 'button', ...rest }, ref) {
  const variants = {
    primary: 'bg-neel text-chuna hover:bg-neel-soft',
    secondary: 'bg-dhundh text-neel hover:bg-rule',
    ghost: 'text-neel hover:bg-dhundh',
    danger: 'bg-mirch text-chuna hover:brightness-95',
    dangerOutline: 'bg-chuna text-mirch ring-1 ring-inset ring-mirch hover:bg-mirch/[0.07]',
  };
  const sizes = { sm: 'min-h-10 px-3 text-[0.9375rem]', md: 'min-h-12 px-5 text-base', lg: 'min-h-14 px-6 text-[1.0625rem]' };
  return (
    <button
      ref={ref}
      className={`relative inline-flex select-none items-center justify-center rounded-control font-semibold transition-[background-color,transform] duration-[120ms] active:scale-[0.98] disabled:cursor-not-allowed ${busy ? '' : 'disabled:opacity-50'} ${variants[variant]} ${sizes[size]} ${className}`}
      aria-busy={busy || undefined}
      aria-disabled={busy || disabled || undefined}
      disabled={disabled}
      type={type}
      // While busy the click is swallowed (also stops a second form submit) but focus stays put.
      onClick={busy ? (e) => e.preventDefault() : onClick}
      {...rest}
    >
      <span className={busy ? 'invisible' : 'contents'}>{children}</span>
      {busy && (
        <span className="absolute inset-0 grid place-items-center">
          <Spinner />
        </span>
      )}
    </button>
  );
});

/** Inline message. `error` is announced; `info` is quiet. */
export function Notice({ tone = 'info', children, className = '', onClose }) {
  const error = tone === 'error';
  return (
    <div role={error ? 'alert' : 'status'} className={`flex gap-3 rounded-control px-4 py-3 ${error ? 'bg-mirch/[0.07] text-mirch' : tone === 'success' ? 'bg-dhania/[0.08] text-dhania' : 'bg-dhundh text-neel'} ${className}`}>
      {error && <AlertCircle size={20} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden />}
      <div className="min-w-0 flex-1 text-[0.9375rem] font-medium">{children}</div>
      {onClose && (
        <button type="button" onClick={onClose} className="-my-2 -mr-2 grid h-11 w-11 shrink-0 place-items-center rounded-control hover:bg-chuna/60" aria-label="Dismiss">
          <X size={18} strokeWidth={1.75} />
        </button>
      )}
    </div>
  );
}

/** A label/value list for money. `rows` = [{label, value (paise), tone, note}] */
export function PriceRows({ rows, total, totalLabel = 'Total', totalNote = '(incl. all taxes)', className = '' }) {
  return (
    <dl className={`space-y-2.5 ${className}`}>
      {rows.filter(Boolean).map((r) => (
        <div key={r.label} className="flex items-baseline justify-between gap-4">
          <dt className="text-slate">{r.label}</dt>
          <dd className={`tnum text-right font-medium ${r.tone === 'save' ? 'text-dhania' : ''}`}>
            {r.text ?? (r.tone === 'save' ? `− ${rupees(r.value)}` : rupees(r.value))}
          </dd>
        </div>
      ))}
      {total != null && (
        <div className="flex items-baseline justify-between gap-4 border-t border-rule pt-3">
          <dt className="font-semibold">
            {totalLabel} <span className="t-meta font-normal text-slate">{totalNote}</span>
          </dt>
          <dd className="t-price text-[1.3125rem]">{rupees(total)}</dd>
        </div>
      )}
    </dl>
  );
}

/** Price breakup rows from server totals (cart, quote or order). */
export function breakupRows(t, { couponCode, deliveryText } = {}) {
  if (!t) return [];
  const savings = t.productSavingsPaise ?? Math.max(0, (t.mrpTotalPaise || 0) - (t.itemsSubtotalPaise || 0));
  return [
    { label: 'Items (MRP)', value: t.mrpTotalPaise },
    savings > 0 && { label: 'Savings on MRP', value: savings, tone: 'save' },
    t.discountPaise > 0 && { label: couponCode ? `Coupon ${couponCode}` : 'Coupon', value: t.discountPaise, tone: 'save' },
    t.pointsDiscountPaise > 0 && { label: 'Parosa points', value: t.pointsDiscountPaise, tone: 'save' },
    { label: 'Delivery', value: t.shippingFeePaise, text: deliveryText ?? (t.shippingFeePaise ? undefined : 'Free') },
    t.codFeePaise > 0 && { label: 'Cash on delivery fee', value: t.codFeePaise },
  ];
}

/** Native <dialog> as a modal: focus trap, Escape and inert background for free. */
export function Dialog({ open, onClose, title, children, wide = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose?.();
      }}
      aria-labelledby="dialog-title"
      className={`m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto bg-chuna p-0 text-neel shadow-float backdrop:bg-neel/40 md:m-auto md:rounded-control ${wide ? 'md:max-w-[640px]' : 'md:max-w-[480px]'}`}
    >
      {open && (
        <div className="px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-4 md:px-7 md:pb-7 md:pt-6">
          <div className="mb-4 flex items-start justify-between gap-4">
            <h2 id="dialog-title" className="t-h3 pt-2">{title}</h2>
            <button type="button" onClick={onClose} className="-mr-2 grid h-11 w-11 shrink-0 place-items-center rounded-control hover:bg-dhundh" aria-label="Close">
              <X size={20} strokeWidth={1.75} />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

/** Focus a step's heading after it changes (screen readers hear where they are). */
export function useFocusOnChange(dep) {
  const ref = useRef(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    ref.current?.focus({ preventScroll: false });
  }, [dep]);
  return ref;
}

/** Seconds left until a resend is allowed. */
export function useCountdown(seconds) {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (left <= 0) return undefined;
    const t = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return [left, () => setLeft(seconds)];
}

export const arriving = (isoDate) =>
  isoDate ? new Date(`${String(isoDate).slice(0, 10)}T00:00:00+05:30`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' }) : '';

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const stripCountry = (p) => String(p || '').replace(/^\+91/, '');
