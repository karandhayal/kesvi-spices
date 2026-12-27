import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, Check, ShoppingBag } from 'lucide-react';
import { useCart } from './cart.jsx';
import { Price, ProductImage } from './ui.jsx';
import { HeartButton } from './wishlist.jsx';
import { RatingSummary } from './Stars.jsx';
import { rupees } from '../lib/format.js';

// The product sits on a flat field of its pack colour, with a soft contact shadow.
export function ProductTile({ product, priority = false, sizes }) {
  const { add } = useCart();
  const imgRef = useRef(null);
  const [state, setState] = useState('idle');
  const v = product.defaultVariant;
  const color = product.color || product.category?.color || 'haze';

  async function quickAdd(e) {
    e.preventDefault();
    if (!v?.inStock || state === 'busy') return;
    setState('busy');
    const ok = await add(v.id, 1, { name: `${product.name} ${v.label}`, fromEl: imgRef.current?.querySelector('img') });
    setState(ok ? 'added' : 'idle');
    if (ok) setTimeout(() => setState('idle'), 1600);
  }

  return (
    <article className="tile group relative flex h-full flex-col">
      <Link to={`/products/${product.slug}`} className="block" prefetch="intent" viewTransition>
        <div ref={imgRef} className={`field-${color} relative aspect-square overflow-hidden`} style={{ viewTransitionName: `pack-${product.slug}` }}>
          <div className="tile-shadow absolute bottom-[9%] left-1/2 h-[6%] w-[52%] -translate-x-1/2 rounded-[50%] bg-neel/25 blur-md" aria-hidden />
          <div className="tile-pack absolute inset-0 flex items-end justify-center pb-[8%]">
            <ProductImage image={product.image} priority={priority} sizes={sizes || '(min-width: 1024px) 280px, (min-width: 640px) 33vw, 50vw'} className="h-[78%] w-auto object-contain" />
          </div>
          {product.inStock && v?.comboSavingPaise > 0 && (
            <span className="absolute left-2 top-2 rounded-control bg-dhania px-1.5 py-0.5 text-[0.8125rem] font-semibold text-chuna sm:left-3 sm:top-3 sm:px-2 sm:py-1 sm:text-sm">Save {rupees(v.comboSavingPaise)}</span>
          )}
          {product.isBestseller && product.inStock && !(v?.discountPercent >= 10) && !(v?.comboSavingPaise > 0) && (
            <span className="absolute left-2 top-2 rounded-control bg-neel px-1.5 py-0.5 text-[0.8125rem] font-semibold text-chuna sm:left-3 sm:top-3 sm:px-2 sm:py-1 sm:text-sm">Bestseller</span>
          )}
          {!product.inStock && <span className="absolute left-2 top-2 rounded-control bg-chuna px-1.5 py-0.5 text-[0.8125rem] font-medium sm:left-3 sm:top-3 sm:px-2 sm:py-1 sm:text-sm">Out of stock</span>}
          {product.inStock && v?.discountPercent >= 10 && !(v?.comboSavingPaise > 0) && (
            <span className="absolute left-2 top-2 rounded-control bg-chuna px-1.5 py-0.5 text-[0.8125rem] font-medium text-mirch sm:left-3 sm:top-3 sm:px-2 sm:py-1 sm:text-sm">{v.discountPercent}% off</span>
          )}
        </div>
      </Link>
      <HeartButton product={product} className="absolute right-1 top-1 bg-chuna/80 sm:right-2 sm:top-2" size={18} />
      <div className="mt-3 flex flex-1 flex-col">
        <h3 className="t-h3">
          <Link to={`/products/${product.slug}`} className="hover:underline" viewTransition>{product.name}</Link>
        </h3>
        {product.nameHi && <p lang="hi" className="text-[0.95rem] text-slate">{product.nameHi}</p>}
        <p className="t-meta mt-0.5 text-slate">
          {product.isCombo && v?.separatePaise ? `${rupees(v.separatePaise)} if bought separately` : v?.label}
          {product.variants?.length > 1 ? ` · ${product.variants.length} sizes` : ''}
          {v?.perKgPaise && !product.isCombo ? ` · ${rupees(v.perKgPaise)}/kg` : ''}
        </p>
        {product.rating && <RatingSummary rating={product.rating} className="t-meta mt-1" />}
        <div className="mt-auto pt-2">
          {v && <Price pricePaise={v.pricePaise} mrpPaise={v.mrpPaise} />}
          <TileCta product={product} inStock={Boolean(v?.inStock)} state={state} onAdd={quickAdd} />
        </div>
      </div>
    </article>
  );
}

/** The tile's one big action: add to cart, or a way to hear when it is back. */
export function TileCta({ product, inStock, state, onAdd, label }) {
  const v = product.defaultVariant || product.variant;
  if (!inStock) {
    return (
      <Link
        to={`/products/${product.slug}`}
        className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-control border-2 border-neel px-3 text-[0.9375rem] font-semibold text-neel transition-colors hover:bg-neel hover:text-chuna"
      >
        <Bell size={18} strokeWidth={2} aria-hidden /> Notify me
      </Link>
    );
  }
  const added = state === 'added';
  return (
    <button
      type="button"
      onClick={onAdd}
      disabled={state === 'busy'}
      aria-label={added ? `${product.name} added to cart` : `Add ${product.name} ${label || v?.label || ''} to cart`}
      className={`cta-add mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-control px-3 text-[0.9375rem] font-bold shadow-[0_3px_0_0_rgba(29,43,79,0.35)] transition-[transform,background-color,box-shadow] duration-150 hover:-translate-y-px active:translate-y-[2px] active:shadow-none ${added ? 'bg-dhania text-chuna' : 'bg-haldi text-neel hover:bg-[#ffc61a]'}`}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span key={added ? 'ok' : 'add'} className="inline-flex items-center gap-2" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.14 }}>
          {added ? <><Check size={18} strokeWidth={2.5} aria-hidden /> Added</> : <><ShoppingBag size={18} strokeWidth={2.25} aria-hidden /> {state === 'busy' ? 'Adding…' : 'Add to cart'}</>}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}

export function TileSkeleton() {
  return (
    <div aria-hidden>
      <div className="skeleton aspect-square" />
      <div className="skeleton mt-3 h-5 w-3/4" />
      <div className="skeleton mt-2 h-4 w-1/3" />
      <div className="skeleton mt-4 h-6 w-1/2" />
    </div>
  );
}
