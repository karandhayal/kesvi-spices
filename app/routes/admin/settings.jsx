import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../../lib/api.js';
import { noindex } from '../../lib/seo.js';
import { rupees } from '../../lib/format.js';
import { useToast } from '../../components/toast.jsx';
import { useAdmin, useApi, useAction, PageHeader, Loading, ErrorNote, Btn, Text, Money, Select, Toggle, toPaise, fromPaise } from '../../components/admin/kit.jsx';

export const meta = () => noindex('Settings · Admin');

// kind: text | email | url | tel | money | int | bool | state | textarea
const GROUPS = [
  {
    key: 'store',
    title: 'Business details',
    intro: 'Printed on invoices and shown in the footer, contact and legal pages.',
    fields: [
      ['legalName', 'Registered business name', 'text', 'As on your GST certificate.'],
      ['brandName', 'Brand name', 'text'],
      ['gstin', 'GSTIN', 'text', '15 characters.'],
      ['fssaiLicense', 'FSSAI licence number', 'text', '14 digits.'],
      ['supportPhone', 'Support phone', 'tel'],
      ['whatsappNumber', 'WhatsApp number', 'tel', 'Shown as “Chat on WhatsApp”.'],
      ['supportEmail', 'Support email', 'email'],
      ['tagline', 'Tagline', 'text'],
      ['addressLine', 'Business / pickup address', 'textarea', null, 'full'],
      ['city', 'City', 'text'],
      ['state', 'State', 'state'],
      ['pincode', 'PIN code', 'text', 'Delivery estimates are worked out from here.'],
      ['grievanceOfficerName', 'Grievance officer', 'text', 'Required on the site by the Consumer Protection (E-Commerce) Rules.'],
      ['grievanceOfficerEmail', 'Grievance officer email', 'email'],
      ['instagramUrl', 'Instagram link', 'url'],
      ['facebookUrl', 'Facebook link', 'url'],
    ],
  },
  {
    key: 'shipping',
    title: 'Delivery',
    fields: [
      ['flatFeePaise', 'Delivery fee', 'money', 'Charged when the order is below the free-delivery amount.'],
      ['freeShippingThresholdPaise', 'Free delivery from', 'money', 'Items total. 0 means delivery is always charged.'],
      ['defaultMinDays', 'Usual delivery time: from (days)', 'int'],
      ['defaultMaxDays', 'to (days)', 'int', 'Used when the courier gives no estimate.'],
      ['pickupLocationName', 'Shiprocket pickup location name', 'text', 'Exactly as named in Shiprocket → Pickup addresses.'],
      ['packagingWeightGrams', 'Packaging weight (g)', 'int', 'Added to the packs’ weight for the courier.'],
      ['requireCourierServiceability', 'Only accept orders a courier can deliver', 'bool', 'Checks the PIN code with Shiprocket at checkout. Works only once Shiprocket is connected (SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD); until then every pincode is accepted.', 'full'],
    ],
  },
  {
    key: 'cod',
    title: 'Cash on delivery',
    intro: 'COD brings orders but costs money when parcels are refused. These rules decide who sees the COD option at checkout.',
    fields: [
      ['enabled', 'Offer cash on delivery', 'bool', null, 'full'],
      ['minOrderPaise', 'Minimum order for COD', 'money'],
      ['maxOrderPaise', 'Maximum order for COD', 'money', '0 means no upper limit.'],
      ['feePaise', 'COD fee', 'money', 'Added to the bill. 0 for no fee.'],
      ['maxOpenOrdersPerCustomer', 'Open COD orders per customer', 'int', 'Orders not yet delivered or cancelled.'],
      ['blockAfterRtoCount', 'Stop COD after this many refused parcels', 'int', 'Per customer. You can lift it on the customer’s page.'],
      ['requireAdminConfirmation', 'I confirm every COD order before packing', 'bool', 'COD orders wait in “To confirm” until you call or message the buyer.', 'full'],
    ],
  },
  {
    key: 'orders',
    title: 'Orders',
    fields: [
      ['paymentTimeoutMinutes', 'Time to finish online payment (minutes)', 'int', 'After this an unpaid order is cancelled and its stock released.'],
      ['returnWindowDays', 'Days to report a problem after delivery', 'int', '0 turns off return requests.'],
      ['autoConfirmPrepaid', 'Paid orders go straight to “To pack”', 'bool', null, 'full'],
    ],
  },
  {
    key: 'notifications',
    title: 'Messages',
    fields: [
      ['emailEnabled', 'Send order updates by email', 'bool', null, 'full'],
      ['whatsappEnabled', 'Send order updates on WhatsApp', 'bool', null, 'full'],
      ['adminAlertEmail', 'Email me new orders at', 'email', 'Leave empty to use the server’s ADMIN_ALERT_EMAIL.'],
    ],
  },
  {
    key: 'reminders',
    title: 'Reminders',
    intro: 'Sent once each, by email and WhatsApp, only to customers who have not switched reminders off. Every email has a one-click unsubscribe link.',
    fields: [
      ['cartEnabled', 'Remind customers about a cart they left', 'bool', null, 'full'],
      ['cartDelayHours', 'Wait before the cart reminder (hours)', 'int', 'Counted from the last change to the cart. Carts older than 3 days are not reminded.'],
      ['backInStockEnabled', 'Tell customers when a pack is back in stock', 'bool', 'Customers tap “Notify me” on an out-of-stock pack.', 'full'],
      ['reviewRequestEnabled', 'Ask for a review after delivery', 'bool', null, 'full'],
      ['reviewRequestDays', 'Days after delivery to ask for a review', 'int'],
      ['reorderEnabled', 'Send a reorder reminder', 'bool', 'Only for products with a reorder interval (Admin › Products › edit).', 'full'],
    ],
  },
  {
    key: 'rewards',
    title: 'Rewards',
    intro: 'Points customers earn on delivered orders and spend at checkout. Off until you switch it on. Changing the rules does not change points already earned.',
    fields: [
      ['enabled', 'Run the points programme', 'bool', null, 'full'],
      ['pointsPer100Rupees', 'Points earned per ₹100', 'int', 'On the goods after discounts, not delivery or COD fees. Given when the order is delivered.'],
      ['pointValuePaise', 'Value of one point', 'money', 'e.g. ₹1.00.'],
      ['minRedeemPoints', 'Fewest points that can be used', 'int'],
      ['maxRedeemPercent', 'Points can pay at most (% of goods)', 'int', 'Keeps a margin on every order.'],
      ['expiryDays', 'Points expire after (days)', 'int', '0 means they never expire. Oldest points are used first.'],
      ['referralEnabled', 'Refer a friend', 'bool', 'Each customer gets a link. The bonus is given when the friend’s first order is delivered.', 'full'],
      ['referrerPoints', 'Points for the customer who referred', 'int'],
      ['refereePoints', 'Points for the new customer', 'int'],
    ],
  },
  {
    key: 'organic',
    title: 'Organic atta waitlist',
    fields: [
      ['waitlistOpen', 'Waitlist open', 'bool', 'Shows the sign-up form on the Organic atta page.', 'full'],
      ['harvestLabel', 'Harvest', 'text', 'e.g. “Rabi 2027 harvest, April”.'],
      ['totalSlots', 'Total slots', 'int', 'How many families you can supply this harvest.'],
    ],
  },
];

