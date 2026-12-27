import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Plus } from 'lucide-react';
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
        <div className="mt-auto flex items-end justify-between gap-2 pt-2">
          {v && <Price pricePaise={v.pricePaise} mrpPaise={v.mrpPaise} />}
          <button
            type="button"
            onClick={quickAdd}
            disabled={!v?.inStock}
            aria-label={state === 'added' ? `${product.name} added to cart` : `Add ${product.name} ${v?.label || ''} to cart`}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-control bg-neel text-chuna transition-colors hover:bg-neel-soft disabled:bg-dhundh disabled:text-slate"
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span key={state === 'added' ? 'ok' : 'plus'} initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.6 }} transition={{ duration: 0.12 }}>
                {state === 'added' ? <Check size={20} strokeWidth={2} /> : <Plus size={20} strokeWidth={2} />}
              </motion.span>
            </AnimatePresence>
          </button>
        </div>
      </div>
    </article>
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
