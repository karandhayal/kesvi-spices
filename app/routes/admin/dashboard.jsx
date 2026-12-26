import { Link } from 'react-router';
import { noindex } from '../../lib/seo.js';
import { rupees, dateTime } from '../../lib/format.js';
import {
  useAdmin, useApi, PageHeader, Section, Loading, ErrorNote, Empty, Table, Tr, th, td, StatusBadge, PaymentBadge,
} from '../../components/admin/kit.jsx';

export const meta = () => noindex('Overview · Admin');

const QUEUES = [
  { key: 'placed', queue: 'to_confirm', label: 'To confirm', hint: 'Call or message COD buyers, then confirm.' },
  { key: 'confirmed', queue: 'to_pack', label: 'To pack', hint: 'Pick, pack and mark packed.' },
  { key: 'packed', queue: 'to_ship', label: 'To ship', hint: 'Book the courier and print the label.' },
  { key: 'transit', queue: 'in_transit', label: 'In transit', hint: 'With the courier.' },
  { key: 'rto', queue: 'problems', label: 'Coming back', hint: 'Refused or undelivered parcels.' },
];

const INTEGRATIONS = [
  { key: 'razorpay', label: 'Razorpay payments', off: 'Online payment is off; only COD works. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to the server environment.' },
  { key: 'razorpayWebhook', label: 'Razorpay webhook', off: 'Paid orders can be missed if the buyer closes the tab. In Razorpay → Webhooks, point to /api/webhooks/razorpay and put the secret in RAZORPAY_WEBHOOK_SECRET.' },
  { key: 'email', label: 'Email', off: 'Login codes and order emails are not sent. Set SMTP_HOST, SMTP_USER, SMTP_PASS and MAIL_FROM.' },
  { key: 'whatsapp', label: 'WhatsApp', off: 'WhatsApp login and updates are off. Set FAST2SMS_API_KEY, FAST2SMS_WA_PHONE_NUMBER_ID and FAST2SMS_WA_TEMPLATES.' },
  { key: 'shiprocket', label: 'Shiprocket', off: 'Ship orders by entering the courier and AWB by hand. Set SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD (an API user) to book couriers from here.' },
  { key: 'metaPixel', label: 'Meta Pixel', off: 'Facebook and Instagram ads cannot see visits or sales. Set META_PIXEL_ID from Meta Events Manager.' },
  { key: 'metaCapi', label: 'Meta Conversions API', off: 'Sales reach Meta only from the browser, so blocked or closed tabs are missed. Set META_CAPI_TOKEN from Events Manager → Settings.' },
  { key: 'shiprocketWebhook', label: 'Shiprocket tracking webhook', off: 'Tracking updates only when you press Refresh. In Shiprocket → Webhooks, point to /api/webhooks/courier-tracking with the token in SHIPROCKET_WEBHOOK_TOKEN.' },
];

const isToday = (d) => new Date(d).toDateString() === new Date().toDateString();

