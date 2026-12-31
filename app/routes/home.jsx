import { useEffect, useState } from 'react';
import { Link, useLoaderData, useRouteLoaderData } from 'react-router';
import { ArrowRight, Banknote, Clock, MessageCircle, Phone, Factory, FlaskConical, Gift, PackageCheck, RotateCcw, Scale, ShieldCheck, Tag, Truck, Wheat, Droplet, Flame } from 'lucide-react';
import { useCart } from '../components/cart.jsx';
import { Chips, FactGrid, Steps } from '../components/interactive.jsx';
import { ProductTile, TileCta } from '../components/ProductTile.jsx';
import { Button, ProductImage } from '../components/ui.jsx';
import { CATEGORY_COPY, sentence } from '../components/shop-copy.js';
import { organizationLd, rootFromMatches, websiteLd } from '../components/schema.js';
import { seo } from '../lib/seo.js';
import { rupees } from '../lib/format.js';

// The three packs that stand in the hero, one per colour field.
const HERO = [
  { category: 'atta', slug: 'chakki-fresh-atta' },
  { category: 'spices', slug: 'turmeric-powder' },
  { category: 'mustard-oil', slug: 'kachi-ghani-mustard-oil' },
];
const HERO_HI = { atta: 'आटा', spices: 'हल्दी', 'mustard-oil': 'सरसों तेल' };

