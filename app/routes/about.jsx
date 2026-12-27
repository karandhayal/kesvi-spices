import { Link, useRouteLoaderData } from 'react-router';
import { ArrowRight, Droplet, Eye, FlaskConical, Flame, Mail, Search, Sprout, Store, Wheat } from 'lucide-react';
import { FactGrid, Steps } from '../components/interactive.jsx';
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
          <p className="mt-5 max-w-[46ch] text-[1.125rem] font-medium leading-relaxed">
            Everything we sell is made at our own unit in Rajasthan, on one floor, under one roof.
          </p>
          <dl className="mt-6 grid max-w-[34rem] grid-cols-2 gap-2.5">
            <div className="rounded-[10px] bg-haldi p-4">
              <dt lang="hi" className="deva-display text-2xl">परोसा</dt>
              <dd className="mt-1 text-[0.9375rem] font-medium">What you serve to the people at your table.</dd>
            </div>
            <div className="rounded-[10px] bg-dhundh p-4">
              <dt lang="hi" className="deva-display text-2xl">भरोसा</dt>
              <dd className="mt-1 text-[0.9375rem] font-medium">The trust that it is what it says it is.</dd>
            </div>
          </dl>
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

      <section aria-labelledby="steps-title" className="page mt-14 md:mt-20">
        <h2 id="steps-title" className="t-h2">What happens at the unit</h2>
        <Steps
          className="mt-5"
          label="What happens at the unit"
          steps={[
            { icon: Flame, title: 'We grind the spices', text: 'Haldi, dhania and three red chillies.' },
            { icon: Wheat, title: 'We mill the atta', text: 'On a stone chakki.' },
            { icon: Droplet, title: 'We press the oil', text: 'Kachi ghani mustard oil.' },
            { icon: FlaskConical, title: 'We check and pack it', text: 'In our own lab and on our own floor.' },
          ]}
        />
      </section>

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
            <FactGrid
              cols={3}
              className="mt-5 md:!grid-cols-1 lg:!grid-cols-3"
              items={[
                { icon: Sprout, title: 'We choose what goes in', tone: 'dhania' },
                { icon: Eye, title: 'We see what comes out', tone: 'haldi' },
                { icon: Search, title: 'We can trace any pack', text: 'Write to us and we find out how it was made.', tone: 'aasmani' },
              ]}
            />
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
        <ul className="rail-steps mt-6">
          {SHELVES.map((c) => (
            <li key={c.slug}>
              <Link to={`/category/${c.slug}`} className={`${c.field} group flex h-full min-h-36 flex-col justify-between rounded-[10px] p-5 text-neel`}>
                <span className="flex items-start justify-between gap-2">
                  <span lang="hi" className="deva-display text-3xl">{c.hi}</span>
                  <span className="grid h-9 w-9 place-items-center rounded-full bg-chuna/85" aria-hidden><ArrowRight size={18} strokeWidth={2} /></span>
                </span>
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
          <div className="mt-5 grid gap-2 sm:grid-cols-3">
            {[
              { to: '/contact', icon: Mail, label: 'Contact us' },
              { to: '/distributors', icon: Store, label: 'Become a distributor' },
              { to: '/stores', icon: ArrowRight, label: 'Find a shop' },
            ].map(({ to, icon: Icon, label }) => (
              <Link key={to} to={to} className="flex min-h-12 items-center justify-between gap-2 rounded-[10px] border border-rule px-4 font-semibold hover:border-neel">
                {label} <Icon size={18} strokeWidth={1.75} aria-hidden />
              </Link>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
