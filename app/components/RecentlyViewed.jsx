import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { ProductTile } from './ProductTile.jsx';

// Recently viewed products live in this browser only (no account needed, nothing sent until shown).
const KEY = 'parosa:recent';
const MAX = 12;

export function readRecent() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(v) ? v.filter((s) => typeof s === 'string') : [];
  } catch {
    return [];
  }
}

export function recordView(slug) {
  try {
    localStorage.setItem(KEY, JSON.stringify([slug, ...readRecent().filter((s) => s !== slug)].slice(0, MAX)));
  } catch {
    /* storage full or blocked: skip */
  }
}

export function RecentlyViewed({ exclude, title = 'Recently viewed', className = '' }) {
  const [products, setProducts] = useState([]);
  useEffect(() => {
    const slugs = readRecent().filter((s) => s !== exclude).slice(0, 8);
    if (!slugs.length) return undefined;
    let live = true;
    api(`/products/by-slugs?slugs=${encodeURIComponent(slugs.join(','))}`)
      .then((r) => live && setProducts(r.products))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [exclude]);
  if (!products.length) return null;
  return (
    <section aria-labelledby="recent-title" className={`page ${className}`}>
      <h2 id="recent-title" className="t-h2">{title}</h2>
      <div className="rail mt-6">
        {products.map((p) => <ProductTile key={p.id} product={p} />)}
      </div>
    </section>
  );
}
