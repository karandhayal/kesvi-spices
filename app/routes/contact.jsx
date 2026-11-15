import { Link, useRouteLoaderData } from 'react-router';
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
  const rows = [
    s.supportPhone && ['Phone', <a key="p" className="link tnum" href={`tel:${s.supportPhone.replace(/[^\d+]/g, '')}`}>{s.supportPhone}</a>],
    s.whatsappNumber && ['WhatsApp', <a key="w" className="link tnum" href={`https://wa.me/${s.whatsappNumber.replace(/\D/g, '')}`} rel="noopener">{s.whatsappNumber}</a>],
    s.supportEmail && ['Email', <a key="e" className="link" href={`mailto:${s.supportEmail}`}>{s.supportEmail}</a>],
    (s.legalName || address) && ['Address', <span key="a">{s.legalName && <>{s.legalName}<br /></>}{address}</span>],
    s.grievanceOfficerName && [
      'Grievance officer',
      <span key="g">
        {s.grievanceOfficerName}
        {s.grievanceOfficerEmail && <><br /><a className="link" href={`mailto:${s.grievanceOfficerEmail}`}>{s.grievanceOfficerEmail}</a></>}
      </span>,
    ],
  ].filter(Boolean);

  return (
    <div className="page grid gap-12 pt-8 md:grid-cols-12 md:gap-8 md:pt-14">
      <div className="md:col-span-5">
        <h1 className="t-h1">Talk to us</h1>
        <p className="mt-4 max-w-[42ch] text-[1.0625rem] leading-relaxed">Questions about a pack, an order or buying in bulk. Write, call or send the form.</p>
        {rows.length > 0 && (
          <table className="pack-table mt-8">
            <caption className="sr-only">How to reach Parosa</caption>
            <tbody>
              {rows.map(([k, v]) => (
                <tr key={k}>
                  <th scope="row">{k}</th>
                  <td>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="mt-8 bg-dhundh p-5">
          <h2 className="t-h3">About an order?</h2>
          <p className="mt-2 text-[0.9375rem]">
            Track it, cancel it before it is packed, or report a problem from <Link to="/account/orders" className="link font-semibold">My orders</Link>.
            It is usually quicker than writing.
          </p>
        </div>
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
