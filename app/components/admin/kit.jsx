// Small building blocks shared by every admin screen. Dense, flat, keyboard-first.
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Check, ChevronLeft, ChevronRight, Copy, X } from 'lucide-react';
import { api } from '../../lib/api.js';
import { Spinner } from '../ui.jsx';

// ---- Admin context (user + live queue counts) ----------------------------------------------

export const AdminCtx = createContext({ user: null, isOwner: false, summary: null, refreshSummary: () => {} });
export const useAdmin = () => useContext(AdminCtx);

// ---- Data hook ----------------------------------------------------------------------------------

/** Fetches a JSON API path in the browser. Returns { data, error, loading, reload, setData }. */
export function useApi(path) {
  const [state, setState] = useState({ data: null, error: null, loading: Boolean(path) });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!path) return undefined;
    const ctrl = new AbortController();
    setState((s) => ({ ...s, loading: true, error: null }));
    api(path, { signal: ctrl.signal })
      .then((data) => setState({ data, error: null, loading: false }))
      .catch((error) => {
        if (error.name !== 'AbortError') setState((s) => ({ ...s, error, loading: false }));
      });
    return () => ctrl.abort();
  }, [path, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  const setData = useCallback((fn) => setState((s) => ({ ...s, data: typeof fn === 'function' ? fn(s.data) : fn })), []);
  return { ...state, reload, setData };
}

// ---- Money ------------------------------------------------------------------------------------------

/** "49.5" → 4950. Empty → null. Invalid → NaN (the API rejects it with a field error). */
export function toPaise(text) {
  if (text === '' || text == null) return null;
  const n = Number(String(text).replace(/[,₹\s]/g, ''));
  return Number.isFinite(n) ? Math.round(n * 100) : Number.NaN;
}
/** 4950 → "49.5" for an input. */
export const fromPaise = (p) => (p == null ? '' : String(p / 100));

// ---- Labels and tones -----------------------------------------------------------------------------

export const STATUS = {
  pending_payment: ['Payment pending', 'slate'],
  payment_failed: ['Payment not completed', 'mirch'],
  placed: ['To confirm', 'haldi'],
  confirmed: ['To pack', 'haldi'],
  packed: ['To ship', 'haldi'],
  shipped: ['Shipped', 'aasmani'],
  out_for_delivery: ['Out for delivery', 'aasmani'],
  delivered: ['Delivered', 'dhania'],
  cancelled: ['Cancelled', 'slate'],
  rto: ['Returning to us', 'mirch'],
  rto_received: ['Returned to us', 'mirch'],
};
export const PAYMENT = {
  pending: ['Awaiting payment', 'slate'],
  paid: ['Paid', 'dhania'],
  failed: ['Payment failed', 'mirch'],
  cod_due: ['COD due', 'haldi'],
  cod_collected: ['COD collected', 'dhania'],
  refunded: ['Refunded', 'slate'],
  partially_refunded: ['Partly refunded', 'slate'],
  cancelled: ['Not charged', 'slate'],
};
const DOT = { haldi: 'bg-haldi', mirch: 'bg-mirch', aasmani: 'bg-aasmani', dhania: 'bg-dhania', slate: 'bg-slate', sarson: 'bg-sarson' };

export function Badge({ tone = 'slate', children, className = '' }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-control bg-dhundh px-2 py-0.5 text-[0.8125rem] font-medium leading-5 ${className}`}>
      <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${DOT[tone] || DOT.slate}`} />
      {children}
    </span>
  );
}
export const StatusBadge = ({ status }) => <Badge tone={STATUS[status]?.[1]}>{STATUS[status]?.[0] || status}</Badge>;
export const PaymentBadge = ({ status, method }) => (
  <Badge tone={PAYMENT[status]?.[1]}>
    {method === 'cod' && !String(status).startsWith('cod') ? 'COD · ' : method === 'prepaid' && status === 'paid' ? 'Prepaid · ' : ''}
    {PAYMENT[status]?.[0] || status}
  </Badge>
);

// ---- Layout pieces ---------------------------------------------------------------------------------

