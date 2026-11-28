import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Heart } from 'lucide-react';
import { api } from '../lib/api.js';
import { useToast } from './toast.jsx';

const WishlistCtx = createContext({ ids: new Set(), has: () => false, toggle: async () => {}, ready: false });

// Saved products. Ids load once per login; guests are sent to log in when they tap a heart.
export function WishlistProvider({ user, children }) {
  const [ids, setIds] = useState(() => new Set());
  const [ready, setReady] = useState(false);
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    let live = true;
    if (!user || user.role !== 'customer') {
      setIds(new Set());
      setReady(true);
      return undefined;
    }
    api('/me/wishlist/ids')
      .then((r) => live && setIds(new Set(r.ids)))
      .catch(() => {})
      .finally(() => live && setReady(true));
    return () => {
      live = false;
    };
  }, [user?.id, user?.role]);

  const has = useCallback((productId) => ids.has(productId), [ids]);

  const toggle = useCallback(
    async (product) => {
      if (!user) {
        navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
        return;
      }
      const saved = ids.has(product.id);
      setIds((prev) => {
        const next = new Set(prev);
        if (saved) next.delete(product.id);
        else next.add(product.id);
        return next;
      });
      try {
        if (saved) await api(`/me/wishlist/${product.id}`, { method: 'DELETE' });
        else await api('/me/wishlist', { method: 'POST', body: { productId: product.id } });
        toast(saved ? `Removed ${product.name} from your wishlist` : `Saved ${product.name} to your wishlist`);
      } catch (err) {
        setIds((prev) => {
          const next = new Set(prev);
          if (saved) next.add(product.id);
          else next.delete(product.id);
          return next;
        });
        toast(err.message, { tone: 'error' });
      }
    },
    [user, ids, navigate, location.pathname, location.search, toast],
  );

  return <WishlistCtx.Provider value={{ ids, has, toggle, ready }}>{children}</WishlistCtx.Provider>;
}

export const useWishlist = () => useContext(WishlistCtx);

export function HeartButton({ product, className = '', size = 20 }) {
  const { has, toggle } = useWishlist();
  const on = has(product.id);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle(product);
      }}
      aria-pressed={on}
      aria-label={on ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
      className={`grid h-11 w-11 place-items-center rounded-control transition-colors ${on ? 'text-mirch' : 'text-neel'} hover:bg-dhundh ${className}`}
    >
      <Heart size={size} strokeWidth={1.75} fill={on ? 'currentColor' : 'none'} aria-hidden />
    </button>
  );
}
