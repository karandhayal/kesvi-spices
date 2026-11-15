import { useEffect } from 'react';
import { Link, useLoaderData, useRouteLoaderData } from 'react-router';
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
      <Hero packs={hero} />
      {shelves.map((s, i) => (
        <Shelf key={s.category.slug} category={s.category} products={s.products} first={i === 0} />
      ))}
      <Proof settings={settings} />
      <MillTeaser />
    </>
  );
}

function Hero({ packs }) {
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
        <h1 id="hero-title" lang="hi" className="deva-display text-[3.4rem] leading-[1.18] sm:text-[4.5rem] lg:text-[6rem]">
          परोसा का
          <br />
          भरोसा
        </h1>
        <p className="mt-5 max-w-[24ch] text-[1.3125rem] font-medium leading-snug md:text-2xl" style={{ fontVariationSettings: "'wdth' 92" }}>
          Atta, masale and kachi ghani mustard oil, made at our own unit in Rajasthan.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
          <Button to="/products" size="lg">Shop staples</Button>
          <Link to="/stores" className="link font-semibold">Find a shop near you</Link>
        </div>
      </div>

      <ul className="-mx-4 grid grid-cols-3 gap-1.5 sm:mx-0 sm:gap-2 md:col-span-7" aria-label="Our three staples">
        {packs.map((h, i) => (
          <li key={h.category}>
            <Link
              to={`/category/${h.category}`}
              className={`shelf-field field-${h.color} group relative flex h-[16rem] flex-col overflow-hidden sm:h-[24rem] lg:h-[31rem]`}
              style={{ '--i': i }}
            >
              <span className="relative z-10 p-3 text-neel md:p-5">
                <span lang="hi" className="deva-display block text-[1.35rem] leading-tight md:text-[2.1rem]">{HERO_HI[h.category]}</span>
                <span className="mt-0.5 block text-[0.9375rem] font-semibold group-hover:underline md:text-base">
                  {h.category === 'atta' ? 'Atta' : h.category === 'spices' ? 'Spices' : 'Mustard oil'}
                </span>
              </span>
              <span className="tile-shadow absolute bottom-[7%] left-1/2 h-[4%] w-[58%] -translate-x-1/2 rounded-[50%] bg-neel/25 blur-md" aria-hidden />
              <span className="shelf-pack absolute inset-x-0 bottom-[2%] flex justify-center" style={{ '--i': i }}>
                <ProductImage
                  image={h.product.image}
                  alt={`${h.product.name} pack`}
                  priority
                  sizes="(min-width: 1024px) 270px, (min-width: 640px) 30vw, 34vw"
                  className="h-auto w-[104%] max-w-none object-contain lg:w-[128%]"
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
  const rows = [
    ['Made at', 'Milled and packed in Rajasthan, at our own unit.'],
    s.fssaiLicense && ['FSSAI licence', <span className="tnum" key="f">{s.fssaiLicense}</span>],
    ship.freeShippingThresholdPaise > 0 && [
      'Delivery',
      `Free on orders over ${rupees(ship.freeShippingThresholdPaise)}.${ship.flatFeePaise ? ` ${rupees(ship.flatFeePaise)} below that.` : ''}`,
    ],
    ship.defaultMinDays && ['Usually arrives', `In ${ship.defaultMinDays}–${ship.defaultMaxDays} days, anywhere we deliver.`],
    cod.enabled && [
      'Cash on delivery',
      `On orders from ${rupees(cod.minOrderPaise)}${cod.maxOrderPaise ? ` to ${rupees(cod.maxOrderPaise)}` : ''}${cod.feePaise ? `, with a ${rupees(cod.feePaise)} fee` : ''}.`,
    ],
    ['Changed your mind', 'Cancel from My orders any time before we pack it.'],
    returnDays > 0 && ['Damaged or wrong item', `Tell us within ${returnDays} day${returnDays === 1 ? '' : 's'} of delivery, with a photo.`],
  ].filter(Boolean);

  return (
    <section aria-labelledby="proof-title" className="page mt-20 grid gap-8 md:mt-32 md:grid-cols-12">
      <div className="md:col-span-4">
        <h2 id="proof-title" className="t-h2 max-w-[14ch]">The back of the pack</h2>
        <p className="mt-3 max-w-[38ch] text-slate">
          What we can promise, in plain words. If it is not true, it is not written here.
        </p>
        <p className="mt-4 flex gap-x-5 gap-y-2 flex-wrap">
          <Link to="/shipping" className="link font-semibold">Shipping</Link>
          <Link to="/refunds" className="link font-semibold">Cancellations and refunds</Link>
        </p>
      </div>
      <table className="pack-table md:col-span-7 md:col-start-6">
        <caption className="sr-only">Parosa facts</caption>
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k}>
              <th scope="row">{k}</th>
              <td>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function MillTeaser() {
  return (
    <section aria-labelledby="mill-title" className="mt-20 md:mt-32">
      <div className="page grid items-end gap-6 md:grid-cols-12 md:gap-8">
        <figure className="-mx-4 sm:mx-0 md:col-span-7">
          <picture>
            <source type="image/avif" srcSet="/media/story/oil-mill-800.avif 800w, /media/story/oil-mill-1200.avif 1200w" sizes="(min-width: 768px) 680px, 100vw" />
            <img
              src="/media/story/oil-mill-800.webp"
              srcSet="/media/story/oil-mill-800.webp 800w, /media/story/oil-mill-1200.webp 1200w"
              sizes="(min-width: 768px) 680px, 100vw"
              width="1200"
              height="800"
              loading="lazy"
              decoding="async"
              alt="Oil expellers on the mill floor, with a worker standing beside them"
              className="aspect-[3/2] w-full object-cover"
            />
          </picture>
          <figcaption className="t-meta mt-2 px-4 text-slate sm:px-0">The oil mill.</figcaption>
        </figure>
        <div className="md:col-span-5 md:pb-10">
          <h2 id="mill-title" className="t-h2 max-w-[16ch]">We make it ourselves</h2>
          <p className="mt-3 max-w-[42ch]">
            Every Parosa pack is made and filled at our own unit in Rajasthan. Vikas and Sunil run it.
            Here is the mill, the packing line and the lab.
          </p>
          <Link to="/about" className="link mt-5 inline-block font-semibold">See the mill</Link>
        </div>
      </div>
    </section>
  );
}
