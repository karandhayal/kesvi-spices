import { Link, useLoaderData } from 'react-router';
import { LeadForm, INDIAN_STATES } from '../components/LeadForm.jsx';
import { rootFromMatches } from '../components/schema.js';
import { CATEGORY_COPY, sentence } from '../components/shop-copy.js';
import { seo } from '../lib/seo.js';

export async function loader({ context }) {
  const { catalogue } = context.services;
  const categories = await catalogue.listCategories();
  const lines = await Promise.all(
    categories.map(async (c) => ({
      category: c,
      products: (await catalogue.listProducts({ category: c.slug })).map((p) => ({ name: p.name, sizes: p.variants.map((v) => v.label) })),
    })),
  );
  return { lines: lines.filter((l) => l.products.length) };
}

export function meta({ matches }) {
  const { appUrl } = rootFromMatches(matches);
  return seo({
    title: 'Become a Parosa Distributor or Stockist',
    description:
      'Stock Parosa spices, chakki atta and kachi ghani mustard oil in your shop or area. Tell us about your business and we will call you with prices and terms.',
    path: '/distributors',
    appUrl,
  });
}

const FIELDS = [
  { name: 'name', label: 'Your name', required: true, autoComplete: 'name' },
  { name: 'phone', label: 'Mobile number', required: true, type: 'tel', autoComplete: 'tel-national', inputMode: 'tel' },
  { name: 'firmName', label: 'Firm or shop name', required: true, autoComplete: 'organization' },
  { name: 'email', label: 'Email', type: 'email', autoComplete: 'email' },
  { name: 'city', label: 'City or town', required: true, autoComplete: 'address-level2' },
  { name: 'state', label: 'State', required: true, options: INDIAN_STATES },
  { name: 'gstin', label: 'GSTIN', maxLength: 15, hint: '15 characters, if you are registered.', wide: true },
  { name: 'message', label: 'What would you like to stock, and roughly how much?', rows: 4 },
];

export default function Distributors() {
  const { lines } = useLoaderData();
  return (
    <div className="page grid gap-12 pt-8 md:grid-cols-12 md:gap-8 md:pt-14">
      <div className="md:col-span-5">
        <h1 className="t-h1">Stock Parosa</h1>
        <p className="mt-4 max-w-[44ch] text-[1.0625rem] leading-relaxed">
          For kirana stores, wholesalers and distributors. Tell us where you are and what you sell, and we will call you back
          with prices and terms.
        </p>

        <h2 className="t-h3 mt-10">What we supply</h2>
        <dl className="mt-3 border-t-2 border-neel">
          {lines.map(({ category, products }) => (
            <div key={category.slug} className="border-b border-rule py-4">
              <dt className="flex items-center gap-2 font-semibold">
                <span aria-hidden className={`field-${category.color || 'haze'} h-3 w-3`} />
                {CATEGORY_COPY[category.slug]?.title || sentence(category.name)}
              </dt>
              <dd className="mt-2">
                <ul className="space-y-1 text-[0.9375rem]">
                  {products.map((p) => (
                    <li key={p.name} className="flex flex-wrap justify-between gap-x-4">
                      <span>{p.name}</span>
                      <span className="tnum text-slate">{p.sizes.join(' · ')}</span>
                    </li>
                  ))}
                </ul>
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-5 text-[0.9375rem] text-slate">
          Buying for your own kitchen? <Link to="/products" className="link text-neel">Order online</Link>.
        </p>
      </div>

      <section aria-labelledby="dist-form" className="md:col-span-6 md:col-start-7">
        <h2 id="dist-form" className="t-h2">Tell us about your business</h2>
        <p className="mt-2 text-slate">Fields marked optional can be left empty.</p>
        <LeadForm
          type="distributor"
          fields={FIELDS}
          submitLabel="Send"
          successTitle="Thank you. We will call you."
          successBody="Someone from Parosa will be in touch on the number you gave,."
          className="mt-8"
        />
      </section>
    </div>
  );
}