export function PageHeader({ title, back, children, sub }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        {back && (
          <Link to={back.to} className="-ml-2 mb-1 inline-flex min-h-9 items-center gap-1 rounded-control px-2 text-[0.875rem] font-medium text-slate hover:bg-dhundh hover:text-neel">
            <ChevronLeft size={16} strokeWidth={1.75} aria-hidden /> {back.label}
          </Link>
        )}
        <h1 className="text-[1.625rem] font-bold leading-tight [font-variation-settings:'wdth'_88]">{title}</h1>
        {sub && <div className="mt-1 text-[0.9375rem] text-slate">{sub}</div>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Section({ title, children, actions, className = '', id }) {
  const hid = useId();
  return (
    <section aria-labelledby={title ? hid : undefined} className={className} id={id}>
      {(title || actions) && (
        <div className="mb-2 flex min-h-9 items-center justify-between gap-3">
          {title && <h2 id={hid} className="text-[1.0625rem] font-semibold">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

/** Flat grey block. The only "card" the admin uses. */
export const Block = ({ children, className = '' }) => <div className={`rounded-control bg-dhundh p-4 ${className}`}>{children}</div>;

export function Loading({ label = 'Loading' }) {
  return (
    <div className="flex min-h-40 items-center gap-2 text-slate" role="status">
      <Spinner /> {label}…
    </div>
  );
}

export function ErrorNote({ error, onRetry }) {
  if (!error) return null;
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-control bg-dhundh px-4 py-3 text-[0.9375rem]">
      <span className="h-2 w-2 rounded-full bg-mirch" aria-hidden />
      <span className="font-medium">{error.message || String(error)}</span>
      {onRetry && (
        <button type="button" onClick={onRetry} className="min-h-9 rounded-control px-2 font-semibold underline hover:bg-rule">
          Try again
        </button>
      )}
    </div>
  );
}

export function Empty({ children }) {
  return <p className="rounded-control bg-dhundh px-4 py-6 text-[0.9375rem] text-slate">{children}</p>;
}

// ---- Buttons (compact) --------------------------------------------------------------------------------

const btnBase = 'inline-flex items-center justify-center gap-2 rounded-control font-semibold whitespace-nowrap transition-colors duration-[120ms] disabled:cursor-not-allowed disabled:opacity-50 select-none';
const btnTone = {
  primary: 'bg-neel text-chuna hover:bg-neel-soft',
  secondary: 'bg-dhundh text-neel hover:bg-rule',
  ghost: 'text-neel hover:bg-dhundh',
  danger: 'text-mirch ring-1 ring-inset ring-mirch hover:bg-mirch hover:text-chuna',
};
const btnSize = { sm: 'min-h-9 px-3 text-[0.875rem]', md: 'min-h-11 px-4 text-[0.9375rem]' };

export function Btn({ tone = 'secondary', size = 'md', busy, to, href, className = '', children, ...rest }) {
  const cls = `${btnBase} ${btnTone[tone]} ${btnSize[size]} ${className}`;
  if (to) return <Link to={to} className={cls} {...rest}>{children}</Link>;
  if (href) return <a href={href} className={cls} {...rest}>{children}</a>;
  return (
    <button type="button" className={cls} aria-busy={busy || undefined} {...rest} disabled={busy || rest.disabled}>
      {busy && <Spinner />}
      {children}
    </button>
  );
}

export function CopyButton({ text, label = 'Copy' }) {
  const [done, setDone] = useState(false);
  return (
    <Btn
      size="sm"
      tone="ghost"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          /* clipboard blocked: the text is visible anyway */
        }
      }}
      aria-label={done ? 'Copied' : label}
    >
      {done ? <Check size={16} strokeWidth={1.75} aria-hidden /> : <Copy size={16} strokeWidth={1.75} aria-hidden />}
      {done ? 'Copied' : label}
    </Btn>
  );
}

// ---- Tabs (links that keep the URL as the source of truth) ---------------------------------------------

export function TabLinks({ tabs, current, label, onSelect }) {
  return (
    <nav aria-label={label} className="-mx-4 mb-4 overflow-x-auto px-4 md:mx-0 md:px-0">
      <ul className="flex min-w-max gap-1 border-b border-rule">
        {tabs.map((t) => {
          const active = t.value === current;
          const cls = `relative -mb-px inline-flex min-h-11 items-center gap-2 rounded-t-control px-3 text-[0.9375rem] font-medium hover:bg-dhundh ${active ? 'border-b-2 border-neel text-neel' : 'text-slate'}`;
          const inner = (
            <>
              {t.label}
              {t.count != null && t.count > 0 && <span className="tnum rounded-full bg-dhundh px-1.5 text-[0.8125rem] font-semibold text-neel">{t.count}</span>}
            </>
          );
          return (
            <li key={t.value || 'all'}>
              {onSelect ? (
                <button type="button" className={cls} aria-current={active ? 'page' : undefined} onClick={() => onSelect(t.value)}>{inner}</button>
              ) : (
                <Link to={t.to} className={cls} aria-current={active ? 'page' : undefined}>{inner}</Link>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function Pager({ page, total, pageSize, onPage }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return <p className="mt-3 text-[0.875rem] text-slate tnum">{total} {total === 1 ? 'result' : 'results'}</p>;
  return (
    <nav aria-label="Pages" className="mt-3 flex items-center justify-between gap-3">
      <p className="text-[0.875rem] text-slate tnum">
        {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}
      </p>
      <div className="flex gap-1">
        <Btn size="sm" tone="ghost" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page">
          <ChevronLeft size={16} aria-hidden /> Previous
        </Btn>
        <Btn size="sm" tone="ghost" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page">
          Next <ChevronRight size={16} aria-hidden />
        </Btn>
      </div>
    </nav>
  );
}

// ---- Tables ------------------------------------------------------------------------------------------------

export const th = 'px-3 py-2 text-left text-[0.8125rem] font-semibold text-slate whitespace-nowrap';
export const td = 'px-3 py-2.5 align-top';
export function Table({ children, label, className = '' }) {
  return (
    <div className={`overflow-x-auto ${className}`}>
      <table className="w-full border-collapse text-[0.9375rem]">
        {label && <caption className="sr-only">{label}</caption>}
        {children}
      </table>
    </div>
  );
}
export const Tr = ({ children, className = '', ...rest }) => (
  <tr className={`border-t border-rule hover:bg-dhundh/60 ${className}`} {...rest}>{children}</tr>
);

// ---- Form controls -------------------------------------------------------------------------------------------

export const inputCls = 'input min-h-11 py-2';

export function Text({ label, hint, error, id, className = '', counter, value, ...rest }) {
  const auto = useId();
  const fid = id || auto;
  const describedBy = [error && `${fid}-error`, hint && `${fid}-hint`].filter(Boolean).join(' ') || undefined;
  const Tag = rest.rows ? 'textarea' : 'input';
  return (
    <div className={className}>
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={fid} className="label">{label}</label>
        {counter && (
          <span className={`tnum text-[0.8125rem] ${String(value ?? '').length > counter ? 'font-semibold text-mirch' : 'text-slate'}`} aria-live="polite">
            {String(value ?? '').length}/{counter}
          </span>
        )}
      </div>
      <Tag id={fid} className={`${inputCls} ${rest.rows ? 'leading-snug' : ''}`} aria-invalid={error ? true : undefined} aria-describedby={describedBy} value={value ?? ''} {...rest} />
      {hint && <p id={`${fid}-hint`} className="hint">{hint}</p>}
      {error && <p id={`${fid}-error`} className="field-error">{error}</p>}
    </div>
  );
}

export function Money({ label, hint, error, value, onChange, id, className = '', ...rest }) {
  const auto = useId();
  const fid = id || auto;
  return (
    <div className={className}>
      <label htmlFor={fid} className="label">{label}</label>
      <div className="relative">
        <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate">₹</span>
        <input
          id={fid}
          inputMode="decimal"
          className={`${inputCls} pl-7 tnum`}
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ''))}
          aria-invalid={error ? true : undefined}
          aria-describedby={[error && `${fid}-error`, hint && `${fid}-hint`].filter(Boolean).join(' ') || undefined}
          {...rest}
        />
      </div>
      {hint && <p id={`${fid}-hint`} className="hint">{hint}</p>}
      {error && <p id={`${fid}-error`} className="field-error">{error}</p>}
    </div>
  );
}

export function Select({ label, hint, error, id, className = '', children, ...rest }) {
  const auto = useId();
  const fid = id || auto;
  return (
    <div className={className}>
      <label htmlFor={fid} className="label">{label}</label>
      <select id={fid} className={`${inputCls} pr-8`} aria-invalid={error ? true : undefined} aria-describedby={error ? `${fid}-error` : hint ? `${fid}-hint` : undefined} {...rest}>
        {children}
      </select>
      {hint && <p id={`${fid}-hint`} className="hint">{hint}</p>}
      {error && <p id={`${fid}-error`} className="field-error">{error}</p>}
    </div>
  );
}

/** A switch is a checkbox with role=switch: one label, one state, Space toggles it. */
export function Toggle({ label, hint, checked, onChange, disabled, error }) {
  const id = useId();
  return (
    <div className="flex items-start gap-3 py-1">
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={Boolean(checked)}
        aria-describedby={hint ? `${id}-hint` : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-[120ms] disabled:opacity-50 ${checked ? 'bg-neel' : 'bg-rule'}`}
      >
        <span className={`absolute h-5 w-5 rounded-full bg-chuna transition-transform duration-[120ms] ${checked ? 'translate-x-6' : 'translate-x-1'}`} />
        <span className="sr-only">{label}</span>
      </button>
      <div className="min-w-0">
        <label htmlFor={id} className="block cursor-pointer text-[0.9375rem] font-semibold leading-7">{label}</label>
        {hint && <p id={`${id}-hint`} className="text-[0.8125rem] text-slate">{hint}</p>}
        {error && <p className="field-error">{error}</p>}
      </div>
    </div>
  );
}

export function Check2({ label, checked, onChange, hint }) {
  const id = useId();
  return (
    <div className="flex min-h-11 items-center gap-2">
      <input id={id} type="checkbox" checked={Boolean(checked)} onChange={(e) => onChange(e.target.checked)} className="h-5 w-5 accent-[var(--color-neel)]" />
      <label htmlFor={id} className="text-[0.9375rem] font-medium">{label}</label>
      {hint && <span className="text-[0.8125rem] text-slate">{hint}</span>}
    </div>
  );
}

// ---- Dialogs (native <dialog>: real focus trap, Escape closes, focus returns) ---------------------------------

export function Dialog({ open, onClose, title, children, footer, wide = false, side = false, describedBy }) {
  const ref = useRef(null);
  const opener = useRef(null);
  const hid = useId();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      opener.current = document.activeElement;
      el.showModal();
      const first = el.querySelector('[data-autofocus]') || (side ? el.querySelector('[data-close]') : el.querySelector('input:not([type=hidden]):not([disabled]), select, textarea, button:not([data-close])'));
      first?.focus();
    } else if (!open && el.open) {
      el.close();
      opener.current?.focus?.();
    }
  }, [open, side]);
  const pos = side
    ? `${side === 'left' ? 'mr-auto ml-0 max-w-xs' : 'ml-auto mr-0 max-w-xl'} my-0 h-dvh max-h-dvh w-[calc(100%-40px)] rounded-none`
    : `m-auto w-[calc(100%-24px)] ${wide ? 'max-w-2xl' : 'max-w-lg'} max-h-[calc(100dvh-24px)] rounded-control`;
  return (
    <dialog
      ref={ref}
      aria-labelledby={hid}
      aria-describedby={describedBy}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className={`${pos} bg-chuna p-0 text-neel shadow-float backdrop:bg-neel/40`}
    >
      {open && (
        <div className="flex max-h-[inherit] flex-col">
          <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-2">
            <h2 id={hid} className="text-[1.1875rem] font-semibold">{title}</h2>
            <button type="button" data-close onClick={onClose} className="-mr-2 grid h-11 w-11 place-items-center rounded-control hover:bg-dhundh" aria-label="Close">
              <X size={20} strokeWidth={1.75} />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">{children}</div>
          {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-rule px-5 py-3">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

/** Yes/no confirmation for destructive or irreversible actions. */
export function Confirm({ open, onClose, title, body, confirmLabel, tone = 'primary', busy, onConfirm, children }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Btn tone="ghost" onClick={onClose}>Keep it</Btn>
          <Btn tone={tone} busy={busy} onClick={onConfirm} data-autofocus={tone === 'primary' ? true : undefined}>{confirmLabel}</Btn>
        </>
      }
    >
      {body && <div className="text-[0.9375rem] text-slate">{body}</div>}
      {children}
    </Dialog>
  );
}

/** Wraps an async action with busy state, a toast and API field errors. */
export function useAction(toast) {
  const [busy, setBusy] = useState(null);
  const [errors, setErrors] = useState({});
  const run = useCallback(
    async (key, fn, { success, onDone } = {}) => {
      setBusy(key);
      setErrors({});
      try {
        const out = await fn();
        if (success) toast(success);
        onDone?.(out);
        return out;
      } catch (err) {
        setErrors(err.fields && Object.keys(err.fields).length ? err.fields : { _: err.message });
        toast(err.message || 'That did not work.', { tone: 'error' });
        return undefined;
      } finally {
        setBusy(null);
      }
    },
    [toast],
  );
  return { busy, errors, setErrors, run };
}

export const COLORS = ['haldi', 'mirch', 'aasmani', 'dhania', 'sarson', 'haze'];
export function Swatch({ color, className = '' }) {
  return <span aria-hidden className={`inline-block h-3 w-3 shrink-0 rounded-[3px] field-${color || 'haze'} ${className}`} />;
}

export const dl = 'grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-4 gap-y-1.5 text-[0.9375rem]';

/** "+919876543210" → "+91 98765 43210" */
export const phone = (p) => {
  const m = /^\+91(\d{5})(\d{5})$/.exec(p || '');
  return m ? `+91 ${m[1]} ${m[2]}` : p || '';
};

export const STATUS_TEXT = {
  pending_payment: 'Waiting for payment', payment_failed: 'Payment not completed', placed: 'Order placed', confirmed: 'Confirmed',
  packed: 'Packed', shipped: 'Shipped', out_for_delivery: 'Out for delivery', delivered: 'Delivered', cancelled: 'Cancelled',
  rto: 'Returning to us', rto_received: 'Returned to us',
};
