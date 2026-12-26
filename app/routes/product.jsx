import { useEffect, useRef, useState } from 'react';
import { track, rupeesValue } from '../lib/pixel.js';
import { Link, data, useLoaderData, useNavigate, useRouteLoaderData } from 'react-router';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Truck } from 'lucide-react';
import { useCart, QtyStepper } from '../components/cart.jsx';
import { ProductTile } from '../components/ProductTile.jsx';
import { Breadcrumbs } from '../components/Breadcrumbs.jsx';
import { PackStage } from '../components/PackStage.jsx';
import { Button, ProductImage, VegMark } from '../components/ui.jsx';
import { CATEGORY_COPY, sentence, shelfLife } from '../components/shop-copy.js';
import { breadcrumbLd, imageUrl, productLd, rootFromMatches } from '../components/schema.js';
import { dur, ease } from '../components/motion.js';
import { HeartButton } from '../components/wishlist.jsx';
import { RatingSummary } from '../components/Stars.jsx';
import { ReviewsSection } from '../components/Reviews.jsx';
import { FaqList } from '../components/FaqList.jsx';
import { RecentlyViewed, recordView } from '../components/RecentlyViewed.jsx';
import { NotifyMe } from '../components/NotifyMe.jsx';
import { BoughtTogether } from '../components/BoughtTogether.jsx';
import { api } from '../lib/api.js';
import { deliveryRange, rupees } from '../lib/format.js';
import { seo } from '../lib/seo.js';

export async function loader({ context, params }) {
  const { catalogue, reviews, faqs } = context.services;
  const product = await catalogue.getProductBySlug(params.slug);
  if (!product) throw data(null, { status: 404 });
  // Reviews and questions are in the first HTML, so search engines and slow phones get them too.
  const [related, reviewPage, eligibility, productFaqs, together] = await Promise.all([
    catalogue.relatedProducts(product, 4),
    reviews.productReviews(product.id, { pageSize: 6 }),
    reviews.eligibility(context.user, product.id),
    faqs.publicFaqs(product.id),
    catalogue.boughtTogether(product, 3),
  ]);
  return { product, related, reviews: reviewPage, eligibility, faqs: productFaqs, together, user: context.user ? { id: context.user.id } : null };
}

const crumbs = (p) => [
  { name: 'Home', to: '/' },
  ...(p.category ? [{ name: sentence(p.category.name), to: `/category/${p.category.slug}` }] : [{ name: 'Shop', to: '/products' }]),
  { name: p.name, to: `/products/${p.slug}` },
];

export function meta({ data: d, matches }) {
  if (!d) return [];
  const { appUrl } = rootFromMatches(matches);
  const p = d.product;
  const sizes = p.variants.map((v) => v.label).join(', ');
  const from = p.defaultVariant ? ` From ${rupees(Math.min(...p.variants.map((v) => v.pricePaise)))}.` : '';
  return [
    ...seo({
      title: p.seoTitle || `${p.name} ${sizes}`,
      description: p.seoDescription || `${p.shortDescription || p.name}${from} Delivered across India by Parosa.`,
      path: `/products/${p.slug}`,
      appUrl,
      image: imageUrl(p.image, appUrl),
      type: 'product',
    }),
    p.defaultVariant && { property: 'product:price:amount', content: (p.defaultVariant.pricePaise / 100).toFixed(2) },
    p.defaultVariant && { property: 'product:price:currency', content: 'INR' },
    productLd(p, appUrl, d.reviews?.reviews),
    breadcrumbLd(crumbs(p), appUrl),
  ].filter(Boolean);
}

export default function ProductPage() {
  const { product: p, related, reviews, eligibility, faqs, together, user } = useLoaderData();
  // A new product (via a related tile) starts fresh: same component, new key.
  return <Pdp key={p.slug} p={p} related={related} reviews={reviews} eligibility={eligibility} faqs={faqs} together={together} user={user} />;
}

