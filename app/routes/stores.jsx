import { useMemo, useState } from 'react';
import { Link, useLoaderData } from 'react-router';
import { MapPin, Phone, Search } from 'lucide-react';
import { Button } from '../components/ui.jsx';
import { rootFromMatches } from '../components/schema.js';
import { jsonLd, seo } from '../lib/seo.js';

// Stores come straight from the service layer on the server, so the list and its
// structured data are in the HTML.
export async function loader({ context }) {
  return { stores: await context.services.stores.listStores() };
}

const directions = (s) =>
  s.mapsUrl ||
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([s.name, s.address, s.city, s.state, s.pincode].filter(Boolean).join(', '))}`;

export function meta({ data: d, matches }) {
  const { appUrl } = rootFromMatches(matches);
  const stores = d?.stores || [];
  const cities = [...new Set(stores.map((s) => s.city).filter(Boolean))];
  return [
    ...seo({
      title: 'Find a Shop That Sells Parosa',
      description: cities.length
        ? `Shops that stock Parosa spices, atta and mustard oil in ${cities.slice(0, 6).join(', ')}${cities.length > 6 ? ' and more' : ''}. Addresses, phone numbers and directions.`
        : 'Find shops that stock Parosa spices, chakki atta and kachi ghani mustard oil, or order online with delivery across India.',
      path: '/stores',
      appUrl,
    }),
    ...stores.map((s) =>
      jsonLd({
        '@context': 'https://schema.org',
        '@type': 'Store',
        '@id': `${appUrl}/stores#store-${s.id}`,
        name: s.name,
        address: {
          '@type': 'PostalAddress',
          streetAddress: s.address,
          addressLocality: s.city || undefined,
          addressRegion: s.state || undefined,
          postalCode: s.pincode || undefined,
          addressCountry: 'IN',
        },
        ...(s.phone ? { telephone: s.phone } : {}),
        ...(s.lat != null && s.lng != null ? { geo: { '@type': 'GeoCoordinates', latitude: s.lat, longitude: s.lng } } : {}),
        ...(s.hours ? { openingHours: s.hours } : {}),
        hasMap: directions(s),
        url: `${appUrl}/stores#store-${s.id}`,
      }),
    ),
  ];
}