const toInputs = (group, values) =>
  Object.fromEntries(group.fields.map(([k, , kind]) => [k, kind === 'money' ? fromPaise(values[k]) : kind === 'bool' ? Boolean(values[k]) : values[k] == null ? '' : String(values[k])]));
const toBody = (group, inputs) =>
  Object.fromEntries(group.fields.map(([k, , kind]) => [k, kind === 'money' ? toPaise(inputs[k]) ?? 0 : kind === 'int' ? (inputs[k] === '' ? null : Number(inputs[k])) : inputs[k]]));

export function codSentence(c) {
  if (!c.enabled) return 'Cash on delivery is off. Customers must pay online.';
  const min = toPaise(c.minOrderPaise) || 0;
  const max = toPaise(c.maxOrderPaise) || 0;
  const fee = toPaise(c.feePaise) || 0;
  const range = max ? `from ${rupees(min)} to ${rupees(max)}` : min ? `of ${rupees(min)} or more` : 'of any value';
  return [
    `COD is available on orders ${range}${fee ? ` with a ${rupees(fee)} fee` : ' with no extra fee'}.`,
    `A customer needs a verified phone number, can have at most ${c.maxOpenOrdersPerCustomer || '?'} open COD ${Number(c.maxOpenOrdersPerCustomer) === 1 ? 'order' : 'orders'}, and loses COD after ${c.blockAfterRtoCount || '?'} refused ${Number(c.blockAfterRtoCount) === 1 ? 'parcel' : 'parcels'}.`,
    c.requireAdminConfirmation ? 'Every COD order waits for you to confirm it.' : 'COD orders go straight to packing.',
  ].join(' ');
}