export default function Dashboard() {
  const { summary: s, isOwner } = useAdmin();
  const recent = useApi('/admin/orders');
  if (!s) return <Loading />;
  const counts = { ...s.queues, transit: (s.queues.shipped || 0) + (s.queues.out_for_delivery || 0) };
  const today = (recent.data?.orders || []).filter((o) => isToday(o.createdAt));
  const off = INTEGRATIONS.filter((i) => !s.integrations[i.key]);

  return (
    <>
      <PageHeader title="Overview" sub={`${s.todayOrders} ${s.todayOrders === 1 ? 'order' : 'orders'} today`} />

      <Section title="Waiting on you">
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
          {QUEUES.map((q) => {
            const n = counts[q.key] || 0;
            return (
              <li key={q.key}>
                <Link to={`/admin/orders?queue=${q.queue}`} className="block h-full rounded-control bg-dhundh p-3 hover:bg-rule focus-visible:bg-rule">
                  <span className={`tnum block text-[2rem] font-bold leading-none [font-variation-settings:'wdth'_85] ${n ? '' : 'text-slate'}`}>{n}</span>
                  <span className="mt-1.5 block font-semibold">{q.label}</span>
                  <span className="mt-0.5 block text-[0.8125rem] leading-snug text-slate">{q.hint}</span>
                </Link>
              </li>
            );
          })}
        </ul>
        <div className="mt-2 flex flex-wrap gap-2">
          <Link to="/admin/returns" className="inline-flex min-h-11 items-center gap-2 rounded-control bg-dhundh px-3 font-medium hover:bg-rule">
            <span className="tnum font-bold">{s.openReturns}</span> return {s.openReturns === 1 ? 'request' : 'requests'} to decide
          </Link>
          {(s.pendingReviews || 0) > 0 && (
            <Link to="/admin/reviews" className="inline-flex min-h-11 items-center gap-2 rounded-control bg-dhundh px-3 font-medium hover:bg-rule">
              <span className="tnum font-bold">{s.pendingReviews}</span> {s.pendingReviews === 1 ? 'review' : 'reviews'} to approve
            </Link>
          )}
          <Link to="/admin/leads?status=new" className="inline-flex min-h-11 items-center gap-2 rounded-control bg-dhundh px-3 font-medium hover:bg-rule">
            <span className="tnum font-bold">{s.newLeads}</span> new {s.newLeads === 1 ? 'lead' : 'leads'}
          </Link>
          {(s.queues.pending_payment || 0) > 0 && (
            <Link to="/admin/orders?queue=unpaid" className="inline-flex min-h-11 items-center gap-2 rounded-control px-3 font-medium text-slate hover:bg-dhundh">
              <span className="tnum font-bold">{s.queues.pending_payment}</span> checkout{s.queues.pending_payment === 1 ? '' : 's'} awaiting payment
            </Link>
          )}
        </div>
      </Section>

      <Section title="Last 30 days" className="mt-8">
        <dl className="grid grid-cols-1 gap-y-3 sm:grid-cols-3 sm:divide-x sm:divide-rule">
          {[
            ['Revenue', rupees(s.revenue30dPaise), 'Paid online or collected on delivery'],
            ['Orders', String(s.orders30d), 'Paid or delivered'],
            ['Average order', rupees(s.averageOrderPaise), 'Revenue ÷ orders'],
          ].map(([k, v, h], i) => (
            <div key={k} className={i ? 'sm:pl-5' : ''}>
              <dt className="text-[0.875rem] font-medium text-slate">{k}</dt>
              <dd className="tnum text-[1.75rem] font-bold leading-tight [font-variation-settings:'wdth'_85]">{v}</dd>
              <dd className="text-[0.8125rem] text-slate">{h}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <div className="mt-8 grid gap-8 xl:grid-cols-[1.4fr_1fr]">
        <Section title="Today's orders" actions={<Link to="/admin/orders" className="min-h-9 content-center rounded-control px-2 text-[0.875rem] font-semibold underline hover:bg-dhundh">All orders</Link>}>
          {recent.error ? <ErrorNote error={recent.error} onRetry={recent.reload} /> : recent.loading && !recent.data ? <Loading /> : today.length === 0 ? (
            <Empty>No orders yet today.</Empty>
          ) : (
            <Table label="Today's orders">
              <thead>
                <tr><th className={th}>Order</th><th className={`${th} hidden sm:table-cell`}>Customer</th><th className={th}>Status</th><th className={`${th} text-right`}>Total</th></tr>
              </thead>
              <tbody>
                {today.map((o) => (
                  <Tr key={o.id}>
                    <td className={td}>
                      <Link to={`/admin/orders/${o.orderNumber}`} className="tnum whitespace-nowrap font-semibold underline-offset-2 hover:underline">{o.orderNumber}</Link>
                      <div className="text-[0.8125rem] sm:hidden">{o.name}</div>
                      <div className="text-[0.8125rem] text-slate">{dateTime(o.createdAt)}</div>
                    </td>
                    <td className={`${td} hidden sm:table-cell`}>{o.name}<div className="text-[0.8125rem] text-slate">{o.city}</div></td>
                    <td className={td}><div className="flex flex-col items-start gap-1"><StatusBadge status={o.status} /><PaymentBadge status={o.paymentStatus} method={o.paymentMethod} /></div></td>
                    <td className={`${td} tnum text-right font-semibold`}>{rupees(o.grandTotalPaise)}</td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </Section>

        <Section title="Running low" actions={<Link to="/admin/inventory?low=1" className="min-h-9 content-center rounded-control px-2 text-[0.875rem] font-semibold underline hover:bg-dhundh">Stock</Link>}>
          {s.lowStock.length === 0 ? <Empty>Every active pack size is above its low-stock level.</Empty> : (
            <ul className="divide-y divide-rule">
              {s.lowStock.map((v) => (
                <li key={v.id} className="flex items-baseline justify-between gap-3 py-2">
                  <span className="min-w-0">
                    <span className="font-medium">{v.product}</span> <span className="text-slate">{v.label}</span>
                    <span className="block text-[0.8125rem] text-slate tnum">{v.sku}</span>
                  </span>
                  <span className={`tnum shrink-0 font-semibold ${v.available <= 0 ? 'text-mirch' : ''}`}>{v.available <= 0 ? 'Out of stock' : `${v.available} left`}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      {(s.setupWarnings.length > 0 || off.length > 0) && (
        <div className="mt-8 grid gap-8 xl:grid-cols-2">
          {s.setupWarnings.length > 0 && (
            <Section title="Finish setting up">
              <ul className="space-y-2">
                {s.setupWarnings.map((w) => (
                  <li key={w} className="flex gap-3 rounded-control bg-dhundh px-3 py-2.5">
                    <span aria-hidden className="mt-2 h-2 w-2 shrink-0 rounded-full bg-haldi" />
                    <span>{w} {isOwner && <Link to="/admin/settings" className="font-semibold underline">Open settings</Link>}</span>
                  </li>
                ))}
              </ul>
            </Section>
          )}
          <Section title="Connections">
            <ul className="divide-y divide-rule">
              {INTEGRATIONS.map((i) => {
                const on = s.integrations[i.key];
                return (
                  <li key={i.key} className="py-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-medium">{i.label}</span>
                      <span className="inline-flex items-center gap-1.5 text-[0.875rem] font-medium">
                        <span aria-hidden className={`h-2 w-2 rounded-full ${on ? 'bg-dhania' : 'bg-mirch'}`} />
                        {on ? 'Connected' : 'Not connected'}
                      </span>
                    </div>
                    {!on && <p className="mt-1 text-[0.8125rem] leading-snug text-slate">{i.off}</p>}
                  </li>
                );
              })}
            </ul>
          </Section>
        </div>
      )}
    </>
  );
}
