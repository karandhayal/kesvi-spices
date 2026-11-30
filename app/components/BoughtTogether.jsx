import { useState } from 'react';
import { Link } from 'react-router';
import { Plus } from 'lucide-react';
import { rupees } from '../lib/format.js';
import { ProductImage, Button } from './ui.jsx';
import { useCart } from './cart.jsx';

// "Often bought together": this pack plus up to three others, added to the cart in one tap.
export function BoughtTogether({ product, variant, picks, fromOrders }) {
  const { add } = useCart();
  const [busy, setBusy] = useState(false);
  const items = [{ p: product, v: variant }, ...picks.map((p) => ({ p, v: p.defaultVariant }))].filter((x) => x.v?.inStock);
  if (items.length < 2) return null;
  const total = items.reduce((s, x) => s + x.v.pricePaise, 0);

  async function addAll() {
    setBusy(true);
    for (const x of items) await add(x.v.id, 1, { name: x.p.name });
    setBusy(false);
  }

  return (
    <section aria-labelledby="fbt-title" className="page mt-20 md:mt-28">
      <h2 id="fbt-title" className="t-h2">{fromOrders ? 'Often bought together' : 'Complete the kitchen'}</h2>
      <div className="mt-6 flex flex-col gap-6 rounded-control bg-dhundh p-5 md:flex-row md:items-center md:p-6">
        <ul className="flex flex-1 flex-wrap items-center gap-2">
          {items.map((x, i) => (
            <li key={x.p.id} className="flex items-center gap-2">
              {i > 0 && <Plus size={18} className="text-slate" aria-hidden />}
              <Link to={`/products/${x.p.slug}`} className="flex w-36 flex-col rounded-control bg-chuna p-2 hover:ring-1 hover:ring-neel sm:w-40">
                <span className="aspect-square overflow-hidden rounded-control">
                  <ProductImage image={x.p.image} alt={x.p.name} sizes="160px" className="h-full w-full object-contain" />
                </span>
                <span className="mt-2 line-clamp-2 text-[0.9375rem] font-semibold leading-tight">{x.p.name}</span>
                <span className="t-meta text-slate">{x.v.label} · <span className="tnum font-semibold text-neel">{rupees(x.v.pricePaise)}</span></span>
              </Link>
            </li>
          ))}
        </ul>
        <div className="md:w-56">
          <p className="t-meta text-slate">{items.length} items</p>
          <p className="t-price text-2xl">{rupees(total)}</p>
          <Button onClick={addAll} busy={busy} className="mt-3 w-full">Add all to cart</Button>
        </div>
      </div>
    </section>
  );
}
