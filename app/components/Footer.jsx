import { Link } from 'react-router';

export function Footer({ settings }) {
  const s = settings?.store || {};
  return (
    <footer className="mt-24 bg-neel text-chuna">
      <div className="leheriya" aria-hidden />
      <div className="page grid gap-10 py-14 md:grid-cols-12">
        <div className="md:col-span-4">
          <p lang="hi" className="text-3xl font-bold">परोसा का भरोसा</p>
          <p className="mt-3 max-w-[36ch] text-chuna/80">Atta, masale and kachi ghani mustard oil, milled and packed at our own unit in Rajasthan.</p>
          {s.fssaiLicense && (
            <p className="mt-6 t-meta text-chuna/80">FSSAI Lic. No. <span className="tnum font-semibold text-chuna">{s.fssaiLicense}</span></p>
          )}
        </div>
        <nav aria-label="Shop" className="md:col-span-2">
          <h2 className="font-semibold">Shop</h2>
          <ul className="mt-3 space-y-2 text-chuna/85">
            <li><Link className="hover:underline" to="/products">All products</Link></li>
            <li><Link className="hover:underline" to="/category/combos">Combos</Link></li>
            <li><Link className="hover:underline" to="/category/atta">Atta</Link></li>
            <li><Link className="hover:underline" to="/category/spices">Spices</Link></li>
            <li><Link className="hover:underline" to="/category/mustard-oil">Mustard oil</Link></li>
            <li><Link className="hover:underline" to="/organic-atta">Organic atta</Link></li>
          </ul>
        </nav>
        <nav aria-label="Help" className="md:col-span-2">
          <h2 className="font-semibold">Help</h2>
          <ul className="mt-3 space-y-2 text-chuna/85">
            <li><Link className="hover:underline" to="/account/orders">Track an order</Link></li>
            <li><Link className="hover:underline" to="/shipping">Shipping</Link></li>
            <li><Link className="hover:underline" to="/refunds">Cancellations and refunds</Link></li>
            <li><Link className="hover:underline" to="/faq">Questions and answers</Link></li>
            <li><Link className="hover:underline" to="/contact">Contact us</Link></li>
          </ul>
        </nav>
        <nav aria-label="Company" className="md:col-span-2">
          <h2 className="font-semibold">Parosa</h2>
          <ul className="mt-3 space-y-2 text-chuna/85">
            <li><Link className="hover:underline" to="/about">Our mill</Link></li>
            <li><Link className="hover:underline" to="/stores">Find a shop</Link></li>
            <li><Link className="hover:underline" to="/distributors">Become a distributor</Link></li>
          </ul>
        </nav>
        <div className="md:col-span-2">
          <h2 className="font-semibold">Talk to us</h2>
          <ul className="mt-3 space-y-2 text-chuna/85">
            {s.supportPhone && <li><a className="tnum hover:underline" href={`tel:${s.supportPhone.replace(/\s/g, '')}`}>{s.supportPhone}</a></li>}
            {s.whatsappNumber && <li><a className="hover:underline" href={`https://wa.me/${s.whatsappNumber.replace(/\D/g, '')}`} rel="noopener">WhatsApp</a></li>}
            {s.supportEmail && <li><a className="hover:underline" href={`mailto:${s.supportEmail}`}>{s.supportEmail}</a></li>}
            {s.instagramUrl && <li><a className="hover:underline" href={s.instagramUrl} rel="noopener">Instagram</a></li>}
            {s.facebookUrl && <li><a className="hover:underline" href={s.facebookUrl} rel="noopener">Facebook</a></li>}
          </ul>
        </div>
      </div>
      <div className="border-t border-chuna/15">
        <div className="page flex flex-col gap-3 py-6 text-sm text-chuna/75 md:flex-row md:items-center md:justify-between">
          <p>© {new Date().getFullYear()} {s.legalName || 'Parosa'}{s.addressLine ? ` · ${[s.addressLine, s.city, s.state, s.pincode].filter(Boolean).join(', ')}` : ''}</p>
          <ul className="flex flex-wrap gap-x-5 gap-y-1">
            <li><Link className="hover:underline" to="/privacy">Privacy</Link></li>
            <li><Link className="hover:underline" to="/terms">Terms</Link></li>
            {s.gstin && <li>GSTIN {s.gstin}</li>}
          </ul>
        </div>
      </div>
    </footer>
  );
}
