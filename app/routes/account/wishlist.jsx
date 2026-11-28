import { useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router';
import { api } from '../../lib/api.js';
import { noindex } from '../../lib/seo.js';
import { ProductTile, TileSkeleton } from '../../components/ProductTile.jsx';
import { useWishlist } from '../../components/wishlist.jsx';

export const meta = () => noindex('Wishlist');

export default function Wishlist() {
  const { onApiError } = useOutletContext();
  const { ids } = useWishlist();
  const [products, setProducts] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/me/wishlist')
      .then((r) => setProducts(r.products))
      .catch((err) => !onApiError(err) && setError(err.message));
  }, [onApiError]);

  // Hearts un-tapped on this page drop out straight away.
  const shown = products?.filter((p) => ids.has(p.id)) ?? null;

  return (
    <div>
      <h1 className="t-h1">Wishlist</h1>
      <p className="mt-2 text-slate">Products you saved. Tap the heart on any product to add or remove it.</p>
      {error && <p className="field-error mt-6" role="alert">{error}</p>}
      {!shown ? (
        <ul className="mt-8 grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-3" aria-busy="true" aria-label="Loading wishlist">
          {[0, 1, 2].map((i) => <li key={i}><TileSkeleton /></li>)}
        </ul>
      ) : shown.length === 0 ? (
        <div className="mt-8 rounded-control bg-dhundh p-6">
          <p className="font-semibold">Nothing saved yet.</p>
          <p className="mt-1 text-slate">Tap the heart on a product to keep it here for later.</p>
          <Link to="/products" className="mt-4 inline-flex min-h-12 items-center rounded-control bg-neel px-5 font-semibold text-chuna hover:bg-neel-soft">Browse the shop</Link>
        </div>
      ) : (
        <ul className="mt-8 grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-3 sm:gap-x-4">
          {shown.map((p) => <li key={p.id}><ProductTile product={p} /></li>)}
        </ul>
      )}
    </div>
  );
}
