import { Link, useLoaderData } from 'react-router';
import { AttaVsMaida, GrainAnatomy } from '../components/GrainAnatomy.jsx';
import { ProductTile } from '../components/ProductTile.jsx';
import { Breadcrumbs } from '../components/Breadcrumbs.jsx';
import { breadcrumbLd, rootFromMatches } from '../components/schema.js';
import { seo } from '../lib/seo.js';

export async function loader({ context }) {
  const products = await context.services.catalogue.listProducts({ category: 'atta' });
  return { products };
}

const CRUMBS = [
  { name: 'Home', to: '/' },
  { name: 'Atta', to: '/category/atta' },
  { name: 'Inside a grain of wheat', to: '/atta' },
];

export function meta({ matches }) {
  const { appUrl } = rootFromMatches(matches);
  return [
    ...seo({
      title: 'Chakki Atta vs Maida: Bran, Endosperm and Germ',
      description:
        'What a stone chakki keeps in your atta and a roller mill takes out: the bran, the endosperm and the germ of a wheat grain, explained. Then shop Parosa chakki fresh, brown and Panchrattan atta.',
      path: '/atta',
      appUrl,
    }),
    breadcrumbLd(CRUMBS, appUrl),
  ];
}

export default function Atta() {
  const { products } = useLoaderData();
  return (
    <>
      <header className="page pb-8 pt-6 md:pb-14 md:pt-8">
        <Breadcrumbs items={CRUMBS} />
        <div className="mt-8 grid gap-4 md:mt-14 md:grid-cols-12">
          <h1 className="t-display text-[2.75rem] md:col-span-8 md:text-[clamp(3rem,2rem+5vw,6rem)]">Chakki atta keeps the whole grain</h1>
          <div className="md:col-span-7">
            <p className="text-[1.0625rem] leading-relaxed md:text-[1.125rem]">
              A grain of wheat has three parts. How it is milled decides how many reach your roti.
            </p>
            <p lang="hi" className="mt-3 text-xl font-semibold text-slate">चक्की का आटा, पूरा गेहूं</p>
          </div>
        </div>
      </header>

      <GrainAnatomy />
      <AttaVsMaida />

      <section aria-labelledby="atta-title" className="page mt-16 md:mt-24">
        <div className="grid gap-6 md:grid-cols-12">
          <div className="md:col-span-4">
            <h2 id="atta-title" className="t-h2">Our atta</h2>
            <p className="mt-3 max-w-[40ch] text-slate">
              All three are ground on a stone chakki. Choose by the roti you like: soft everyday, coarser with more bran, or
              Panchrattan, wheat with other grains and pulses.
            </p>
            <p className="mt-5">
              <Link to="/organic-atta" className="link font-semibold">About our organic atta</Link>
            </p>
          </div>
          <ul className="grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-3 sm:gap-x-4 md:col-span-8 lg:gap-x-6">
            {products.map((p) => (
              <li key={p.id}>
                <ProductTile product={p} sizes="(min-width: 1024px) 250px, (min-width: 640px) 30vw, 46vw" />
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}
