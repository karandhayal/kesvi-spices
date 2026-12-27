import { Link, useRouteLoaderData } from 'react-router';
import { ChevronRight, Mail, MapPin, MessageCircle, Package, Phone, ShieldCheck } from 'lucide-react';
import { LeadForm } from '../components/LeadForm.jsx';
import { rootFromMatches } from '../components/schema.js';
import { seo } from '../lib/seo.js';

export function meta({ matches }) {
  const { appUrl } = rootFromMatches(matches);
  return seo({
    title: 'Contact Parosa',
    description: 'Questions about an order, a product or a bulk purchase? Call, WhatsApp or write to Parosa, or send us a message from this page.',
    path: '/contact',
    appUrl,
  });
}

const FIELDS = [
  { name: 'name', label: 'Your name', required: true, autoComplete: 'name' },
  { name: 'phone', label: 'Mobile number', required: true, type: 'tel', autoComplete: 'tel-national', inputMode: 'tel' },
  { name: 'email', label: 'Email', type: 'email', autoComplete: 'email', wide: true },
  { name: 'message', label: 'Your message', required: true, rows: 5, hint: 'If it is about an order, include the order number.' },
];

export default function Contact() {
  const { settings } = useRouteLoaderData('root');
  const s = settings?.store || {};
  // State has a default in settings; an address is only shown once the street line is filled in.
  const address = s.addressLine ? [s.addressLine, s.city, s.state, s.pincode].filter(Boolean).join(', ') : '';
  const actions = [
    s.whatsappNumber && { icon: MessageCircle, label: 'WhatsApp', value: s.whatsappNumber, href: `https://wa.me/${s.whatsappNumber.replace(/\D/g, '')}`, tone: 'dhania' },
    s.supportPhone && { icon: Phone, label: 'Call', value: s.supportPhone, href: `tel:${s.supportPhone.replace(/[^\d+]/g, '')}`, tone: 'aasmani' },
    s.supportEmail && { icon: Mail, label: 'Email', value: s.supportEmail, href: `mailto:${s.supportEmail}`, tone: 'haldi' },
  ].filter(Boolean);
  const more = [
    (s.legalName || address) && { icon: MapPin, label: 'Address', value: <>{s.legalName && <>{s.legalName}<br /></>}{address}</> },
    s.grievanceOfficerName && {
      icon: ShieldCheck,
      label: 'Grievance officer',
      value: <>{s.grievanceOfficerName}{s.grievanceOfficerEmail && <><br /><a className="link" href={`mailto:${s.grievanceOfficerEmail}`}>{s.grievanceOfficerEmail}</a></>}</>,
    },
  ].filter(Boolean);

  return (
    <div className="page grid gap-12 pt-8 md:grid-cols-12 md:gap-8 md:pt-14">
      <div className="md:col-span-5">
        <h1 className="t-h1">Talk to us</h1>
        <p className="mt-3 max-w-[42ch] text-[1.0625rem] leading-relaxed">A pack, an order or buying in bulk: pick what suits you.</p>
        {actions.length > 0 && (
          <ul className="mt-6 grid gap-2">
            {actions.map(({ icon: Icon, label, value, href, tone }) => (
              <li key={label}>
                <a href={href} rel={href.startsWith('http') ? 'noopener' : undefined} className="flex min-h-16 items-center gap-3 rounded-[10px] border border-rule p-3 hover:border-neel">
                  <span className={`field-${tone} grid h-10 w-10 shrink-0 place-items-center rounded-full text-neel`} aria-hidden><Icon size={20} strokeWidth={2} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{label}</span>
                    <span className="block truncate text-[0.9375rem] text-slate tnum">{value}</span>
                  </span>
                  <ChevronRight size={20} strokeWidth={1.75} aria-hidden className="shrink-0 text-slate" />
                </a>
              </li>
            ))}
          </ul>
        )}
        <Link to="/account/orders" className="mt-3 flex min-h-16 items-center gap-3 rounded-[10px] bg-dhundh p-3 hover:bg-rule">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-chuna" aria-hidden><Package size={20} strokeWidth={2} /></span>
          <span className="flex-1">
            <span className="block font-semibold">About an order?</span>
            <span className="block text-[0.9375rem] text-slate">Track, cancel or report a problem in My orders. Usually quicker.</span>
          </span>
          <ChevronRight size={20} strokeWidth={1.75} aria-hidden className="shrink-0 text-slate" />
        </Link>
        {more.length > 0 && (
          <dl className="mt-6 space-y-4">
            {more.map(({ icon: Icon, label, value }) => (
              <div key={label} className="flex gap-3">
                <Icon size={20} strokeWidth={1.75} aria-hidden className="mt-0.5 shrink-0 text-slate" />
                <div>
                  <dt className="t-meta text-slate">{label}</dt>
                  <dd className="mt-0.5 font-medium">{value}</dd>
                </div>
              </div>
            ))}
          </dl>
        )}
        <p className="mt-6 text-[0.9375rem] text-slate">
          Want to sell Parosa? <Link to="/distributors" className="link text-neel">Use the distributor form</Link>.
        </p>
      </div>

      <section aria-labelledby="contact-form" className="md:col-span-6 md:col-start-7">
        <h2 id="contact-form" className="t-h2">Send a message</h2>
        <LeadForm
          type="contact"
          fields={FIELDS}
          submitLabel="Send message"
          successTitle="Message sent"
          successBody="Thank you. We will reply by phone, WhatsApp or email."
          className="mt-6"
        />
      </section>
    </div>
  );
}
