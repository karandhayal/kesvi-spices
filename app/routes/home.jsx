import { useEffect } from 'react';
import { Link, useLoaderData, useRouteLoaderData } from 'react-router';
import { ArrowRight, Banknote, Clock, Factory, FlaskConical, PackageCheck, RotateCcw, ShieldCheck, Truck, Wheat, Droplet, Flame } from 'lucide-react';
import { Chips, FactGrid, Steps } from '../components/interactive.jsx';
import { ProductTile } from '../components/ProductTile.jsx';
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
  return { shelves: shelves.filter((s) => s.products.length), hero };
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
  const { shelves, hero } = useLoaderData();
  const { settings } = useRouteLoaderData('root');
  return (
    <>
      <Hero packs={hero} settings={settings} />
      {shelves.map((s, i) => (
        <Shelf key={s.category.slug} category={s.category} products={s.products} first={i === 0} />
      ))}
      <Proof settings={settings} />
      <MillTeaser />
    </>
  );
}

function Hero({ packs, settings }) {
  const ship = settings?.shipping || {};
  const cod = settings?.cod || {};
  const trust = [
    { icon: Factory, label: 'Made at our own unit' },
    ship.freeShippingThresholdPaise > 0 && { icon: Truck, label: `Free delivery over ${rupees(ship.freeShippingThresholdPaise)}` },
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
    <section aria-labelledby="hero-title" className="page grid gap-8 pb-16 pt-8 md:grid-cols-12 md:gap-6 md:pb-24 md:pt-12">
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
              className={`shelf-field field-${h.color} group relative flex h-[20rem] flex-col overflow-hidden rounded-[10px] sm:h-[24rem] sm:rounded-none lg:h-[31rem]`}
              style={{ '--i': i }}
            >
              <span className="relative z-10 flex items-start justify-between gap-2 p-4 text-neel md:p-5">
                <span>
                  <span lang="hi" className="deva-display block text-[1.75rem] leading-tight md:text-[2.1rem]">{HERO_HI[h.category]}</span>
                  <span className="mt-0.5 block text-base font-semibold group-hover:underline">
                    {h.category === 'atta' ? 'Atta' : h.category === 'spices' ? 'Spices' : 'Mustard oil'}
                  </span>
                </span>
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-chuna/85 transition-transform group-hover:translate-x-0.5" aria-hidden>
                  <ArrowRight size={18} strokeWidth={2} />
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