function Pdp({ p, related, reviews, eligibility, faqs, together, user }) {
  const { settings } = useRouteLoaderData('root');
  const { add, setOpen } = useCart();
  const navigate = useNavigate();
  const [variantId, setVariantId] = useState(p.defaultVariant?.id);
  const [qty, setQty] = useState(1);
  const [cta, setCta] = useState('idle'); // idle | busy | added | view
  const [buying, setBuying] = useState(false);
  const [barVisible, setBarVisible] = useState(false);
  const packRef = useRef(null);
  const ctaRef = useRef(null);
  const v = p.variants.find((x) => x.id === variantId) || p.defaultVariant;
  const index = p.variants.indexOf(v);
  const packScale = p.variants.length > 1 ? 0.88 + (0.12 * index) / (p.variants.length - 1) : 1;
  const copy = CATEGORY_COPY[p.category?.slug] || {};

  useEffect(() => recordView(p.slug), [p.slug]);
  useEffect(() => {
    const d = p.defaultVariant;
    if (d) track('ViewContent', { content_ids: [String(d.id)], content_type: 'product', content_name: p.name, currency: 'INR', value: rupeesValue(d.pricePaise) });
  }, [p.slug]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setQty((q) => Math.max(1, Math.min(q, v?.maxQty || 1)));
    setCta((s) => (s === 'busy' ? s : 'idle'));
  }, [variantId, v?.maxQty]);

  useEffect(() => {
    if (cta === 'added') {
      const t = setTimeout(() => setCta('view'), 1600);
      return () => clearTimeout(t);
    }
    if (cta === 'view') {
      const t = setTimeout(() => setCta('idle'), 6000);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [cta]);

  // Sticky buy bar: shows once the main button has scrolled up out of view.
  useEffect(() => {
    const el = ctaRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(([entry]) => setBarVisible(!entry.isIntersecting && entry.boundingClientRect.top < 0), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  async function addToCart(fromBar = false) {
    if (cta === 'view') return setOpen(true);
    if (!v?.inStock || cta === 'busy') return undefined;
    setCta('busy');
    const barImg = document.querySelector('[data-buybar-img]');
    const fromEl = fromBar ? (barImg?.offsetParent ? barImg.querySelector('img') : null) : packRef.current?.querySelector('img');
    const ok = await add(v.id, qty, { name: `${p.name} ${v.label}`, fromEl });
    setCta(ok ? 'added' : 'idle');
    return ok;
  }

  async function buyNow() {
    if (!v?.inStock) return;
    setBuying(true);
    const ok = await add(v.id, qty, { name: `${p.name} ${v.label}` });
    if (ok) navigate('/checkout');
    else setBuying(false);
  }

  const save = v && v.mrpPaise > v.pricePaise ? v.mrpPaise - v.pricePaise : 0;

  return (
    <>
      <div className="page pt-4 md:pt-6">
        <Breadcrumbs items={crumbs(p)} />
      </div>

      <div className="page mt-4 grid gap-8 md:mt-6 md:grid-cols-12 md:gap-8 lg:gap-12">
        <div className="-mx-4 sm:mx-0 md:col-span-6 lg:col-span-7">
          <div className="md:sticky md:top-[calc(var(--header-h)+24px)]">
            <PackStage ref={packRef} product={p} scale={packScale} />
          </div>
        </div>

        <div className="md:col-span-6 lg:col-span-5">
          <div className="flex items-start justify-between gap-3">
            <h1 className="t-h1 text-[2.25rem] md:text-[2.75rem]">{p.name}</h1>
            <HeartButton product={p} className="-mr-2 mt-1 shrink-0" size={24} />
          </div>
          {p.nameHi && <p lang="hi" className="mt-1 text-2xl font-semibold text-slate">{p.nameHi}</p>}
          {p.subtitle && p.subtitle !== p.nameHi && <p className="mt-2 text-slate">{p.subtitle}</p>}
          {p.rating && <RatingSummary rating={p.rating} href="#reviews" className="mt-3" />}

          {v && (
            <div className="mt-6">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="relative inline-flex overflow-hidden">
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.span
                      key={v.pricePaise}
                      className="t-price text-[2.75rem] leading-none md:text-5xl"
                      initial={{ y: '60%', opacity: 0 }}
                      animate={{ y: 0, opacity: 1 }}
                      exit={{ y: '-60%', opacity: 0 }}
                      transition={{ duration: dur.state, ease: ease.out }}
                    >
                      {rupees(v.pricePaise)}
                    </motion.span>
                  </AnimatePresence>
                </span>
                {save > 0 && (
                  <>
                    <span className="tnum text-slate">
                      MRP <s>{rupees(v.mrpPaise)}</s>
                    </span>
                    <span className="font-semibold text-mirch">Save {rupees(save)} ({v.discountPercent}%)</span>
                  </>
                )}
              </div>
              <p className="t-meta mt-1 text-slate">Inclusive of all taxes · {v.label}</p>
            </div>
          )}

          {p.variants.length > 0 && (
            <fieldset className="mt-7">
              <legend className="label">Pack size</legend>
              <div className="flex flex-wrap gap-2">
                {p.variants.map((x) => {
                  const on = x.id === variantId;
                  return (
                    <label
                      key={x.id}
                      className={`relative inline-flex min-h-12 min-w-[4.5rem] cursor-pointer flex-col items-center justify-center rounded-control px-4 py-1.5 text-center has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus ${
                        on ? 'text-chuna' : 'text-neel ring-1 ring-inset ring-rule hover:ring-neel'
                      }`}
                    >
                      <input type="radio" name="variant" value={x.id} checked={on} onChange={() => setVariantId(x.id)} className="sr-only" aria-describedby={!x.inStock ? `oos-${x.id}` : undefined} />
                      {on && <motion.span layoutId={`size-chip-${p.slug}`} className="absolute inset-0 rounded-control bg-neel" transition={{ duration: dur.state, ease: ease.out }} aria-hidden />}
                      <span className={`relative font-semibold ${!x.inStock && !on ? 'text-slate line-through' : ''}`}>{x.label}</span>
                      {!x.inStock && <span id={`oos-${x.id}`} className="relative text-[0.8125rem] leading-tight">Sold out</span>}
                    </label>
                  );
                })}
              </div>
              {v && !v.inStock && <p className="mt-3 text-mirch" role="status">This size is sold out for now. {p.variants.some((x) => x.inStock) ? 'Another size is in stock.' : ''}</p>}
              {v?.lowStock && <p className="mt-3 t-meta text-slate" role="status">Only a few left in this size.</p>}
            </fieldset>
          )}

          <div ref={ctaRef} className="mt-6 flex flex-wrap items-center gap-3">
            <QtyStepper value={qty} min={1} max={Math.max(1, v?.maxQty || 1)} onChange={setQty} label={`${p.name} ${v?.label || ''}`} />
            <AddButton state={cta} disabled={!v?.inStock} onClick={() => addToCart(false)} className="flex-1" />
            <Button variant="haldi" size="lg" onClick={buyNow} busy={buying} disabled={!v?.inStock} className="w-full sm:w-auto sm:flex-1">
              Buy now
            </Button>
          </div>
          {v && !v.inStock && <NotifyMe key={v.id} variant={v} productName={p.name} user={user} />}

          <DeliveryFacts settings={settings} />
          <DeliveryCheck />
        </div>
      </div>

      <section aria-labelledby="about-title" className="page mt-16 grid gap-10 md:mt-24 md:grid-cols-12 md:gap-8">
        <div className="md:col-span-5">
          <h2 id="about-title" className="t-h2">About this {p.category?.slug === 'mustard-oil' ? 'oil' : p.category?.slug === 'atta' ? 'atta' : p.category?.slug === 'combos' ? 'box' : 'spice'}</h2>
          {p.description && <p className="mt-4 max-w-[52ch] text-[1.0625rem]">{p.description}</p>}
          {p.highlights?.length > 0 && (
            <ul className="mt-6 space-y-3">
              {p.highlights.map((h) => (
                <li key={h} className="flex gap-3">
                  <Check size={20} strokeWidth={2} className="mt-0.5 shrink-0 text-dhania" aria-hidden />
                  <span className="font-medium">{h}</span>
                </li>
              ))}
            </ul>
          )}
          {p.category?.slug === 'atta' && (
            <p className="mt-8 max-w-[44ch] text-slate">
              Why a chakki keeps the bran and germ in, and a roller mill does not: <Link to="/atta" className="link font-semibold text-neel">inside a grain of wheat</Link>.
            </p>
          )}
        </div>
        <div className="md:col-span-7">
          <h2 className="t-h2">Back of the pack</h2>
          <BackOfPack p={p} v={v} settings={settings} />
        </div>
      </section>

      {faqs.length > 0 && (
        <section aria-labelledby="faq-title" className="page mt-20 grid gap-6 md:mt-28 md:grid-cols-12 md:gap-8">
          <h2 id="faq-title" className="t-h2 md:col-span-4">Questions about {p.name.toLowerCase()}</h2>
          <FaqList faqs={faqs} className="md:col-span-8" />
        </section>
      )}

      {v?.inStock && together?.products?.length > 0 && <BoughtTogether product={p} variant={v} picks={together.products} fromOrders={together.fromOrders} />}

      <ReviewsSection product={p} initial={reviews} eligibility={eligibility} />

      {related.length > 0 && (
        <section aria-labelledby="related-title" className="page mt-20 md:mt-28">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 id="related-title" className="t-h2">More {copy.noun || 'from Parosa'}</h2>
            {p.category && <Link to={`/category/${p.category.slug}`} className="link font-semibold">See all {copy.noun || 'products'}</Link>}
          </div>
          <div className="rail mt-6">
            {related.map((r) => <ProductTile key={r.id} product={r} />)}
          </div>
        </section>
      )}

      <RecentlyViewed exclude={p.slug} className="mt-20 md:mt-28" />

      <BuyBar visible={barVisible} p={p} v={v} state={cta} onAdd={() => addToCart(true)} />
    </>
  );
}

function AddButton({ state, disabled, onClick, className = '', size = 'lg' }) {
  const label = {
    idle: 'Add to cart',
    busy: 'Adding…',
    added: (
      <>
        <Check size={20} strokeWidth={2.25} aria-hidden /> Added
      </>
    ),
    view: 'View cart',
  }[state];
  return (
    <Button size={size} onClick={onClick} disabled={disabled || state === 'busy'} className={`min-w-[10.5rem] overflow-hidden ${className}`} aria-live="polite">
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={state}
          className="inline-flex items-center gap-2"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: dur.state, ease: ease.out }}
        >
          {disabled && state === 'idle' ? 'Sold out' : label}
        </motion.span>
      </AnimatePresence>
    </Button>
  );
}

function DeliveryFacts({ settings }) {
  const ship = settings?.shipping || {};
  const cod = settings?.cod || {};
  const lines = [
    ship.freeShippingThresholdPaise > 0 &&
      `Free delivery on orders over ${rupees(ship.freeShippingThresholdPaise)}${ship.flatFeePaise ? `; ${rupees(ship.flatFeePaise)} below that` : ''}.`,
    cod.enabled && `Cash on delivery on orders from ${rupees(cod.minOrderPaise)}${cod.maxOrderPaise ? ` to ${rupees(cod.maxOrderPaise)}` : ''}.`,
  ].filter(Boolean);
  if (!lines.length) return null;
  return (
    <ul className="mt-6 space-y-1 border-t border-rule pt-5 t-meta text-slate">
      {lines.map((l) => <li key={l}>{l}</li>)}
    </ul>
  );
}

function DeliveryCheck() {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    try {
      const saved = localStorage.getItem('parosa:pincode');
      if (saved) setPin(saved);
    } catch {
      /* ignore */
    }
  }, []);

  async function check(e) {
    e.preventDefault();
    setError('');
    if (!/^[1-9]\d{5}$/.test(pin)) {
      setResult(null);
      setError('Enter a 6-digit pincode.');
      return;
    }
    setBusy(true);
    try {
      const r = await api(`/serviceability?pincode=${pin}`);
      setResult(r);
      try {
        localStorage.setItem('parosa:pincode', pin);
      } catch {
        /* ignore */
      }
    } catch (err) {
      setResult(null);
      setError(err.fields?.pincode || err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={check} className="mt-5" noValidate>
      <label htmlFor="pdp-pin" className="label flex items-center gap-2">
        <Truck size={18} strokeWidth={1.75} aria-hidden /> Check delivery to your pincode
      </label>
      <div className="flex gap-2">
        <input
          id="pdp-pin"
          className="input max-w-[12rem] tnum"
          inputMode="numeric"
          autoComplete="postal-code"
          maxLength={6}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby="pdp-pin-result"
          placeholder="e.g. 302001"
        />
        <Button type="submit" variant="secondary" busy={busy}>Check</Button>
      </div>
      <div id="pdp-pin-result" aria-live="polite" className="mt-3 min-h-6">
        {error && <p className="field-error mt-0">{error}</p>}
        {result && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: dur.state }}>
            {result.serviceable ? (
              <>
                <p className="font-semibold">
                  Delivery to {result.city ? `${result.city} (${result.pincode})` : result.pincode}: <span className="tnum">{deliveryRange(result.expectedDelivery)}</span>
                </p>
                <p className="t-meta mt-0.5 text-slate">{result.codAvailable ? 'Cash on delivery is available here.' : 'Cash on delivery is not available here; pay online with UPI or card.'}</p>
              </>
            ) : (
              <p>
                We do not deliver to {result.pincode} yet. <Link to="/stores" className="link font-semibold">Look for a shop near you</Link>.
              </p>
            )}
          </motion.div>
        )}
      </div>
    </form>
  );
}