const slugify = (c) => c.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export default function Stores() {
  const { stores, failed } = useLoaderData();
  const [q, setQ] = useState('');

  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const hit = (s) =>
      !needle || [s.city, s.pincode, s.name, s.address, s.state].filter(Boolean).some((f) => String(f).toLowerCase().includes(needle));
    const map = new Map();
    for (const s of stores.filter(hit)) {
      const city = s.city || 'Other places';
      if (!map.has(city)) map.set(city, []);
      map.get(city).push(s);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [stores, q]);
  const shown = groups.reduce((n, [, xs]) => n + xs.length, 0);

  return (
    <div className="page grid gap-10 pt-8 md:grid-cols-12 md:gap-8 md:pt-14">
      <div className="md:col-span-4">
        <div className="md:sticky md:top-[calc(var(--header-h)+32px)]">
          <h1 className="t-h1">Find a shop near you</h1>
          <p className="mt-3 max-w-[40ch] text-slate">
            {stores.length
              ? 'Kirana and general stores that keep Parosa. Call ahead if you need a particular pack size.'
              : 'Shops that keep Parosa will be listed here.'}
          </p>
          {stores.length > 0 && (
            <>
              <div className="relative mt-6">
                <label htmlFor="store-q" className="label">Search by city, pincode or shop name</label>
                <input id="store-q" type="search" className="input pl-11" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Jaipur or 302001" autoComplete="off" />
                <Search size={20} strokeWidth={1.75} className="pointer-events-none absolute bottom-3.5 left-3.5 text-slate" aria-hidden />
              </div>
              <p className="t-meta mt-3 text-slate" aria-live="polite">
                {shown} {shown === 1 ? 'shop' : 'shops'}{q ? ` matching “${q.trim()}”` : ''} in {groups.length} {groups.length === 1 ? 'place' : 'places'}
              </p>
              {groups.length > 1 && (
                <nav aria-label="Jump to a city" className="mt-5 hidden md:block">
                  <ul className="flex flex-wrap gap-2">
                    {groups.map(([city]) => (
                      <li key={city}>
                        <a href={`#city-${slugify(city)}`} className="inline-flex min-h-10 items-center rounded-control bg-dhundh px-3 font-medium hover:bg-rule">{city}</a>
                      </li>
                    ))}
                  </ul>
                </nav>
              )}
            </>
          )}
          <p className="mt-8 max-w-[40ch] border-t border-rule pt-5 text-[0.9375rem]">
            Run a shop? <Link to="/distributors" className="link font-semibold">Stock Parosa</Link>
          </p>
        </div>
      </div>

      <div className="md:col-span-7 md:col-start-6">
        {!stores.length ? (
          <div className="border-t-2 border-neel pt-6">
            <h2 className="t-h2">We are adding shops</h2>
            <p className="mt-3 max-w-[48ch]">
              {failed ? 'We could not load the list just now. ' : ''}Ask for Parosa at your local kirana, or order online.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Button to="/products">Order online</Button>
              <Button to="/distributors" variant="secondary">Sell Parosa in your shop</Button>
            </div>
          </div>
        ) : !groups.length ? (
          <div className="py-10 text-center">
            <h2 className="t-h2">No shop in “{q.trim()}” yet</h2>
            <p className="mx-auto mt-3 max-w-[44ch] text-slate">Ask for Parosa at your local kirana, or order online. We deliver across India.</p>
            <div className="mt-6 flex justify-center gap-3">
              <Button to="/products">Order online</Button>
              <Button variant="secondary" onClick={() => setQ('')}>Show all shops</Button>
            </div>
          </div>
        ) : (
          groups.map(([city, list]) => (
            <section key={city} id={`city-${slugify(city)}`} aria-labelledby={`h-${slugify(city)}`} className="mb-12 scroll-mt-[calc(var(--header-h)+24px)]">
              <h2 id={`h-${slugify(city)}`} className="t-h2 flex items-baseline justify-between gap-4 border-b-2 border-neel pb-2">
                {city}
                <span className="t-meta font-medium text-slate">{list.length} {list.length === 1 ? 'shop' : 'shops'}</span>
              </h2>
              <ul className="divide-y divide-rule">
                {list.map((s) => (
                  <li key={s.id} id={`store-${s.id}`} className="grid gap-3 py-5 sm:grid-cols-[1fr_auto] sm:gap-6">
                    <div>
                      <h3 className="t-h3">{s.name}</h3>
                      <p className="mt-1 max-w-[46ch] text-slate">
                        {[s.address, s.city, s.state].filter(Boolean).join(', ')}
                        {s.pincode ? <span className="tnum"> {s.pincode}</span> : null}
                      </p>
                      {s.hours && <p className="t-meta mt-1 text-slate">{s.hours}</p>}
                    </div>
                    <div className="flex flex-wrap items-start gap-2 sm:w-52 sm:flex-col sm:items-stretch">
                      <a href={directions(s)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-control bg-neel px-4 font-semibold text-chuna hover:bg-neel-soft">
                        <MapPin size={18} strokeWidth={1.75} aria-hidden /> Get directions<span className="sr-only"> to {s.name} (opens Google Maps)</span>
                      </a>
                      {s.phone && (
                        <a href={`tel:${s.phone.replace(/[^\d+]/g, '')}`} className="tnum inline-flex min-h-11 items-center gap-2 rounded-control px-4 font-semibold ring-1 ring-inset ring-rule hover:bg-dhundh">
                          <Phone size={18} strokeWidth={1.75} aria-hidden /> {s.phone}
                        </a>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
    </div>
  );
}
