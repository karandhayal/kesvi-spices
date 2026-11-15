import { useEffect, useState } from 'react';
import { Link, useLoaderData } from 'react-router';
import { LeadForm, INDIAN_STATES } from '../components/LeadForm.jsx';
import { rootFromMatches } from '../components/schema.js';
import { api } from '../lib/api.js';
import { seo } from '../lib/seo.js';

export async function loader({ context }) {
  const [settings, atta] = await Promise.all([
    context.services.publicSettings(),
    context.services.catalogue.listProducts({ category: 'atta' }),
  ]);
  const o = settings.organic || {};
  return { open: Boolean(o.waitlistOpen), harvestLabel: o.harvestLabel || '', chakki: atta.find((p) => p.inStock) || null };
}

export function meta({ matches }) {
  const { appUrl } = rootFromMatches(matches);
  return seo({
    title: 'Organic Atta Waitlist',
    description:
      'Parosa organic atta is milled in small lots when a harvest is ready. See whether the waitlist is open and leave your number to be told when it is.',
    path: '/organic-atta',
    appUrl,
  });
}

const FIELDS = [
  { name: 'name', label: 'Your name', required: true, autoComplete: 'name' },
  { name: 'phone', label: 'Mobile number', required: true, type: 'tel', autoComplete: 'tel-national', inputMode: 'tel', hint: 'We will call or WhatsApp you on this number.' },
  { name: 'email', label: 'Email', type: 'email', autoComplete: 'email' },
  { name: 'city', label: 'City or town', autoComplete: 'address-level2' },
  { name: 'state', label: 'State', options: INDIAN_STATES },
];

export default function OrganicAtta() {
  const initial = useLoaderData();
  const [status, setStatus] = useState({ open: initial.open, harvestLabel: initial.harvestLabel });

  // The page is rendered with the current setting; confirm it live in case it changed since.
  useEffect(() => {
    api('/organic/status')
      .then((s) => setStatus({ open: Boolean(s.open), harvestLabel: s.harvestLabel || '' }))
      .catch(() => {});
  }, []);

  return (
    <div className="page grid gap-10 pt-8 md:grid-cols-12 md:gap-8 md:pt-14">
      <div className="field-aasmani -mx-4 flex min-h-[18rem] flex-col justify-between p-6 text-neel sm:mx-0 md:col-span-5 md:min-h-[34rem] md:p-8">
        <p lang="hi" className="deva-display text-[3.5rem] leading-[1.15] md:text-[4.5rem]">जैविक<br />आटा</p>
        <p className="max-w-[28ch] text-lg font-semibold">Milled in small lots, only when there is a harvest to mill.</p>
      </div>

      <div className="md:col-span-6 md:col-start-7">
        <h1 className="t-h1">Organic atta</h1>
        <p className="mt-4 max-w-[52ch] text-[1.0625rem] leading-relaxed">
          Our organic atta is a separate, small run. There is only as much as one harvest gives, so instead of listing it in
          the shop we take names on a waitlist and get in touch when it is ready.
        </p>

        {status.open ? (
          <section aria-labelledby="wl-title" className="mt-10">
            <h2 id="wl-title" className="t-h2">The waitlist is open{status.harvestLabel ? ` for the ${status.harvestLabel}` : ''}</h2>
            <p className="mt-2 max-w-[52ch] text-slate">Leave your number. We will contact you with the price and pack sizes before anything is charged.</p>
            <LeadForm
              type="organic_waitlist"
              fields={FIELDS}
              submitLabel="Join the waitlist"
              successTitle="You are on the list"
              successBody="We will call or WhatsApp you when the organic atta is ready. Nothing is booked or charged until you say yes."
              className="mt-8"
            />
          </section>
        ) : (
          <section aria-labelledby="closed-title" className="mt-10 border-t-2 border-neel pt-6">
            <h2 id="closed-title" className="t-h2">The waitlist is not open right now</h2>
            <p className="mt-3 max-w-[52ch] text-slate">
              We open it on this page when there is a harvest to sell. There is no queue to join until then, and nothing to
              pay.
            </p>
            {initial.chakki && (
              <p className="mt-6 max-w-[52ch]">
                In the meantime, our{' '}
                <Link to={`/products/${initial.chakki.slug}`} className="link font-semibold">{initial.chakki.name.toLowerCase()}</Link>{' '}
                is stone-ground on a chakki and in stock. <Link to="/atta" className="link">What a chakki keeps in</Link>.
              </p>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
