/*
 * OWNER: these four policies were written in plain English from how this website actually works
 * (OTP login, Razorpay, Shiprocket/couriers, WhatsApp notifications, My orders cancellations and
 * returns). They are not legal advice. Have them reviewed by a lawyer familiar with the Digital
 * Personal Data Protection Act 2023 and the Consumer Protection (E-Commerce) Rules 2020 before
 * launch, and add an effective date once they are approved. Business details (legal name, address,
 * grievance officer, fees, delivery days, return window) are read from Admin → Settings.
 */
import { Link, useMatches, useRouteLoaderData } from 'react-router';
import { rootFromMatches } from '../components/schema.js';
import { rupees } from '../lib/format.js';
import { sentence } from '../components/shop-copy.js';
import { seo } from '../lib/seo.js';

const META = {
  privacy: {
    title: 'Privacy Policy',
    description: 'What personal data Parosa collects, why, who it is shared with, how long it is kept, and how to see, correct or delete it.',
  },
  terms: {
    title: 'Terms of Use',
    description: 'The terms for buying from Parosa online: accounts, prices, orders, payment, delivery and how disputes are handled.',
  },
  refunds: {
    title: 'Cancellations and Refunds',
    description: 'How to cancel a Parosa order, how refunds are paid, and what to do if an item arrives damaged, wrong or past its date.',
  },
  shipping: {
    title: 'Shipping and Delivery',
    description: 'Where Parosa delivers, delivery fees, free delivery, cash on delivery limits, how long delivery takes and how to track an order.',
  },
};

const PATHS = { privacy: '/privacy', terms: '/terms', refunds: '/refunds', shipping: '/shipping' };

function docId(matches) {
  const id = matches?.[matches.length - 1]?.id;
  return META[id] ? id : 'privacy';
}

export function meta({ matches }) {
  const { appUrl } = rootFromMatches(matches);
  const id = docId(matches);
  return seo({ ...META[id], path: PATHS[id], appUrl });
}

export default function Legal() {
  const matches = useMatches();
  const id = docId(matches);
  const { settings } = useRouteLoaderData('root');
  const ctx = context(settings);
  const sections = DOCS[id](ctx);

  return (
    <div className="page grid gap-8 pt-8 md:grid-cols-12 md:pt-14">
      <header className="md:col-span-12">
        <h1 className="t-h1">{sentence(META[id].title)}</h1>
        <p className="mt-3 max-w-[60ch] text-slate">{META[id].description}</p>
      </header>

      <aside className="md:col-span-3">
        <nav aria-label="On this page" className="md:sticky md:top-[calc(var(--header-h)+32px)]">
          <h2 className="t-meta text-slate">On this page</h2>
          <ol className="mt-2 space-y-1 border-l-2 border-neel pl-4 text-[0.9375rem]">
            {sections.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="inline-block py-1 hover:underline">{s.heading}</a>
              </li>
            ))}
          </ol>
          <h2 className="t-meta mt-8 text-slate">Other policies</h2>
          <ul className="mt-2 space-y-1 text-[0.9375rem]">
            {Object.keys(META)
              .filter((k) => k !== id)
              .map((k) => (
                <li key={k}>
                  <Link to={PATHS[k]} className="link inline-block py-1">{sentence(META[k].title)}</Link>
                </li>
              ))}
          </ul>
        </nav>
      </aside>

      <article className="prose-legal md:col-span-8 md:col-start-5">
        {sections.map((s) => (
          <section key={s.id} id={s.id} aria-labelledby={`${s.id}-h`} className="scroll-mt-[calc(var(--header-h)+24px)]">
            <h2 id={`${s.id}-h`}>{s.heading}</h2>
            {s.body}
          </section>
        ))}
      </article>
    </div>
  );
}

function context(settings) {
  const s = settings?.store || {};
  // State has a default in settings; an address is only shown once the street line is filled in.
  const address = s.addressLine ? [s.addressLine, s.city, s.state, s.pincode].filter(Boolean).join(', ') : '';
  const email = s.supportEmail;
  return {
    s,
    address,
    who: s.legalName ? `${s.legalName}, which sells under the brand Parosa` : 'Parosa',
    us: s.legalName || 'Parosa',
    email,
    ship: settings?.shipping || {},
    cod: settings?.cod || {},
    returnDays: settings?.orders?.returnWindowDays ?? 0,
    mail: email ? <a href={`mailto:${email}`}>{email}</a> : <Link to="/contact">our contact page</Link>,
  };
}

