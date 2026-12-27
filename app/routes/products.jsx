import { useEffect, useRef, useState } from 'react';
import { ReadMore } from '../components/interactive.jsx';
import { Form, Link, data, useLoaderData, useLocation, useNavigate, useNavigation } from 'react-router';
import { AnimatePresence, motion } from 'framer-motion';
import { Search, X } from 'lucide-react';
import { ProductTile, TileSkeleton } from '../components/ProductTile.jsx';
import { ProductImage } from '../components/ui.jsx';
import { Breadcrumbs } from '../components/Breadcrumbs.jsx';
import { CATEGORY_COPY, sentence } from '../components/shop-copy.js';
import { breadcrumbLd, imageUrl, rootFromMatches } from '../components/schema.js';
import { dur, ease } from '../components/motion.js';
import { seo } from '../lib/seo.js';
import { RecentlyViewed } from '../components/RecentlyViewed.jsx';

// One module, two routes: /products (id "products") and /category/:slug (id "category").
const SORTS = [
  ['featured', 'Our picks'],
  ['popular', 'Most popular'],
  ['rating', 'Top rated'],
  ['newest', 'Newest'],
  ['price-asc', 'Price, low to high'],
  ['price-desc', 'Price, high to low'],
  ['name', 'Name, A to Z'],
];
const SORT_KEYS = new Set(SORTS.map(([k]) => k));
// Price bands in rupees: a product matches if any of its pack sizes falls in the band.
const PRICES = [
  ['', 'Any price', null, null],
  ['u100', 'Under ₹100', null, 100],
  ['100-300', '₹100 to ₹300', 100, 300],
  ['300-600', '₹300 to ₹600', 300, 600],
  ['o600', 'Over ₹600', 600, null],
];
const PRICE = Object.fromEntries(PRICES.map((p) => [p[0], p]));
/** Keeps the current query string but changes or removes one key. */
const withParam = (search, key, value) => {
  const sp = new URLSearchParams(search);
  if (value) sp.set(key, value);
  else sp.delete(key);
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
};

export async function loader({ context, params, request }) {
  const { catalogue } = context.services;
  const url = new URL(request.url);
  const q = (url.searchParams.get('q') || '').trim().slice(0, 60);
  const sortParam = url.searchParams.get('sort');
  const sort = SORT_KEYS.has(sortParam) ? sortParam : 'featured';
  const price = PRICE[url.searchParams.get('price')] ? url.searchParams.get('price') : '';
  const inStock = url.searchParams.get('stock') === '1';
  const [, , lo, hi] = PRICE[price];
  const categories = await catalogue.listCategories();
  let category = null;
  if (params.slug) {
    category = categories.find((c) => c.slug === params.slug);
    if (!category) throw data(null, { status: 404 });
  }
  const products = await catalogue.listProducts({
    category: category?.slug, q: q || undefined, sort,
    minPrice: lo != null ? lo * 100 : undefined, maxPrice: hi != null ? hi * 100 : undefined, inStock,
  });
  return { categories, category, products, q, sort, price, inStock };
}

export function meta({ data: d, matches }) {
  if (!d) return [];
  const { appUrl } = rootFromMatches(matches);
  const { category, q, products } = d;
  const tags = [];
  if (category) {
    const copy = CATEGORY_COPY[category.slug] || {};
    const path = `/category/${category.slug}`;
    tags.push(
      ...seo({
        title: `Buy ${(copy.title || category.name).replace(/\b\w/g, (m) => m.toUpperCase())} Online`,
        description: copy.seo || category.description || `${category.name} from Parosa, delivered across India.`,
        path,
        appUrl,
        image: products[0] ? imageUrl(products[0].image, appUrl) : undefined,
      }),
      breadcrumbLd(
        [
          { name: 'Home', to: '/' },
          { name: 'Shop', to: '/products' },
          { name: sentence(category.name), to: path },
        ],
        appUrl,
      ),
    );
  } else {
    tags.push(
      ...seo({
        title: 'Shop Spices, Chakki Atta and Mustard Oil',
        description:
          'Every Parosa product in one place: turmeric, coriander and red chilli powders, chakki atta, brown atta, Panchrattan atta and kachi ghani mustard oil from 500 ml to 15 litres.',
        path: '/products',
        appUrl,
      }),
    );
  }
  // Search results and filtered views are for people, not for the index.
  if (q || d.price || d.inStock) tags.push({ name: 'robots', content: 'noindex, follow' });
  return tags;
}

/** True once `on` has lasted `delay` ms, and then for at least `min` ms (no skeleton flicker). */
function useDelayedFlag(on, delay = 150, min = 300) {
  const [show, setShow] = useState(false);
  const since = useRef(0);
  useEffect(() => {
    let t;
    if (on) {
      t = setTimeout(() => {
        since.current = Date.now();
        setShow(true);
      }, delay);
    } else if (show) {
      t = setTimeout(() => setShow(false), Math.max(0, min - (Date.now() - since.current)));
    }
    return () => clearTimeout(t);
  }, [on, delay, min, show]);
  return show;
}

