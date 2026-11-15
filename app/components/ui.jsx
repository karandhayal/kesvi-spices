import { forwardRef } from 'react';
import { Link } from 'react-router';
import { rupees } from '../lib/format.js';

const base = 'inline-flex items-center justify-center gap-2 rounded-control font-semibold transition-[background-color,color,transform] duration-[120ms] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 select-none';
const variants = {
  primary: 'bg-neel text-chuna hover:bg-neel-soft',
  haldi: 'bg-haldi text-neel hover:brightness-95',
  secondary: 'bg-dhundh text-neel hover:bg-rule',
  ghost: 'text-neel hover:bg-dhundh',
  danger: 'bg-chuna text-mirch ring-1 ring-inset ring-mirch hover:bg-mirch hover:text-chuna',
};
const sizes = { sm: 'min-h-10 px-3 text-[0.9375rem]', md: 'min-h-12 px-5 text-base', lg: 'min-h-14 px-6 text-[1.0625rem]' };

export const Button = forwardRef(function Button({ variant = 'primary', size = 'md', className = '', to, busy, children, ...rest }, ref) {
  const cls = `${base} ${variants[variant]} ${sizes[size]} ${className}`;
  if (to) return <Link ref={ref} to={to} className={cls} {...rest}>{children}</Link>;
  return (
    <button ref={ref} className={cls} aria-busy={busy || undefined} disabled={busy || rest.disabled} {...rest}>
      {busy ? <Spinner /> : null}
      {children}
    </button>
  );
});

export function Spinner({ className = '' }) {
  return <span aria-hidden className={`inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent ${className}`} />;
}

export function Price({ pricePaise, mrpPaise, size = 'md', className = '' }) {
  const save = mrpPaise > pricePaise ? mrpPaise - pricePaise : 0;
  const big = size === 'lg';
  return (
    <div className={`flex flex-wrap items-baseline gap-x-2 ${className}`}>
      <span className={`t-price ${big ? 'text-4xl md:text-5xl' : 'text-[1.3125rem]'}`}>{rupees(pricePaise)}</span>
      {save > 0 && (
        <>
          <s className="tnum text-slate" aria-label={`MRP ${rupees(mrpPaise)}`}>{rupees(mrpPaise)}</s>
          {big && <span className="t-meta text-mirch">Save {rupees(save)}</span>}
        </>
      )}
    </div>
  );
}

// Product images are generated at 480/800/1200 px in AVIF and WebP (see scripts/build-images.js).
export function ProductImage({ image, sizes = '(min-width: 1024px) 25vw, 50vw', className = '', priority = false, alt }) {
  if (!image?.path) return <div className={`aspect-square ${className}`} aria-hidden />;
  const set = (ext) => [480, 800, 1200].map((w) => `${image.path}-${w}.${ext} ${w}w`).join(', ');
  return (
    <picture className="contents">
      <source type="image/avif" srcSet={set('avif')} sizes={sizes} />
      <source type="image/webp" srcSet={set('webp')} sizes={sizes} />
      <img
        src={`${image.path}-800.webp`}
        alt={alt ?? image.alt ?? ''}
        width={image.width || 1200}
        height={image.height || 1200}
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : undefined}
        decoding="async"
        className={className}
      />
    </picture>
  );
}

export function VegMark({ className = '' }) {
  return (
    <svg viewBox="0 0 20 20" className={`h-4 w-4 ${className}`} role="img" aria-label="Vegetarian">
      <rect x="1" y="1" width="18" height="18" fill="none" stroke="#2F7D4F" strokeWidth="2" />
      <circle cx="10" cy="10" r="5" fill="#2F7D4F" />
    </svg>
  );
}

export function Field({ label, hint, error, id, children }) {
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      {children}
      {error ? <p id={`${id}-error`} className="field-error">{error}</p> : hint ? <p id={`${id}-hint`} className="hint">{hint}</p> : null}
    </div>
  );
}

export function Skeleton({ className = '' }) {
  return <div aria-hidden className={`skeleton ${className}`} />;
}
