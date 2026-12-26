import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { ChevronDown } from 'lucide-react';
import { api } from '../lib/api.js';
import { rupees } from '../lib/format.js';
import { ProductImage } from './ui.jsx';

const cache = new Map();
const COPY = {
  combos: 'Boxes of our staples, priced lower than buying each one.',
  atta: 'Chakki-ground wheat and multigrain flour.',
  spices: 'Single-ingredient powders, stone-ground in small batches.',
  'mustard-oil': 'Kachi ghani, cold-pressed in our own mill.',
};

// Desktop shelf menu: the link still goes to the shelf; hovering or the arrow button shows its products.
export function MegaItem({ to, label, slug }) {
  const [open, setOpen] = useState(false);
  const [products, setProducts] = useState(() => cache.get(slug) || null);
  const timer = useRef(null);
  const wrap = useRef(null);
  const location = useLocation();
  useEffect(() => setOpen(false), [location.pathname]);

  function load() {
    if (cache.has(slug)) return;
    api(`/products?category=${slug}&sort=popular`)
      .then((r) => {
        cache.set(slug, r.products.slice(0, 4));
        setProducts(r.products.slice(0, 4));
      })
      .catch(() => {});
  }
  const show = () => { clearTimeout(timer.current); load(); timer.current = setTimeout(() => setOpen(true), 120); };
  const hide = () => { clearTimeout(timer.current); timer.current = setTimeout(() => setOpen(false), 150); };

  return (
    <li
      ref={wrap}
      className="relative"
      onMouseEnter={show}
      onMouseLeave={hide}
      onKeyDown={(e) => { if (e.key === 'Escape') { setOpen(false); wrap.current?.querySelector('a')?.focus(); } }}
      onBlur={(e) => { if (!wrap.current?.contains(e.relatedTarget)) setOpen(false); }}
    >
      <span className="flex items-center">
        <NavLink to={to} className={({ isActive }) => `rounded-control py-2 pl-3 pr-1 font-medium hover:bg-dhundh ${isActive ? 'underline decoration-2 underline-offset-[10px]' : ''}`}>{label}</NavLink>
        <button type="button" aria-expanded={open} aria-label={`Show ${label} products`} onClick={() => { load(); setOpen((o) => !o); }} className="grid h-9 w-7 place-items-center rounded-control hover:bg-dhundh">
          <ChevronDown size={16} strokeWidth={1.75} aria-hidden className={`transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      </span>
      {open && (
        <div className="absolute left-0 top-full z-50 mt-2 w-[min(46rem,80vw)] rounded-control bg-chuna p-5 shadow-float ring-1 ring-rule">
          <div className="flex items-baseline justify-between gap-4">
            <p className="text-slate">{COPY[slug]}</p>
            <Link to={to} className="shrink-0 font-semibold underline">All {label.toLowerCase()}</Link>
          </div>
          <ul className="mt-4 grid grid-cols-4 gap-3">
            {(products || [0, 1, 2, 3]).map((p, i) => (
              <li key={p?.id ?? i}>
                {p ? (
                  <Link to={`/products/${p.slug}`} className="block rounded-control p-2 hover:bg-dhundh">
                    <span className="block aspect-square overflow-hidden rounded-control bg-dhundh">
                      <ProductImage image={p.image} alt="" sizes="160px" className="h-full w-full object-contain" />
                    </span>
                    <span className="mt-2 block text-[0.9375rem] font-semibold leading-tight">{p.name}</span>
                    <span className="t-meta text-slate">from <span className="tnum font-semibold text-neel">{rupees(p.defaultVariant?.pricePaise)}</span></span>
                  </Link>
                ) : <div className="skeleton aspect-square" />}
              </li>
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}