function Contact({ c }) {
  return (
    <ul>
      {c.email && <li>Email: <a href={`mailto:${c.email}`}>{c.email}</a></li>}
      {c.s.supportPhone && <li>Phone: {c.s.supportPhone}</li>}
      {c.address && <li>Post: {c.s.legalName ? `${c.s.legalName}, ` : ''}{c.address}</li>}
      <li>Or use the form on our <Link to="/contact">contact page</Link>.</li>
    </ul>
  );
}

const DOCS = {
  privacy: (c) => [
    {
      id: 'who',
      heading: 'Who we are',
      body: (
        <>
          <p>
            This website is run by {c.who}{c.address ? `, ${c.address}` : ''}. In this policy, “we” and “us” mean {c.us}. We decide why and how your personal data
            is used, which makes us the Data Fiduciary under India’s Digital Personal Data Protection Act, 2023.
          </p>
          <p>This policy explains what we collect when you use this website or buy from us, why we collect it, who sees it, how long we keep it, and what you can do about it.</p>
        </>
      ),
    },
    {
      id: 'collect',
      heading: 'What we collect',
      body: (
        <>
          <ul>
            <li><strong>Who you are:</strong> your name, mobile number and email address.</li>
            <li><strong>Where to deliver:</strong> the addresses you save or use at checkout, including pincode and landmark.</li>
            <li><strong>What you buy:</strong> your cart, your orders and their history, invoices, cancellations, return requests and any photos you send with them.</li>
            <li><strong>Payments:</strong> the payment status and reference for each order. Card, UPI and bank details are entered on Razorpay’s secure page and are not stored by us.</li>
            <li><strong>Messages:</strong> what you write to us through the contact, distributor or waitlist forms, including a firm name and GSTIN if you give them.</li>
            <li><strong>Technical records:</strong> your IP address, browser and the time of requests, kept in server logs to keep the site secure and to investigate misuse.</li>
          </ul>
          <p>We do not collect more than we need for these purposes, and we do not knowingly collect data about children.</p>
        </>
      ),
    },
    {
      id: 'why',
      heading: 'Why we use it',
      body: (
        <ul>
          <li>To create your account and log you in with a one-time code.</li>
          <li>To take, pack, deliver and invoice your orders, and to tell you about their progress.</li>
          <li>To handle cancellations, refunds, returns and complaints.</li>
          <li>To answer your messages and distributor or waitlist enquiries.</li>
          <li>To prevent fraud and misuse, for example repeated undelivered cash-on-delivery orders.</li>
          <li>To meet our legal duties, such as keeping GST invoices and tax records.</li>
        </ul>
      ),
    },
    {
      id: 'basis',
      heading: 'Your consent',
      body: (
        <>
          <p>
            We use your data because you give it to us for a stated purpose: placing an order, creating an account or sending a form, where you tick a box to agree.
            Some records we must keep by law, such as invoices.
          </p>
          <p>
            You can withdraw your consent at any time by deleting your account or writing to us. Withdrawing does not undo what was lawfully done before, and
            we will still keep records the law requires us to keep.
          </p>
        </>
      ),
    },
    {
      id: 'share',
      heading: 'Who we share it with',
      body: (
        <>
          <p>We do not sell your personal data. We share only what each of these service providers needs to do its job for us:</p>
          <ul>
            <li><strong>Razorpay</strong>, to take online payments and process refunds.</li>
            <li><strong>Shiprocket and its courier partners</strong>, who receive your name, phone number and delivery address to deliver your parcel.</li>
            <li><strong>Our email provider</strong>, to send login codes, order confirmations and invoices.</li>
            <li><strong>Fast2SMS and Meta (WhatsApp Business)</strong>, to send login codes and order updates on WhatsApp.</li>
            <li><strong>Meta (Facebook and Instagram ads)</strong>, only if you allow ad-measurement cookies: the pages you visit and what you buy, and, when you place an order, your email, phone number, city, state and pincode in scrambled (hashed) form, so Meta can tell us which ads led to a sale. If you choose “No thanks”, nothing is sent.</li>
            <li><strong>Our hosting provider</strong>, whose servers store this website and its database.</li>
          </ul>
          <p>We may also disclose data when the law requires it, for example to a court, the police or a tax authority.</p>
        </>
      ),
    },
    {
      id: 'keep',
      heading: 'How long we keep it',
      body: (
        <ul>
          <li>Account details and saved addresses: for as long as your account is open.</li>
          <li>Orders and invoices: for as long as Indian tax and accounting law requires, even if you delete your account.</li>
          <li>Form messages and return photos: until the matter is closed, and then only as long as needed to resolve any dispute.</li>
          <li>Server logs: for a short period, unless needed to investigate a security problem.</li>
        </ul>
      ),
    },
    {
      id: 'rights',
      heading: 'Your rights',
      body: (
        <>
          <p>Under the DPDP Act you can:</p>
          <ul>
            <li><strong>See your data:</strong> log in and use the data download in your Account for a copy of what we hold about you.</li>
            <li><strong>Correct it:</strong> edit your name, contact details and addresses in your Account at any time.</li>
            <li><strong>Delete it:</strong> use Delete account in your Account. We erase your account and personal data, except records we must keep by law.</li>
            <li><strong>Nominate someone</strong> to act for you if you die or become unable to act, by writing to us.</li>
            <li><strong>Complain:</strong> write to our grievance officer (below). If you are not satisfied with the answer, you may complain to the Data Protection Board of India.</li>
          </ul>
          <p>If you have no account, write to us at {c.mail} and we will help.</p>
        </>
      ),
    },
    {
      id: 'cookies',
      heading: 'Cookies',
      body: (
        <p>
          The shop needs two cookies to work: one that keeps you logged in, and one that remembers a guest’s cart. We also ask once whether you allow
          ad-measurement cookies from Meta (Facebook and Instagram). They are set only if you choose “Allow”, and we remember your choice for six months. To
          change it, clear this site’s cookies in your browser and choose again. Your browser may also store the last pincode you checked, on your device only.
        </p>
      ),
    },
    {
      id: 'security',
      heading: 'Keeping it safe',
      body: (
        <p>
          The site runs over HTTPS. Logins use one-time codes rather than passwords, staff access is limited to the people who need it, and payments are handled
          by Razorpay. No system is perfectly secure; if a breach affects your data, we will tell you and the Data Protection Board as the law requires.
        </p>
      ),
    },
    {
      id: 'grievance',
      heading: 'Grievance officer',
      body: (
        <>
          {c.s.grievanceOfficerName ? (
            <p>
              {c.s.grievanceOfficerName}
              {c.s.grievanceOfficerEmail ? (
                <>
                  , <a href={`mailto:${c.s.grievanceOfficerEmail}`}>{c.s.grievanceOfficerEmail}</a>
                </>
              ) : null}
              {c.address ? <>, {c.s.legalName ? `${c.s.legalName}, ` : ''}{c.address}</> : null}.
            </p>
          ) : (
            <p>Write to {c.mail}, marked “Grievance”. </p>
          )}
          <p>We acknowledge complaints promptly and aim to resolve them within the time the law allows.</p>
        </>
      ),
    },
    {
      id: 'changes',
      heading: 'Changes to this policy',
      body: <p>If we change how we use your data, we will update this page and, for significant changes, tell you by email or WhatsApp before they take effect.</p>,
    },
  ],

  terms: (c) => [
    {
      id: 'about',
      heading: 'About these terms',
      body: (
        <p>
          This website is run by {c.who}{c.address ? `, ${c.address}` : ''}. By using it or placing an order you agree to these terms, together with our{' '}
          <Link to="/privacy">privacy policy</Link>, <Link to="/shipping">shipping policy</Link> and <Link to="/refunds">cancellations and refunds policy</Link>.
        </p>
      ),
    },
    {
      id: 'account',
      heading: 'Your account',
      body: (
        <p>
          You log in with a one-time code sent to your phone or email. Keep your contact details correct, and do not share codes with anyone; we will never ask
          you for one. You are responsible for orders placed from your account.
        </p>
      ),
    },
    {
      id: 'products',
      heading: 'Products and prices',
      body: (
        <>
          <p>
            Prices are in Indian rupees and include GST. The MRP printed on the pack is shown next to our price. Photos show the pack; the label on the pack you
            receive is the final word on ingredients, net quantity and dates.
          </p>
          <p>If a price or description is wrong because of a mistake on our side, we will tell you before dispatch and you may cancel for a full refund.</p>
        </>
      ),
    },
    {
      id: 'orders',
      heading: 'Orders',
      body: (
        <>
          <p>
            Your order is confirmed when you receive an order confirmation. We may cancel an order, with a full refund of anything paid, if an item is out of
            stock, if we cannot deliver to your pincode, or if the order appears fraudulent or abusive.
          </p>
          {c.cod.enabled && <p>We may call you to confirm a cash-on-delivery order before we pack it.</p>}
        </>
      ),
    },
    {
      id: 'payment',
      heading: 'Payment',
      body: (
        <p>
          Online payments (UPI, cards, net banking and wallets) are processed by Razorpay.
          {c.cod.enabled
            ? ` Cash on delivery is available on orders from ${rupees(c.cod.minOrderPaise)}${c.cod.maxOrderPaise ? ` to ${rupees(c.cod.maxOrderPaise)}` : ''}${c.cod.feePaise ? `, with a fee of ${rupees(c.cod.feePaise)}` : ''}, where the courier offers it.`
            : ' Cash on delivery is not offered at present.'}
        </p>
      ),
    },
    {
      id: 'delivery',
      heading: 'Delivery, cancellations and returns',
      body: (
        <p>
          How we deliver, and what it costs, is in the <Link to="/shipping">shipping policy</Link>. How to cancel, and what happens if something arrives damaged or
          wrong, is in the <Link to="/refunds">cancellations and refunds policy</Link>. Nothing in these terms takes away your rights under the Consumer Protection
          Act, 2019.
        </p>
      ),
    },
    {
      id: 'use',
      heading: 'Using this website',
      body: (
        <p>
          Do not misuse the site: no attempts to break in, overload it, scrape it, or place orders you do not intend to accept. The text, photos and the Parosa
          name and marks belong to us; please do not copy them for commercial use without permission.
        </p>
      ),
    },
    {
      id: 'liability',
      heading: 'Our responsibility',
      body: (
        <p>
          We are responsible for supplying what you ordered, as described, within a reasonable time. To the extent the law allows, our liability for any order
          is limited to the amount you paid for it. We are not responsible for delays caused by events outside our control, such as strikes, floods or courier
          network disruptions.
        </p>
      ),
    },
    {
      id: 'law',
      heading: 'Law and disputes',
      body: (
        <p>
          These terms are governed by the laws of India. Please write to us first; most problems are sorted out quickly. If a dispute cannot be resolved,
          {c.s.city ? ` the courts at ${c.s.city}${c.s.state ? `, ${c.s.state}` : ''}` : ' the courts in India'} will have jurisdiction, without affecting your right
          to approach a consumer commission.
        </p>
      ),
    },
    { id: 'contact', heading: 'Contact', body: <Contact c={c} /> },
  ],

  refunds: (c) => [
    {
      id: 'cancel',
      heading: 'Cancelling an order',
      body: (
        <>
          <p>
            You can cancel any order yourself from <Link to="/account/orders">My orders</Link> until we start packing it. You do not need to give a reason, though it
            helps us to know.
          </p>
          <p>Once an order is packed or handed to the courier it can no longer be cancelled online. Write to us at {c.mail} and we will see what can be done.</p>
        </>
      ),
    },
    {
      id: 'refund-prepaid',
      heading: 'Refunds on prepaid orders',
      body: (
        <p>
          When a prepaid order is cancelled, or a refund is approved, we refund the full amount you paid for it, including any delivery fee, to the original
          payment method. It usually reaches your account in 5 to 7 working days, depending on your bank.
        </p>
      ),
    },
    {
      id: 'refund-cod',
      heading: 'Refunds on cash-on-delivery orders',
      body: <p>For an order you paid in cash, we refund by UPI. We will ask you for a UPI ID and send the refund to it once approved.</p>,
    },
    {
      id: 'problems',
      heading: 'Damaged, wrong or expired items',
      body: (
        <>
          <p>
            If an item arrives damaged, leaking, different from what you ordered, or past its best-before date, tell us
            {c.returnDays > 0 ? ` within ${c.returnDays} day${c.returnDays === 1 ? '' : 's'} of delivery` : ' as soon as possible after delivery'}. Open the order in{' '}
            <Link to="/account/orders">My orders</Link>, choose the item and send photos of the pack and its label (and the outer box, if it was damaged).
          </p>
          <p>Once we have checked the photos we will send a replacement or refund that item, as you prefer. We may ask you to keep the item aside for the courier to collect.</p>
        </>
      ),
    },
    {
      id: 'not-returnable',
      heading: 'What we cannot take back',
      body: (
        <>
          <p>Because these are foods, we cannot accept returns of packs that have been opened, or of items you no longer want once they are delivered.</p>
          <p>This does not limit your rights under the Consumer Protection Act, 2019, if an item is defective or not as described.</p>
        </>
      ),
    },
    { id: 'contact', heading: 'Questions', body: <Contact c={c} /> },
  ],

  shipping: (c) => [
    {
      id: 'where',
      heading: 'Where we deliver',
      body: (
        <p>
          We deliver across India through Shiprocket and its courier partners, to every pincode they serve. Enter your pincode on any product page to see whether
          we deliver there, the expected delivery dates, and whether cash on delivery is available.
        </p>
      ),
    },
    {
      id: 'fees',
      heading: 'Delivery fee',
      body: (
        <p>
          {c.ship.freeShippingThresholdPaise > 0
            ? `Delivery is free on orders of ${rupees(c.ship.freeShippingThresholdPaise)} or more. Below that, the delivery fee is ${rupees(c.ship.flatFeePaise || 0)} per order.`
            : c.ship.flatFeePaise
              ? `The delivery fee is ${rupees(c.ship.flatFeePaise)} per order.`
              : 'Delivery is free.'}{' '}
          The fee is shown in your cart and at checkout before you pay.
        </p>
      ),
    },
    {
      id: 'time',
      heading: 'How long it takes',
      body: (
        <p>
          Most orders arrive {c.ship.defaultMinDays && c.ship.defaultMaxDays ? `in ${c.ship.defaultMinDays} to ${c.ship.defaultMaxDays} days` : 'within a few days'} of
          being placed. Remote areas, holidays and bad weather can add time. The expected dates for your pincode are shown on each product page and at checkout.
        </p>
      ),
    },
    {
      id: 'cod',
      heading: 'Cash on delivery',
      body: c.cod.enabled ? (
        <p>
          Cash on delivery is available on orders from {rupees(c.cod.minOrderPaise)}
          {c.cod.maxOrderPaise ? ` to ${rupees(c.cod.maxOrderPaise)}` : ''} at pincodes where the courier offers it
          {c.cod.feePaise ? `. A cash-on-delivery fee of ${rupees(c.cod.feePaise)} is added to the order` : ''}. We may call to confirm before packing.
        </p>
      ) : (
        <p>Cash on delivery is not offered at present. Please pay online with UPI, card, net banking or a wallet.</p>
      ),
    },
    {
      id: 'tracking',
      heading: 'Tracking your order',
      body: (
        <p>
          Every order is listed in <Link to="/account/orders">My orders</Link> with its status. Once it is shipped you will see the courier and a tracking link
          there, and we send updates by email and WhatsApp.
        </p>
      ),
    },
    {
      id: 'failed',
      heading: 'If delivery fails',
      body: (
        <p>
          If a parcel comes back to us because it could not be delivered, we will contact you. Prepaid orders that
          come back are refunded as described in our <Link to="/refunds">refunds policy</Link>. Repeated undelivered cash-on-delivery orders may mean cash on
          delivery is no longer offered on your account.
        </p>
      ),
    },
    {
      id: 'damaged',
      heading: 'Damaged parcels',
      body: (
        <p>
          If the outer box looks damaged or opened, please take a photo before opening it, and tell us
          {c.returnDays > 0 ? ` within ${c.returnDays} day${c.returnDays === 1 ? '' : 's'}` : ''} from <Link to="/account/orders">My orders</Link>. See{' '}
          <Link to="/refunds">damaged, wrong or expired items</Link>.
        </p>
      ),
    },
    { id: 'contact', heading: 'Questions', body: <Contact c={c} /> },
  ],
};
