import { Link, useLoaderData, useRouteLoaderData } from 'react-router';
import { ClipboardList, Globe, Mail, MessageCircle, PhoneCall, Truck } from 'lucide-react';
import { Steps, Tabs } from '../components/interactive.jsx';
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
      <div className="min-w-0 md:col-span-5">
        <h1 className="t-h1">Stock Parosa</h1>
        <p className="mt-3 max-w-[44ch] text-[1.0625rem] leading-relaxed">For kirana stores, wholesalers and distributors.</p>

        <h2 className="t-h3 mt-8">How it works</h2>
        <Steps
          className="mt-3 min-[900px]:!grid-flow-row min-[900px]:!grid-cols-1"
          label="How stocking Parosa works"
          steps={[
            { icon: ClipboardList, title: 'Tell us about your business', text: 'Where you are and what you sell.' },
            { icon: PhoneCall, title: 'We call you back', text: 'With prices and terms.' },
            { icon: Truck, title: 'Place your first order', text: 'Atta, spices and oil from one supplier.' },
          ]}
        />

        <h2 className="t-h3 mt-10">What we supply</h2>
        <Tabs
          label="Products we supply"
          className="mt-2"
          tabs={lines.map(({ category, products }) => ({
            id: category.slug,
            label: CATEGORY_COPY[category.slug]?.title || sentence(category.name),
            content: (
              <ul className="space-y-2">
                {products.map((p) => (
                  <li key={p.name} className="rounded-[10px] bg-dhundh p-3.5">
                    <p className="font-semibold">{p.name}</p>
                    <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={`${p.name} sizes`}>
                      {p.sizes.map((sz) => (
                        <li key={sz} className="tnum rounded-full bg-chuna px-2.5 py-0.5 text-[0.8125rem] font-medium">{sz}</li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            ),
          }))}
        />
        <p className="mt-5 text-[0.9375rem] text-slate">
          Buying for your own kitchen? <Link to="/products" className="link text-neel">Order online</Link>.
        </p>
        <ExportCard />
      </div>

      <section aria-labelledby="dist-form" className="min-w-0 md:col-span-6 md:col-start-7">
        <h2 id="dist-form" className="t-h2">Tell us about your business</h2>
        <p className="mt-2 text-slate">Fields marked optional can be left empty.</p>
        <LeadForm
          type="distributor"
          fields={FIELDS}
          submitLabel="Send"
          successTitle="Thank you. We will call you."
          successBody="Someone from Parosa will be in touch on the number you gave."
          className="mt-8"
        />
      </section>
    </div>
  );
}

/** For importers and wholesale buyers abroad (the Gulf first): who to write to and what to send. */
function ExportCard() {
  const s = useRouteLoaderData('root')?.settings?.store || {};
  const wa = s.whatsappNumber && `https://wa.me/${s.whatsappNumber.replace(/\D/g, '')}?text=${encodeURIComponent('Hello Parosa, I would like an export / bulk quote.')}`;
  return (
    <section id="export" aria-labelledby="export-h" className="mt-10 scroll-mt-24 overflow-hidden rounded-control border border-rule">
      <div className="leheriya" aria-hidden />
      <div className="p-5 md:p-6">
        <h2 id="export-h" className="t-h3 flex items-center gap-2"><Globe size={20} strokeWidth={1.75} aria-hidden /> Export and bulk orders</h2>
        <p className="mt-2 text-slate">
          Importing or buying wholesale outside India? Send the products, pack sizes, quantity and destination, and we reply with prices and lead time.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {wa && (
            <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center gap-2 rounded-control bg-dhania px-4 font-semibold text-chuna hover:brightness-110">
              <MessageCircle size={18} strokeWidth={2} aria-hidden /> WhatsApp
            </a>
          )}
          {s.supportEmail && (
            <a href={`mailto:${s.supportEmail}?subject=${encodeURIComponent('Export / bulk enquiry')}`} className="inline-flex min-h-12 items-center gap-2 rounded-control bg-dhundh px-4 font-semibold text-neel hover:bg-rule">
              <Mail size={18} strokeWidth={2} aria-hidden /> {s.supportEmail}
            </a>
          )}
        </div>
      </div>
    </section>
  );
}