export default function Shop() {
  const { categories, category, products, q, sort, price, inStock } = useLoaderData();
  const navigation = useNavigation();
  const location = useLocation();
  const navigate = useNavigate();
  const searchRef = useRef(null);
  const loadingHere = navigation.state === 'loading' && navigation.location?.pathname === location.pathname;
  const showSkeleton = useDelayedFlag(loadingHere);
  const copy = category ? CATEGORY_COPY[category.slug] || {} : null;
  const base = category ? `/category/${category.slug}` : '/products';

  useEffect(() => {
    if (location.hash === '#search') searchRef.current?.focus();
  }, [location.hash]);

  function changeSort(e) {
    navigate(`${base}${withParam(location.search, 'sort', e.target.value === 'featured' ? '' : e.target.value)}`, { preventScrollReset: true, replace: true });
  }
  function changePrice(e) {
    navigate(`${base}${withParam(location.search, 'price', e.target.value)}`, { preventScrollReset: true, replace: true });
  }
  const filtered = Boolean(price || inStock);

  const sortQs = sort !== 'featured' ? `?sort=${sort}` : '';
  const countText = q
    ? `${products.length} ${products.length === 1 ? 'result' : 'results'} for “${q}”`
    : `${products.length} ${products.length === 1 ? 'product' : 'products'}`;

  return (
    <>
      {category ? (
        <header className={`field-${category.color || 'haze'} overflow-hidden`}>
          <div className="page grid md:grid-cols-12 md:items-end">
            <div className="pb-7 pt-5 md:col-span-7 md:pb-16 md:pt-8">
              <Breadcrumbs
                onField
                items={[
                  { name: 'Home', to: '/' },
                  { name: 'Shop', to: '/products' },
                  { name: sentence(category.name), to: base },
                ]}
              />
              <h1 className="t-display mt-5 text-[2.75rem] text-neel md:mt-14 md:text-[clamp(3rem,2rem+5vw,6rem)]">
                {copy.title || sentence(category.name)}
              </h1>
              {copy.hi && <p lang="hi" className="deva-display mt-1 text-2xl md:mt-2 md:text-4xl">{copy.hi}</p>}
              <ReadMore className="mt-4 max-w-[52ch] md:mt-5" lines={2}>
                <p className="text-[1.0625rem] font-medium leading-relaxed">
                  {copy.intro || category.description}
                  {category.slug === 'atta' && (
                    <>
                      {' '}
                      <Link to="/atta" className="link font-semibold">Why the bran and germ matter</Link>.
                    </>
                  )}
                </p>
              </ReadMore>
            </div>
            {products[0] && (
              <div className="relative hidden h-[22rem] md:col-span-5 md:block" aria-hidden>
                <div className="absolute inset-x-0 -bottom-[18%] flex justify-center">
                  <ProductImage image={products[0].image} alt="" priority sizes="420px" className="h-auto w-[105%] max-w-none object-contain" />
                </div>
              </div>
            )}
          </div>
        </header>
      ) : (
        <header className="page pt-8 md:pt-14">
          <h1 className="t-h1 max-w-[20ch]">Spices, chakki atta and kachi ghani mustard oil</h1>
          <p className="mt-3 max-w-[52ch] text-slate">Everything we make, in every pack size we sell. Packed at our own unit in Rajasthan.</p>
        </header>
      )}

      <div className="page mt-8 md:mt-10">
        <div className="flex flex-col gap-4 border-b border-rule pb-5 lg:flex-row lg:items-center lg:justify-between">
          <nav aria-label="Categories" className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
            <ul className="flex gap-2 whitespace-nowrap">
              <li>
                <Chip to={`/products${sortQs}`} active={!category}>All</Chip>
              </li>
              {categories.map((c) => (
                <li key={c.slug}>
                  <Chip to={`/category/${c.slug}${sortQs}`} active={category?.slug === c.slug} swatch={c.color}>
                    {sentence(c.name)}
                  </Chip>
                </li>
              ))}
            </ul>
          </nav>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-row sm:items-center sm:gap-3">
            <Form method="get" action={base} role="search" className="relative col-span-2 w-full sm:w-72" preventScrollReset>
              <label htmlFor="search" className="sr-only">Search products</label>
              <input
                ref={searchRef}
                id="search"
                name="q"
                type="search"
                defaultValue={q}
                key={q}
                placeholder="Search haldi, atta, oil…"
                maxLength={60}
                className="input pr-12"
                enterKeyHint="search"
              />
              {sort !== 'featured' && <input type="hidden" name="sort" value={sort} />}
              <button type="submit" className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-control text-neel hover:bg-dhundh" aria-label="Search">
                <Search size={20} strokeWidth={1.75} />
              </button>
            </Form>
            <div className="flex min-w-0 items-center gap-2">
              <label htmlFor="price" className="sr-only">Price</label>
              <select id="price" value={price} onChange={changePrice} className="input min-w-0 flex-1 sm:w-auto sm:min-w-40 sm:flex-none">
                {PRICES.map(([k, label]) => <option key={k || 'any'} value={k}>{label}</option>)}
              </select>
            </div>
            <div className="flex min-w-0 items-center gap-2">
              <label htmlFor="sort" className="t-meta sr-only text-slate sm:not-sr-only">Sort</label>
              <select id="sort" value={sort} onChange={changeSort} className="input min-w-0 flex-1 sm:w-auto sm:min-w-44 sm:flex-none">
                {SORTS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </select>
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="t-meta text-slate" aria-live="polite">{countText}</p>
          <Link
            to={`${base}${withParam(location.search, 'stock', inStock ? '' : '1')}`}
            preventScrollReset
            replace
            role="switch"
            aria-checked={inStock}
            className={`t-meta inline-flex min-h-11 items-center gap-2 rounded-control px-2 font-semibold hover:bg-dhundh`}
          >
            <span aria-hidden className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${inStock ? 'bg-neel' : 'bg-rule'}`}>
              <span className={`absolute h-4 w-4 rounded-full bg-chuna transition-transform ${inStock ? 'translate-x-[18px]' : 'translate-x-0.5'}`} />
            </span>
            In stock only
          </Link>
          {filtered && (
            <Link to={`${base}${withParam(withParam(location.search, 'price', ''), 'stock', '')}`} className="t-meta inline-flex min-h-11 items-center gap-1 rounded-control px-2 font-semibold hover:bg-dhundh" preventScrollReset replace>
              <X size={16} strokeWidth={1.75} /> Clear filters
            </Link>
          )}
          {q && (
            <Link to={`${base}${sortQs}`} className="t-meta inline-flex min-h-11 items-center gap-1 rounded-control px-2 font-semibold hover:bg-dhundh" preventScrollReset>
              <X size={16} strokeWidth={1.75} /> Clear search
            </Link>
          )}
        </div>

        {showSkeleton ? (
          <ul className="mt-4 grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4 lg:gap-x-6 lg:gap-y-12" aria-busy="true" aria-label="Loading products">
            {Array.from({ length: Math.max(4, Math.min(products.length, 8)) }, (_, i) => <li key={i}><TileSkeleton /></li>)}
          </ul>
        ) : products.length ? (
          <ul className="mt-4 grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4 lg:gap-x-6 lg:gap-y-12">
            <AnimatePresence mode="popLayout" initial={false}>
              {products.map((p, i) => (
                <motion.li
                  key={p.id}
                  layout={products.length <= 24}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ layout: { duration: dur.move, ease: ease.out }, opacity: { duration: dur.state } }}
                >
                  <ProductTile product={p} priority={!category && i < 2} />
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        ) : (
          <div className="mx-auto max-w-md py-16 text-center">
            <h2 className="t-h2">{q ? `Nothing called “${q}” here` : 'Nothing matches these filters'}</h2>
            <p className="mt-3 text-slate">
              {q ? `Try a simpler word, like haldi, mirch, atta or tel${category ? ', or look across the whole shop' : ''}.` : 'Try a wider price range, or include sizes that are out of stock.'}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link to={base} className="inline-flex min-h-12 items-center rounded-control bg-neel px-5 font-semibold text-chuna hover:bg-neel-soft">{q ? 'Clear search' : 'Clear filters'}</Link>
              {category && q && (
                <Link to={`/products?q=${encodeURIComponent(q)}`} className="inline-flex min-h-12 items-center rounded-control px-5 font-semibold hover:bg-dhundh">Search all products</Link>
              )}
            </div>
          </div>
        )}
      </div>

      {category && <OtherShelves categories={categories} current={category.slug} />}
      <RecentlyViewed className="mt-20 md:mt-28" />
    </>
  );
}

function Chip({ to, active, swatch, children }) {
  return (
    <Link
      to={to}
      aria-current={active ? 'page' : undefined}
      className={`inline-flex min-h-11 items-center gap-2 rounded-control px-3.5 font-semibold transition-colors duration-[120ms] ${
        active ? 'bg-neel text-chuna' : 'bg-dhundh text-neel hover:bg-rule'
      }`}
    >
      {swatch && <span aria-hidden className={`field-${swatch} h-3 w-3 ${active ? 'ring-1 ring-chuna' : ''}`} />}
      {children}
    </Link>
  );
}

function OtherShelves({ categories, current }) {
  const others = categories.filter((c) => c.slug !== current);
  if (!others.length) return null;
  return (
    <nav aria-label="Other shelves" className="page mt-20 md:mt-28">
      <h2 className="t-h3">Also on our shelves</h2>
      <ul className="mt-4 grid gap-2 sm:grid-cols-2">
        {others.map((c) => (
          <li key={c.slug}>
            <Link to={`/category/${c.slug}`} className={`field-${c.color || 'haze'} flex min-h-24 items-end justify-between gap-4 p-4 text-neel md:p-5`}>
              <span>
                <span className="t-h2 block">{CATEGORY_COPY[c.slug]?.title || sentence(c.name)}</span>
                {CATEGORY_COPY[c.slug]?.hi && <span lang="hi" className="mt-1 block text-lg font-semibold">{CATEGORY_COPY[c.slug].hi}</span>}
              </span>
              <span className="link font-semibold">Shop</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