export default function Settings() {
  const { isOwner } = useAdmin();
  const { data, error, reload } = useApi(isOwner ? '/admin/settings' : null);
  const [settings, setSettings] = useState(null);
  useEffect(() => { if (data) setSettings(data.settings); }, [data]);
  if (!isOwner) return <><PageHeader title="Settings" /><p>Only the owner can change settings.</p></>;
  if (error) return <><PageHeader title="Settings" /><ErrorNote error={error} onRetry={reload} /></>;
  if (!settings) return <Loading />;
  return (
    <>
      <PageHeader title="Settings" sub="Each section saves on its own. Changes show on the shop within a minute." />
      <nav aria-label="Settings sections" className="mb-6 flex flex-wrap gap-1">
        {GROUPS.map((g) => <a key={g.key} href={`#${g.key}`} className="inline-flex min-h-9 items-center rounded-control bg-dhundh px-3 text-[0.875rem] font-medium hover:bg-rule">{g.title}</a>)}
      </nav>
      <div className="max-w-3xl space-y-12">
        {GROUPS.map((g) => (
          <GroupForm key={g.key} group={g} values={settings[g.key]} states={data.states} onSaved={(s) => setSettings(s)} />
        ))}
      </div>
    </>
  );
}

function GroupForm({ group, values, states, onSaved }) {
  const { toast } = useToast();
  const { busy, errors, run } = useAction(toast);
  const initial = useMemo(() => toInputs(group, values), [group, values]);
  const [f, setF] = useState(initial);
  const [savedAt, setSavedAt] = useState(null);
  useEffect(() => setF(initial), [initial]);
  const dirty = JSON.stringify(f) !== JSON.stringify(initial);
  const formError = errors._ || (Object.keys(errors).length && !group.fields.some(([k]) => errors[k]) ? Object.values(errors)[0] : null);

  const submit = (e) => {
    e.preventDefault();
    run('save', () => api(`/admin/settings/${group.key}`, { method: 'PUT', body: toBody(group, f) }), {
      success: `${group.title} saved.`,
      onDone: (out) => {
        setSavedAt(new Date());
        onSaved(out.settings);
      },
    }).then((out) => {
      if (!out) setTimeout(() => document.querySelector(`#${group.key} [aria-invalid="true"]`)?.focus(), 50);
    });
  };

  return (
    <section id={group.key} aria-labelledby={`${group.key}-h`} className="scroll-mt-6">
      <form onSubmit={submit} noValidate>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3 border-b border-rule pb-2">
          <h2 id={`${group.key}-h`} className="text-[1.25rem] font-semibold">{group.title}</h2>
          <span className="text-[0.875rem] text-slate" aria-live="polite">
            {dirty ? 'Unsaved changes' : savedAt ? `Saved at ${savedAt.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}` : ''}
          </span>
        </div>
        {group.intro && <p className="mb-4 max-w-[62ch] text-[0.9375rem] text-slate">{group.intro}</p>}

        {group.key === 'cod' && (
          <p className="mb-5 rounded-control bg-dhundh px-4 py-3 text-[0.9375rem] leading-relaxed" aria-live="polite">{codSentence(f)}</p>
        )}

        <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
          {group.fields.map(([k, label, kind, hint, span]) => {
            const common = { label, hint: hint || undefined, error: errors[k] };
            const cls = span === 'full' ? 'sm:col-span-2' : '';
            if (kind === 'bool') return <div key={k} className={cls}><Toggle {...common} checked={f[k]} onChange={(x) => setF({ ...f, [k]: x })} /></div>;
            if (kind === 'money') return <Money key={k} {...common} className={cls} value={f[k]} onChange={(v) => setF({ ...f, [k]: v })} />;
            if (kind === 'state') return <Select key={k} {...common} className={cls} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })}>{states.map((s) => <option key={s}>{s}</option>)}</Select>;
            return (
              <Text
                key={k}
                {...common}
                className={kind === 'textarea' ? 'sm:col-span-2' : cls}
                rows={kind === 'textarea' ? 2 : undefined}
                type={kind === 'int' || kind === 'textarea' ? undefined : kind}
                inputMode={kind === 'int' ? 'numeric' : undefined}
                lang={k === 'tagline' ? 'hi' : undefined}
                value={f[k]}
                onChange={(e) => setF({ ...f, [k]: kind === 'int' ? e.target.value.replace(/\D/g, '') : e.target.value })}
              />
            );
          })}
        </div>
        {group.key === 'cod' && <p className="mt-3 text-[0.875rem] text-slate">Block COD for one person from their <Link to="/admin/customers" className="underline">customer page</Link>.</p>}
        {formError && <p className="field-error mt-3" role="alert">{formError}</p>}
        <div className="mt-5 flex items-center gap-3">
          <Btn type="submit" tone="primary" busy={busy === 'save'} disabled={!dirty}>Save {group.title.toLowerCase()}</Btn>
          {dirty && <Btn tone="ghost" onClick={() => setF(initial)}>Undo changes</Btn>}
        </div>
      </form>
    </section>
  );
}