function BackOfPack({ p, v, settings }) {
  const s = settings?.store || {};
  // State has a default in settings; an address is only shown once the street line is filled in.
  const address = s.addressLine ? [s.addressLine, s.city, s.state, s.pincode].filter(Boolean).join(', ') : '';
  const rows = [
    p.ingredients && ['Ingredients', p.ingredients],
    v && ['Net quantity', p.variants.length > 1 ? `${v.label} (also ${p.variants.filter((x) => x.id !== v.id).map((x) => x.label).join(', ')})` : v.label],
    p.shelfLifeDays && ['Best before', shelfLife(p.shelfLifeDays)],
    p.storageInstructions && ['Storage', p.storageInstructions],
    ['Country of origin', p.countryOfOrigin || 'India'],
    s.legalName && ['Made and packed by', address ? `${s.legalName}, ${address}` : s.legalName],
    s.fssaiLicense && ['FSSAI licence no.', <span key="f" className="tnum">{s.fssaiLicense}</span>],
    [
      'Food type',
      <span key="veg" className="inline-flex items-center gap-2">
        <VegMark /> Vegetarian
      </span>,
    ],
    (s.supportPhone || s.supportEmail) && ['Customer care', [s.supportPhone, s.supportEmail].filter(Boolean).join(' · ')],
  ].filter(Boolean);
  return (
    <table className="pack-table mt-4">
      <caption className="sr-only">Pack details for {p.name}</caption>
      <tbody>
        {rows.map(([k, val]) => (
          <tr key={k}>
            <th scope="row">{k}</th>
            <td>{val}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function BuyBar({ visible, p, v, state, onAdd }) {
  return (
    <AnimatePresence>
      {visible && v && (
        <motion.div
          className="fixed inset-x-0 bottom-0 z-40 bg-chuna shadow-float"
          initial={{ y: '100%' }}
          animate={{ y: 0, transition: { duration: dur.state, ease: ease.out } }}
          exit={{ y: '100%', transition: { duration: 0.16, ease: ease.in } }}
        >
          <div className="page flex items-center gap-3 py-3 pb-[max(12px,env(safe-area-inset-bottom))]">
            <div data-buybar-img className={`field-${p.color || 'haze'} hidden h-12 w-12 shrink-0 sm:block`}>
              <ProductImage image={p.image} alt="" sizes="48px" className="h-full w-full object-contain p-1" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{p.name}</p>
              <p className="t-meta text-slate">
                {v.label} · <span className="t-price text-neel">{rupees(v.pricePaise)}</span>
              </p>
            </div>
            <AddButton state={state} disabled={!v.inStock} onClick={onAdd} size="md" className="min-w-[9rem]" />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
