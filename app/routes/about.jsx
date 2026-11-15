import { Link, useRouteLoaderData } from 'react-router';
import { rootFromMatches } from '../components/schema.js';
import { seo } from '../lib/seo.js';

export function meta({ matches }) {
  const { appUrl } = rootFromMatches(matches);
  return seo({
    title: 'Our Mill in Rajasthan',
    description:
      'Parosa spices, atta and kachi ghani mustard oil are made at our own unit in Rajasthan. See the oil mill and the lab, and meet Vikas and Sunil.',
    path: '/about',
    appUrl,
  });
}

// Photos from the old site; provenance to be confirmed by the owner (docs/owner-checklist.md).
function StoryImage({ name, widths, alt, width, height, sizes, className = '' }) {
  const set = (ext) => widths.map((w) => `/media/story/${name}-${w}.${ext} ${w}w`).join(', ');
  return (
    <picture>
      <source type="image/avif" srcSet={set('avif')} sizes={sizes} />
      <img
        src={`/media/story/${name}-${widths[widths.length - 1]}.webp`}
        srcSet={set('webp')}
        sizes={sizes}
        width={width}
        height={height}
        alt={alt}
        loading="lazy"
        decoding="async"
        className={className}
      />
    </picture>
  );
}

const SHELVES = [
  { slug: 'spices', name: 'Ground spices', hi: 'मसाले', line: 'Haldi, dhania and three red chillies.', field: 'field-haldi' },
  { slug: 'atta', name: 'Chakki atta', hi: 'आटा', line: 'Chakki fresh, brown and Panchrattan.', field: 'field-aasmani' },
  { slug: 'mustard-oil', name: 'Mustard oil', hi: 'सरसों तेल', line: 'Kachi ghani, 500 ml to 15 litres.', field: 'field-sarson' },
];

export default function About() {
  const { settings } = useRouteLoaderData('root');
  const s = settings?.store || {};
  // State has a default in settings; an address is only shown once the street line is filled in.
  const address = s.addressLine ? [s.addressLine, s.city, s.state, s.pincode].filter(Boolean).join(', ') : '';

  return (
    <>
      <header className="page grid gap-10 pt-10 md:grid-cols-12 md:gap-8 md:pt-16">
        <div className="md:col-span-7">
          <h1 className="t-h1">Our mill</h1>
          <p lang="hi" className="deva-display mt-3 text-[2.5rem] text-neel md:text-[3.5rem]">परोसा का भरोसा</p>
          <p className="mt-6 max-w-[54ch] text-[1.125rem] leading-relaxed">
            Everything we sell is made at our own unit in Rajasthan. We grind the spices, mill the atta, press the mustard
            oil and pack all of it ourselves, on one floor, under one roof. When a pack says Parosa, this is where it came from.
          </p>
          <p className="mt-4 max-w-[54ch] text-slate">
            The name means what it says: <span lang="hi">परोसा</span> is what you serve to the people at your table, and{' '}
            <span lang="hi">भरोसा</span> is the trust that it is what it says it is.
          </p>
        </div>
        <ul className="grid grid-cols-2 gap-4 self-end md:col-span-4 md:col-start-9" aria-label="Directors">
          <li>
            <img src="/media/story/vikas-480.webp" width="240" height="240" alt="Vikas, director of Parosa, wearing a red safa" className="aspect-square w-full object-cover" />
            <p className="mt-2 font-semibold">Vikas</p>
            <p className="t-meta text-slate">Director</p>
          </li>
          <li>
            <img src="/media/story/sunil-480.webp" width="480" height="481" alt="Sunil, director of Parosa" className="aspect-square w-full object-cover object-top" />
            <p className="mt-2 font-semibold">Sunil</p>
            <p className="t-meta text-slate">Director</p>
          </li>
        </ul>
      </header>

      <section aria-labelledby="floor-title" className="mt-16 md:mt-24">
        <h2 id="floor-title" className="sr-only">Inside the unit</h2>
        {/* The packing-line photo is withheld until the owner confirms it is a real photo of the unit
            (the original carries an AI-generator mark). See docs/owner-checklist.md. */}

        <div className="page grid gap-10 md:grid-cols-12 md:gap-8">
          <figure className="md:col-span-7">
            <StoryImage
              name="oil-mill"
              widths={[480, 800, 1200]}
              width={1200}
              height={800}
              sizes="(min-width: 768px) 660px, 100vw"
              alt="Green oil expellers on the mill floor, with a worker standing beside them"
              className="aspect-[3/2] w-full object-cover"
            />
            <figcaption className="t-meta mt-2 text-slate">The oil mill. Mustard seed goes in; oil and cake come out.</figcaption>
          </figure>
          <div className="md:col-span-5 md:pt-8">
            <h2 className="t-h2">One place, start to finish</h2>
            <p className="mt-4 max-w-[44ch]">
              Making it ourselves means we choose what goes in and we see what comes out. It also means that when you write
              to us about a pack, we can find out exactly how it was made.
            </p>
            <figure className="mt-8">
              <StoryImage
                name="lab"
                widths={[480, 800]}
                width={800}
                height={423}
                sizes="(min-width: 768px) 460px, 100vw"
                alt="A technician in a white coat loading a sample into laboratory equipment"
                className="aspect-[16/9] w-full object-cover"
              />
              <figcaption className="t-meta mt-2 text-slate">The lab at the unit.</figcaption>
            </figure>
          </div>
        </div>
      </section>

      <section aria-labelledby="made-title" className="page mt-20 md:mt-28">
        <h2 id="made-title" className="t-h2">What comes out of it</h2>
        <ul className="mt-6 grid gap-2 md:grid-cols-3">
          {SHELVES.map((c) => (
            <li key={c.slug}>
              <Link to={`/category/${c.slug}`} className={`${c.field} group flex min-h-40 flex-col justify-between p-5 text-neel`}>
                <span lang="hi" className="deva-display text-3xl">{c.hi}</span>
                <span>
                  <span className="t-h3 block group-hover:underline">{c.name}</span>
                  <span className="mt-1 block font-medium">{c.line}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="reach-title" className="page mt-20 grid gap-6 md:mt-28 md:grid-cols-12">
        <h2 id="reach-title" className="t-h2 md:col-span-4">Talk to the people who make it</h2>
        <div className="md:col-span-7 md:col-start-6">
          {(s.legalName || address) && (
            <p className="text-[1.0625rem]">
              {s.legalName && <span className="font-semibold">{s.legalName}</span>}
              {s.legalName && address && <br />}
              {address}
            </p>
          )}
          <p className={`${s.legalName || address ? 'mt-4' : ''} max-w-[52ch] text-slate`}>
            Questions about a product, a bulk order or stocking Parosa in your shop: we read every message.
          </p>
          <p className="mt-5 flex flex-wrap gap-x-6 gap-y-2">
            <Link to="/contact" className="link font-semibold">Contact us</Link>
            <Link to="/distributors" className="link font-semibold">Become a distributor</Link>
            <Link to="/stores" className="link font-semibold">Find a shop</Link>
          </p>
        </div>
      </section>
    </>
  );
}
