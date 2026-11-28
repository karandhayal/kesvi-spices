import { useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { AnimatePresence, motion } from 'framer-motion';
import { Search, X } from 'lucide-react';
import { api } from '../lib/api.js';
import { rupees } from '../lib/format.js';
import { ProductImage } from './ui.jsx';

// Header search: suggestions as you type (products and shelves), Enter opens full results.
// A combobox with a listbox of options, arrow keys move, Escape closes.
export function SearchPanel({ open, onClose }) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState({ products: [], categories: [] });
  const [active, setActive] = useState(-1);
  const inputRef = useRef(null);
  const navigate = useNavigate();
  const listId = useId();

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 30);
    else {
      setQ('');
      setRes({ products: [], categories: [] });
      setActive(-1);
    }
  }, [open]);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setRes({ products: [], categories: [] });
      return undefined;
    }
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      api(`/search/suggest?q=${encodeURIComponent(term)}`, { signal: ctrl.signal })
        .then((r) => {
          setRes(r);
          setActive(-1);
        })
        .catch(() => {});
    }, 160);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);

  const options = [
    ...res.categories.map((c) => ({ key: `c-${c.slug}`, to: `/category/${c.slug}`, kind: 'category', c })),
    ...res.products.map((p) => ({ key: `p-${p.slug}`, to: `/products/${p.slug}`, kind: 'product', p })),
  ];

  function go(to) {
    onClose();
    navigate(to);
  }

  function onKeyDown(e) {
    if (e.key === 'Escape') onClose();
    else if (e.key === 'ArrowDown' && options.length) {
      e.preventDefault();
      setActive((a) => (a + 1) % options.length);
    } else if (e.key === 'ArrowUp' && options.length) {
      e.preventDefault();
      setActive((a) => (a <= 0 ? options.length - 1 : a - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (active >= 0 && options[active]) go(options[active].to);
      else if (q.trim()) go(`/products?q=${encodeURIComponent(q.trim())}`);
    }
  }

  const term = q.trim();
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[80]">
          <motion.div className="absolute inset-0 bg-neel/40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Search products"
            className="absolute inset-x-0 top-0 bg-chuna shadow-float"
            initial={{ y: -16, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -16, opacity: 0 }}
            transition={{ duration: 0.18 }}
          >
            <div className="page py-4">
              <div className="relative">
                <Search size={20} strokeWidth={1.75} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate" aria-hidden />
                <input
                  ref={inputRef}
                  type="search"
                  role="combobox"
                  aria-expanded={options.length > 0}
                  aria-controls={listId}
                  aria-autocomplete="list"
                  aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
                  value={q}
                  onChange={(e) => setQ(e.target.value.slice(0, 60))}
                  onKeyDown={onKeyDown}
                  placeholder="Search haldi, atta, mustard oil…"
                  className="input min-h-14 pl-12 pr-14 text-lg [&::-webkit-search-cancel-button]:appearance-none"
                  enterKeyHint="search"
                />
                <button type="button" onClick={onClose} className="absolute right-1 top-1/2 grid h-12 w-12 -translate-y-1/2 place-items-center rounded-control hover:bg-dhundh" aria-label="Close search">
                  <X size={20} strokeWidth={1.75} />
                </button>
              </div>
              <ul id={listId} role="listbox" aria-label="Suggestions" className="mt-2 max-h-[60vh] overflow-y-auto">
                {options.map((o, i) => (
                  <li key={o.key} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
                    <Link
                      to={o.to}
                      onClick={onClose}
                      onMouseEnter={() => setActive(i)}
                      className={`flex min-h-14 items-center gap-3 rounded-control px-2 py-2 ${i === active ? 'bg-dhundh' : ''}`}
                    >
                      {o.kind === 'category' ? (
                        <>
                          <span className="grid h-11 w-11 place-items-center rounded-control bg-dhundh text-slate" aria-hidden><Search size={18} /></span>
                          <span><span className="font-semibold">{o.c.name}</span> <span className="t-meta text-slate">· shelf</span></span>
                        </>
                      ) : (
                        <>
                          <span className="h-11 w-11 shrink-0 overflow-hidden rounded-control bg-dhundh">
                            <ProductImage image={o.p.image} alt="" sizes="44px" className="h-full w-full object-contain p-0.5" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-semibold">{o.p.name}</span>
                            {o.p.subtitle && <span className="t-meta block truncate text-slate">{o.p.subtitle}</span>}
                          </span>
                          <span className="tnum font-semibold">{o.p.inStock ? `from ${rupees(o.p.pricePaise)}` : <span className="text-slate">Out of stock</span>}</span>
                        </>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
              {term.length >= 2 && (
                <Link to={`/products?q=${encodeURIComponent(term)}`} onClick={onClose} className="t-meta mt-2 inline-flex min-h-11 items-center rounded-control px-2 font-semibold underline">
                  See all results for “{term}”
                </Link>
              )}
              {term.length >= 2 && options.length === 0 && <p className="t-meta px-2 text-slate">No matches yet. Try haldi, mirch, atta or tel.</p>}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
