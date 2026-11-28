import { Link, useLoaderData } from 'react-router';
import { FaqList } from '../components/FaqList.jsx';
import { Breadcrumbs } from '../components/Breadcrumbs.jsx';
import { breadcrumbLd, rootFromMatches } from '../components/schema.js';
import { seo } from '../lib/seo.js';

export async function loader({ context }) {
  return { faqs: await context.services.faqs.publicFaqs(null) };
}

export function meta({ data: d, matches }) {
  const { appUrl } = rootFromMatches(matches);
  const tags = [
    ...seo({
      title: 'Questions and Answers',
      description: 'Answers about Parosa orders, delivery, cash on delivery, returns, storage and our spices, atta and kachi ghani mustard oil.',
      path: '/faq',
      appUrl,
    }),
    breadcrumbLd([{ name: 'Home', to: '/' }, { name: 'Questions', to: '/faq' }], appUrl),
  ];
  // An empty page has nothing to offer search: kept out of the index until questions are added.
  if (!d?.faqs?.length) tags.push({ name: 'robots', content: 'noindex, follow' });
  return tags;
}

export default function Faq() {
  const { faqs } = useLoaderData();
  return (
    <div className="page pb-16 pt-4 md:pb-24 md:pt-6">
      <Breadcrumbs items={[{ name: 'Home', to: '/' }, { name: 'Questions', to: '/faq' }]} />
      <div className="mt-8 grid gap-8 md:mt-12 md:grid-cols-12">
        <div className="md:col-span-4">
          <h1 className="t-h1">Questions and answers</h1>
          <p className="mt-3 max-w-[40ch] text-slate">
            Not answered here? <Link to="/contact" className="link font-semibold text-neel">Write or call us</Link>. For an order, <Link to="/account/orders" className="link font-semibold text-neel">track it in your account</Link>.
          </p>
        </div>
        <div className="md:col-span-8">
          {faqs.length ? <FaqList faqs={faqs} /> : <p className="rounded-control bg-dhundh p-6 text-slate">Our answers are being written. Until then, please <Link to="/contact" className="link font-semibold text-neel">contact us</Link> with any question.</p>}
        </div>
      </div>
    </div>
  );
}