export async function loader({ context }) {
  const { catalogue } = context.services;
  const categories = await catalogue.listCategories();
  const shelves = await Promise.all(
    categories.map(async (c) => ({ category: c, products: await catalogue.listProducts({ category: c.slug }) })),
  );
  const hero = HERO.map((h) => {
    const shelf = shelves.find((s) => s.category.slug === h.category);
    const product = shelf?.products.find((p) => p.slug === h.slug) || shelf?.products[0];
    return product ? { ...h, product, color: product.color } : null;
  }).filter(Boolean);
  // Spotlight: the packs that give the most kilos per rupee, and the cheapest combos.
  const seen = new Set();
  const all = shelves.flatMap((s) => s.products).filter((p) => !seen.has(p.id) && seen.add(p.id));
  const bestValue = all
    .filter((p) => !p.isCombo)
    .map((p) => {
      const v = p.variants.filter((x) => x.inStock && x.perKgPaise && x.valuePick !== false).sort((a, b) => a.perKgPaise - b.perKgPaise)[0];
      return v ? { slug: p.slug, name: p.name, image: p.image, color: p.color, variant: v } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.variant.perKgPaise - b.variant.perKgPaise)
    .slice(0, 4);
  const combos = all.filter((p) => p.isCombo && p.inStock && p.defaultVariant).sort((a, b) => a.defaultVariant.pricePaise - b.defaultVariant.pricePaise);
  const comboStats = combos.length
    ? { from: combos[0].defaultVariant.pricePaise, bestSaving: Math.max(...combos.map((p) => p.defaultVariant.comboSavingPaise || p.defaultVariant.mrpPaise - p.defaultVariant.pricePaise)) }
    : null;
  return {
    // Combos get their own spotlight, so they are not repeated as a shelf.
    shelves: shelves.filter((s) => s.products.length && !(combos.length && s.category.slug === 'combos')),
    hero,
    spotlight: { bestValue, combos: combos.slice(0, 4), comboStats },
  };
}

export function meta({ matches }) {
  const { appUrl, settings } = rootFromMatches(matches);
  return [
    ...seo({
      title: 'Parosa: Spices, Chakki Atta and Kachi Ghani Mustard Oil from Rajasthan',
      description:
        'Turmeric, coriander and red chilli powders, stone-ground chakki atta and kachi ghani mustard oil, made at our own unit in Rajasthan. Order online with delivery across India.',
      path: '/',
      appUrl,
    }),
    organizationLd(settings, appUrl),
    websiteLd(appUrl),
  ];
}

export default function Home() {
  const { shelves, hero, spotlight } = useLoaderData();
  const { settings } = useRouteLoaderData('root');
  return (
    <>
      <Hero packs={hero} settings={settings} />
      <Offers settings={settings} stats={spotlight.comboStats} />
      <Budget />
      <Spotlight spotlight={spotlight} settings={settings} />
      {shelves.map((s, i) => (
        <Shelf key={s.category.slug} category={s.category} products={s.products} first={i === 0 && !spotlight.bestValue.length && !spotlight.combos.length} />
      ))}
      <Proof settings={settings} />
      <MillTeaser />
      <HelpBand settings={settings} />
    </>
  );
}

function Hero({ packs, settings }) {
  const ship = settings?.shipping || {};
  const cod = settings?.cod || {};
  const trust = [
    { icon: Factory, label: 'Made at our own unit' },
    settings?.pricing?.deliveryIncluded
      ? { icon: Truck, label: 'Free delivery on every order' }
      : ship.freeShippingThresholdPaise > 0 && { icon: Truck, label: `Free delivery over ${rupees(ship.freeShippingThresholdPaise)}` },
    cod.enabled && { icon: Banknote, label: 'Cash on delivery' },
  ];
  useEffect(() => {
    // The arrival plays once per session. Mark it after it has finished so it is never cut short.
    try {
      sessionStorage.setItem('parosa:shelf', '1');
    } catch {
      /* private mode: it simply plays again */
    }
    const t = setTimeout(() => {
      document.documentElement.dataset.shelf = 'seen';
    }, 1000);
    return () => clearTimeout(t);
  }, []);

  return (
    <section aria-labelledby="hero-title" className="page grid gap-8 pb-8 pt-8 md:grid-cols-12 md:gap-6 md:pb-12 md:pt-12">
      <div className="flex flex-col justify-center md:col-span-5 md:pr-4">
        <p lang="hi" className="deva-display text-[2.75rem] leading-[1.15] sm:text-[4.5rem] lg:text-[6rem]">
          परोसा का
          <br />
          भरोसा
        </p>
        <h1 id="hero-title" className="mt-3 max-w-[24ch] text-[1.1875rem] font-medium leading-snug md:mt-5 md:text-2xl" style={{ fontVariationSettings: "'wdth' 92" }}>
          Atta, masale and kachi ghani mustard oil, made at our own unit in Rajasthan.
        </h1>
        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3 md:mt-8">
          <Button to="/products" size="lg">Shop staples</Button>
          <Link to="/stores" className="link font-semibold">Find a shop near you</Link>
        </div>
        <Chips className="mt-6" items={trust} />
      </div>

      <ul className="-mx-4 flex snap-x snap-mandatory gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 md:col-span-7 [&::-webkit-scrollbar]:hidden" aria-label="Our three staples">
        {packs.map((h, i) => (
          <li key={h.category} className="w-[64vw] shrink-0 snap-start sm:w-auto">
            <Link
              to={`/category/${h.category}`}
              className={`shelf-field field-${h.color} group relative flex h-[20rem] flex-col overflow-hidden sm:h-[24rem] lg:h-[31rem]`}
              style={{ '--i': i }}
            >
              <JharokhaTop />
              {/* Centred under the arch, so the curve never cuts the words. */}
              <span className={`relative z-10 flex flex-col items-center px-4 pt-8 text-center md:pt-10 ${h.color === 'dhania' ? 'text-chuna' : 'text-neel'}`}>
                <span lang="hi" className="deva-display block text-[1.75rem] leading-tight md:text-[2.1rem]">{HERO_HI[h.category]}</span>
                <span className="mt-0.5 inline-flex items-center gap-1 text-base font-semibold group-hover:underline">
                  {h.category === 'atta' ? 'Atta' : h.category === 'spices' ? 'Spices' : 'Mustard oil'}
                  <ArrowRight size={16} strokeWidth={2.25} aria-hidden className="transition-transform group-hover:translate-x-0.5" />
                </span>
              </span>
              <span className="tile-shadow absolute bottom-[7%] left-1/2 h-[4%] w-[58%] -translate-x-1/2 rounded-[50%] bg-neel/25 blur-md" aria-hidden />
              <span className="shelf-pack absolute inset-x-0 bottom-[2%] flex justify-center" style={{ '--i': i }}>
                <ProductImage
                  image={h.product.image}
                  alt={`${h.product.name} pack`}
                  priority
                  sizes="(min-width: 1024px) 270px, (min-width: 640px) 30vw, 34vw"
                  className="h-auto w-[86%] max-w-none object-contain sm:w-[104%] lg:w-[128%]"
                />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

// Price buckets match the shop page's price filter (/products?price=…).
const BUDGETS = [
  { price: 'u100', hi: '₹100 से कम', en: 'Under ₹100' },
  { price: '100-300', hi: '₹100 से ₹300', en: '₹100 to ₹300' },
  { price: '300-600', hi: '₹300 से ₹600', en: '₹300 to ₹600' },
  { price: 'o600', hi: '₹600 से ऊपर', en: 'Over ₹600' },
];

/**
 * The cusped top of a jharokha (Rajasthani window), drawn as page-white corners over the colour
 * field. It scales with the tile's width, so the arch keeps its shape on every screen.
 */
function JharokhaTop() {
  return (
    <svg viewBox="0 0 200 64" className="pointer-events-none absolute -left-px top-[-1px] z-[5] h-auto w-[calc(100%+2px)]" aria-hidden preserveAspectRatio="xMidYMin meet">
      <path
        fillRule="evenodd"
        fill="var(--color-chuna)"
        d="M0 0H200V64H0Z M0 64V50C0 36 10 28 24 26C30 14 44 9 58 12C66 4 80 0 92 2C96 1 98 0 100 0C102 0 104 1 108 2C120 0 134 4 142 12C156 9 170 14 176 26C190 28 200 36 200 50V64Z"
      />
    </svg>
  );
}

/** Shop by budget: four big buttons, the way people actually decide in a kirana shop. */
function Budget() {
  return (
    <section aria-labelledby="budget-h" className="page mt-10 md:mt-14">
      <h2 id="budget-h" className="t-h2">
        <span lang="hi" className="deva-display">अपने बजट में</span>
        <span className="mt-1 block text-lg font-medium text-slate">Shop by budget</span>
      </h2>
      <ul className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4" role="list">
        {BUDGETS.map((b, i) => (
          <li key={b.price}>
            <Link
              to={`/products?price=${b.price}`}
              className={`field-${['haldi', 'aasmani', 'dhania', 'sarson'][i]} ${i === 2 ? 'text-chuna' : 'text-neel'} flex min-h-[5.5rem] flex-col justify-center rounded-control px-4 py-3 ring-neel/0 transition-shadow hover:ring-2 hover:ring-neel focus-visible:ring-2`}
            >
              <span lang="hi" className="deva text-[1.375rem] font-bold leading-tight">{b.hi}</span>
              <span className="text-base font-semibold">{b.en}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Call or WhatsApp: many first-time buyers would rather order by talking to someone. */
function HelpBand({ settings }) {
  const s = settings?.store || {};
  const wa = s.whatsappNumber && `https://wa.me/${s.whatsappNumber.replace(/\D/g, '')}?text=${encodeURIComponent('नमस्ते, मुझे परोसा से ऑर्डर करना है।')}`;
  const tel = s.supportPhone && `tel:${s.supportPhone.replace(/[^\d+]/g, '')}`;
  return (
    // Pulled down onto the footer so the red band meets the footer's leheriya with no white gap.
    <section aria-labelledby="help-h" className="-mb-20 mt-20 md:-mb-24 md:mt-28">
      <div className="block-print" aria-hidden />
      <div className="bandhani bg-mirch text-chuna">
        <div className="page grid gap-6 py-10 md:grid-cols-12 md:items-center md:py-14">
          <div className="md:col-span-7">
            <h2 id="help-h" className="t-h2">
              <span lang="hi" className="deva-display block">ऑर्डर करने में मदद चाहिए?</span>
              <span className="mt-2 block text-xl font-medium md:text-2xl">Call or WhatsApp us. We'll place the order for you.</span>
            </h2>
            <p className="mt-3 max-w-[48ch] text-chuna/90">Ask about any product, pack size or delivery to your town. Pay when it arrives.</p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row md:col-span-5 md:justify-end">
            {wa && (
              <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-14 items-center justify-center gap-2 rounded-control bg-dhania px-6 text-lg font-bold text-chuna shadow-[0_3px_0_0_rgba(0,0,0,0.25)] hover:brightness-110">
                <MessageCircle size={22} strokeWidth={2} aria-hidden /> WhatsApp
              </a>
            )}
            {tel && (
              <a href={tel} className="inline-flex min-h-14 items-center justify-center gap-2 rounded-control bg-haldi px-6 text-lg font-bold text-neel shadow-[0_3px_0_0_rgba(0,0,0,0.25)] hover:brightness-105">
                <Phone size={22} strokeWidth={2} aria-hidden /> <span className="tnum">{s.supportPhone}</span>
              </a>
            )}
            {!wa && !tel && (
              <Link to="/contact" className="inline-flex min-h-14 items-center justify-center rounded-control bg-chuna px-6 text-lg font-bold text-neel">Contact us</Link>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function Offers({ settings, stats }) {
  const ship = settings?.shipping || {};
  const coupon = settings?.offers?.coupon;
  const rewards = settings?.rewards;
  const items = [
    stats?.bestSaving > 0 && { icon: Tag, title: `Save up to ${rupees(stats.bestSaving)}`, text: 'With a combo, against buying the same packs one by one.', href: '#spotlight-combos' },
    settings?.pricing?.deliveryIncluded
      ? { icon: Truck, title: 'Free delivery', text: 'On every order, no minimum.' }
      : ship.freeShippingThresholdPaise > 0 && { icon: Truck, title: `Free delivery over ${rupees(ship.freeShippingThresholdPaise)}`, text: ship.flatFeePaise ? `${rupees(ship.flatFeePaise)} below that.` : null },
    coupon && { icon: Gift, title: `Code ${coupon.code}`, text: coupon.description || (coupon.type === 'percent' ? `${coupon.value}% off` : coupon.type === 'flat' ? `${rupees(coupon.value)} off` : 'Free delivery'), code: coupon.code },
    rewards?.enabled && { icon: Gift, title: `Earn ${rewards.pointsPer100Rupees} point${rewards.pointsPer100Rupees === 1 ? '' : 's'} per ₹100`, text: 'Spend them on your next order.' },
    settings?.cod?.enabled && { icon: Banknote, title: 'Cash on delivery', text: settings.cod.maxOrderPaise ? `Up to ${rupees(settings.cod.maxOrderPaise)}.` : 'Pay when it arrives.' },
  ].filter(Boolean);
  if (items.length < 2) return null;
  return (
    <section aria-labelledby="offers-h" className="page mt-4 md:mt-10">
      <h2 id="offers-h" className="sr-only">Offers</h2>
      <ul className="rail-steps" role="list">
        {items.map((it) => {
          const Icon = it.icon;
          const body = (
            <>
              <Icon size={22} strokeWidth={1.75} aria-hidden className="shrink-0 text-neel" />
              <span className="min-w-0">
                <span className="block font-semibold">{it.title}</span>
                {it.text && <span className="t-meta block text-slate">{it.text}</span>}
              </span>
            </>
          );
          return (
            <li key={it.title} className="h-full">
              {it.href ? (
                <a href={it.href} className="flex h-full items-start gap-3 rounded-control border border-rule bg-chuna p-4 hover:border-neel">{body}</a>
              ) : (
                <div className="flex h-full items-start gap-3 rounded-control border border-rule bg-chuna p-4">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Spotlight({ spotlight, settings }) {
  const { bestValue, combos } = spotlight;
  if (!bestValue.length && !combos.length) return null;
  return (
    <>
      {bestValue.length > 0 && (
        <section aria-labelledby="spotlight-value" className="page mt-12 md:mt-16">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
            <h2 id="spotlight-value" className="t-h2 flex items-center gap-3"><Scale size={28} strokeWidth={1.75} aria-hidden className="text-neel" />Most for your money</h2>
            <p className="t-meta text-slate">Lowest price per kilo{settings?.pricing?.deliveryIncluded ? ', delivery included' : ''}.</p>
          </div>
          <ol className="rail mt-6" role="list">
            {bestValue.map((item, i) => <ValueCard key={item.slug} item={item} rank={i + 1} />)}
          </ol>
        </section>
      )}
      {combos.length > 0 && (
        <section id="spotlight-combos" aria-labelledby="spotlight-combos-h" className="page mt-12 scroll-mt-24 md:mt-16">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
            <h2 id="spotlight-combos-h" className="t-h2">Combos that cost less</h2>
            <Link to="/category/combos" className="link font-semibold">See all combos</Link>
          </div>
          <p className="mt-2 max-w-[58ch] text-slate">Packs that travel in one parcel share one delivery, so together they cost less than bought one by one.</p>
          <div className="rail mt-6">
            {combos.map((p) => <ProductTile key={p.id} product={p} sizes="(min-width: 1024px) 270px, (min-width: 640px) 30vw, 44vw" />)}
          </div>
        </section>
      )}
    </>
  );
}

function ValueCard({ item, rank }) {
  const { add } = useCart();
  const [state, setState] = useState('idle');
  const v = item.variant;
  const unit = v.netQtyUnit === 'l' || v.netQtyUnit === 'ml' ? 'litre' : 'kg';
  const quickAdd = async () => {
    if (state === 'busy') return;
    setState('busy');
    const ok = await add(v.id, 1, { name: `${item.name} ${v.label}` });
    setState(ok ? 'added' : 'idle');
    if (ok) setTimeout(() => setState('idle'), 1600);
  };
  return (
    <li className="flex h-full flex-col rounded-control border border-rule bg-chuna">
      <Link to={`/products/${item.slug}`} className={`field-${item.color || 'haze'} relative flex aspect-[4/3] items-end justify-center overflow-hidden rounded-t-control pb-[6%]`}>
        <span className="absolute left-2 top-2 rounded-control bg-neel px-2 py-0.5 text-[0.8125rem] font-semibold text-chuna">#{rank} value</span>
        <ProductImage image={item.image} sizes="(min-width: 1024px) 240px, 44vw" className="h-[80%] w-auto object-contain" />
      </Link>
      <div className="flex flex-1 flex-col p-3 sm:p-4">
        <p className="font-semibold leading-snug"><Link to={`/products/${item.slug}`} className="hover:underline">{item.name}</Link></p>
        <p className="t-meta text-slate">{v.label}</p>
        <p className="mt-2"><span className="t-price text-[1.5rem]">{rupees(v.perKgPaise)}</span><span className="t-meta text-slate"> / {unit}</span></p>
        <div className="mt-auto pt-3">
          <span className="tnum font-semibold">{rupees(v.pricePaise)}</span>
          <TileCta product={{ slug: item.slug, name: item.name, variant: v }} inStock={v.inStock} state={state} onAdd={quickAdd} label={v.label} />
        </div>
      </div>
    </li>
  );
}

function Shelf({ category, products, first }) {
  const copy = CATEGORY_COPY[category.slug] || {};
  const id = `shelf-${category.slug}`;
  return (
    <section aria-labelledby={id} className={`page ${first ? '' : 'mt-16 md:mt-24'}`}>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <h2 id={id} className="t-h2 flex items-baseline gap-3">
          {sentence(category.name)}
          {copy.hi && <span lang="hi" className="text-[0.8em] font-semibold text-slate">{copy.hi}</span>}
        </h2>
        <Link to={`/category/${category.slug}`} className="link font-semibold">
          See all {products.length} {copy.noun || 'products'}
        </Link>
      </div>
      {category.slug === 'atta' ? (
        <p className="mt-2 max-w-[58ch] text-slate">
          Stone-ground on a chakki, so the bran and germ stay in. <Link to="/atta" className="link text-neel">What that means for your roti</Link>.
        </p>
      ) : category.description ? (
        <p className="mt-2 max-w-[58ch] text-slate">{category.description}</p>
      ) : null}
      <div className="rail mt-6">
        {products.slice(0, 4).map((p) => (
          <ProductTile key={p.id} product={p} sizes="(min-width: 1024px) 270px, (min-width: 640px) 30vw, 44vw" />
        ))}
      </div>
    </section>
  );
}

function Proof({ settings }) {
  const s = settings?.store || {};
  const ship = settings?.shipping || {};
  const cod = settings?.cod || {};
  const returnDays = settings?.orders?.returnWindowDays;
  const items = [
    { icon: Factory, title: 'Made by us', text: 'Milled and packed at our own unit in Rajasthan.', tone: 'haldi' },
    settings?.pricing?.deliveryIncluded && { icon: Truck, title: 'Free delivery', text: 'On every order, no minimum.', tone: 'aasmani' },
    ship.freeShippingThresholdPaise > 0 && {
      icon: Truck,
      title: `Free delivery over ${rupees(ship.freeShippingThresholdPaise)}`,
      text: ship.flatFeePaise ? `${rupees(ship.flatFeePaise)} below that.` : 'Anywhere we deliver.',
      tone: 'aasmani',
    },
    ship.defaultMinDays && { icon: Clock, title: `Arrives in ${ship.defaultMinDays}–${ship.defaultMaxDays} days`, text: 'Anywhere we deliver.', tone: 'dhania' },
    cod.enabled && {
      icon: Banknote,
      title: 'Cash on delivery',
      text: `${rupees(cod.minOrderPaise)}${cod.maxOrderPaise ? `–${rupees(cod.maxOrderPaise)}` : '+'} orders${cod.feePaise ? `, ${rupees(cod.feePaise)} fee` : ''}.`,
      tone: 'sarson',
    },
    { icon: RotateCcw, title: 'Cancel any time', text: 'From My orders, until we pack it.', tone: 'haldi' },
    returnDays > 0 && { icon: PackageCheck, title: 'Damaged or wrong?', text: `Tell us within ${returnDays} day${returnDays === 1 ? '' : 's'}, with a photo.`, tone: 'mirch' },
    s.fssaiLicense && { icon: ShieldCheck, title: 'FSSAI licensed', text: <span className="tnum">Lic. {s.fssaiLicense}</span>, tone: 'dhania' },
  ];

  return (
    <section aria-labelledby="proof-title" className="page mt-20 md:mt-32">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div>
          <h2 id="proof-title" className="t-h2">The back of the pack</h2>
          <p className="mt-2 max-w-[44ch] text-slate">What we promise, in plain words.</p>
        </div>
        <p className="flex flex-wrap gap-x-5 gap-y-2">
          <Link to="/shipping" className="link font-semibold">Shipping</Link>
          <Link to="/refunds" className="link font-semibold">Refunds</Link>
        </p>
      </div>
      <FactGrid items={items} cols={4} className="mt-6" />
    </section>
  );
}

const MILL_STEPS = [
  { icon: Flame, title: 'Spices ground', text: 'Haldi, dhania and red chillies, at the unit.' },
  { icon: Wheat, title: 'Atta on a chakki', text: 'Stone-ground, so bran and germ stay in.' },
  { icon: Droplet, title: 'Oil pressed', text: 'Kachi ghani: mustard seed in, oil out.' },
  { icon: FlaskConical, title: 'Checked and packed', text: 'In our own lab, then packed by us.' },
];

function MillTeaser() {
  return (
    <section aria-labelledby="mill-title" className="mt-20 md:mt-32">
      <div className="page grid items-end gap-6 md:grid-cols-12 md:gap-8">
        <figure className="-mx-4 sm:mx-0 md:col-span-6">
          <picture>
            <source type="image/avif" srcSet="/media/story/oil-mill-800.avif 800w, /media/story/oil-mill-1200.avif 1200w" sizes="(min-width: 768px) 580px, 100vw" />
            <img
              src="/media/story/oil-mill-800.webp"
              srcSet="/media/story/oil-mill-800.webp 800w, /media/story/oil-mill-1200.webp 1200w"
              sizes="(min-width: 768px) 580px, 100vw"
              width="1200"
              height="800"
              loading="lazy"
              decoding="async"
              alt="Oil expellers on the mill floor, with a worker standing beside them"
              className="aspect-[3/2] w-full object-cover sm:rounded-[10px]"
            />
          </picture>
        </figure>
        <div className="md:col-span-6">
          <h2 id="mill-title" className="t-h2 max-w-[16ch]">We make it ourselves</h2>
          <p className="mt-2 max-w-[42ch] text-slate">One unit in Rajasthan, run by Vikas and Sunil.</p>
          <Link to="/about" className="mt-4 inline-flex min-h-11 items-center gap-2 font-semibold">
            <span className="link">See the mill</span> <ArrowRight size={18} strokeWidth={2} aria-hidden />
          </Link>
        </div>
      </div>
      <div className="page mt-6">
        <Steps steps={MILL_STEPS} label="How Parosa is made" />
      </div>
    </section>
  );
}
