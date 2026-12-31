import { Link } from 'react-router';
import { ChevronDown, Mail, MessageCircle, Phone } from 'lucide-react';

const SHOP = [
  ['/products', 'All products'],
  ['/category/combos', 'Combos'],
  ['/category/atta', 'Atta'],
  ['/category/spices', 'Spices'],
  ['/category/mustard-oil', 'Mustard oil'],
  ['/organic-atta', 'Organic atta'],
];
const HELP = [
  ['/account/orders', 'Track an order'],
  ['/shipping', 'Shipping'],
  ['/refunds', 'Cancellations and refunds'],
  ['/faq', 'Questions and answers'],
  ['/contact', 'Contact us'],
];
const COMPANY = [
  ['/about', 'Our mill'],
  ['/stores', 'Find a shop'],
  ['/distributors', 'Become a distributor'],
  ['/distributors#export', 'Export and bulk orders'],
];

function LinkList({ links }) {
  return (
    <ul className="space-y-1 text-chuna/85 md:mt-3 md:space-y-2">
      {links.map(([to, label]) => (
        <li key={to}>
          <Link className="flex min-h-10 items-center hover:underline md:inline md:min-h-0" to={to}>{label}</Link>
        </li>
      ))}
    </ul>
  );
}

/** A footer column: a collapsible row on phones, an open column from tablets up. */
function Column({ title, links, className = '' }) {
  return (
    <nav aria-label={title} className={className}>
      <details className="group border-b border-chuna/15 md:hidden">
        <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between font-semibold [&::-webkit-details-marker]:hidden">
          {title}
          <ChevronDown size={20} strokeWidth={1.75} className="transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="pb-4">
          <LinkList links={links} />
        </div>
      </details>
      <div className="hidden md:block">
        <h2 className="font-semibold">{title}</h2>
        <LinkList links={links} />
      </div>
    </nav>
  );
}

export function Footer({ settings }) {
  const s = settings?.store || {};
  const contact = [
    s.supportPhone && { href: `tel:${s.supportPhone.replace(/\s/g, '')}`, icon: Phone, label: s.supportPhone, cls: 'tnum' },
    s.whatsappNumber && { href: `https://wa.me/${s.whatsappNumber.replace(/\D/g, '')}`, icon: MessageCircle, label: 'WhatsApp' },
    s.supportEmail && { href: `mailto:${s.supportEmail}`, icon: Mail, label: s.supportEmail },
  ].filter(Boolean);
  const social = [s.instagramUrl && ['Instagram', s.instagramUrl], s.facebookUrl && ['Facebook', s.facebookUrl]].filter(Boolean);

  return (
    <footer className="mt-20 bg-neel text-chuna md:mt-24">
      <div className="leheriya" aria-hidden />
      <div className="page grid gap-8 py-10 md:grid-cols-12 md:gap-10 md:py-14">
        <div className="md:col-span-4">
          <p lang="hi" className="text-3xl font-bold">परोसा का भरोसा</p>
          <p className="mt-2 max-w-[36ch] text-chuna/80">Atta, masale and kachi ghani mustard oil, made at our own unit in Rajasthan.</p>
          {contact.length > 0 && (
            <ul className="mt-5 flex flex-wrap gap-2">
              {contact.map(({ href, icon: Icon, label, cls }) => (
                <li key={href}>
                  <a href={href} rel={href.startsWith('http') ? 'noopener' : undefined} className={`inline-flex min-h-10 items-center gap-2 rounded-full bg-chuna/10 px-3.5 text-[0.9375rem] hover:bg-chuna/20 ${cls || ''}`}>
                    <Icon size={16} strokeWidth={1.75} aria-hidden /> {label}
                  </a>
                </li>
              ))}
            </ul>
          )}
          {s.fssaiLicense && (
            <p className="mt-5 t-meta text-chuna/80">FSSAI Lic. No. <span className="tnum font-semibold text-chuna">{s.fssaiLicense}</span></p>
          )}
        </div>
        <div className="md:col-span-8 md:grid md:grid-cols-3 md:gap-6">
          <Column title="Shop" links={SHOP} />
          <Column title="Help" links={HELP} />
          <Column title="Parosa" links={COMPANY} />
        </div>
      </div>
      <div className="border-t border-chuna/15">
        <div className="page flex flex-col gap-3 py-6 text-sm text-chuna/75 md:flex-row md:items-center md:justify-between">
          <p>© {new Date().getFullYear()} {s.legalName || 'Parosa'}{s.addressLine ? ` · ${[s.addressLine, s.city, s.state, s.pincode].filter(Boolean).join(', ')}` : ''}</p>
          <ul className="flex flex-wrap gap-x-5 gap-y-1">
            {social.map(([label, href]) => (
              <li key={label}><a className="hover:underline" href={href} rel="noopener">{label}</a></li>
            ))}
            <li><Link className="hover:underline" to="/privacy">Privacy</Link></li>
            <li><Link className="hover:underline" to="/terms">Terms</Link></li>
            {s.gstin && <li>GSTIN {s.gstin}</li>}
          </ul>
        </div>
      </div>
    </footer>
  );
}
