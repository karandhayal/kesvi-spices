import { useSearchParams } from 'react-router';
import { noindex } from '../../lib/seo.js';
import { rupees } from '../../lib/format.js';
import { useAdmin, useApi, PageHeader, Loading, ErrorNote, Section, Table, Tr, th, td } from '../../components/admin/kit.jsx';

export const meta = () => noindex('Analytics · Admin');

const RANGES = [[7, '7 days'], [30, '30 days'], [90, '90 days'], [365, '12 months']];
const pct = (x) => `${Math.round(x * 100)}%`;
const change = (now, before) => (before ? Math.round(((now - before) / before) * 100) : null);

// Sales, customers and carts from the shop's own orders. Visitor counts need an analytics tool.
export default function Analytics() {
  const { isOwner } = useAdmin();
  const [params, setParams] = useSearchParams();
  const days = Number(params.get('days') || 30);
  const { data, error, reload, loading } = useApi(isOwner ? `/admin/analytics?days=${days}` : null);
  if (!isOwner) return <><PageHeader title="Analytics" /><p>Only the owner can see analytics.</p></>;

  return (
    <>
      <PageHeader title="Analytics" sub="Orders that were paid or are cash on delivery. Cancelled and unpaid orders are left out.">
        <div className="flex gap-1" role="group" aria-label="Period">
          {RANGES.map(([d, label]) => (
            <button key={d} type="button" aria-pressed={days === d} onClick={() => setParams(d === 30 ? {} : { days: String(d) })} className={`min-h-9 rounded-control px-3 text-[0.875rem] font-medium ${days === d ? 'bg-neel text-chuna' : 'bg-dhundh hover:bg-rule'}`}>{label}</button>
          ))}
        </div>
      </PageHeader>
      {error ? <ErrorNote error={error} onRetry={reload} /> : !data ? <Loading /> : (
        <div className={`space-y-8 ${loading ? 'opacity-60' : ''}`}>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label="Revenue" value={rupees(data.revenuePaise)} delta={change(data.revenuePaise, data.previousRevenuePaise)} />
            <Kpi label="Orders" value={data.orders} delta={change(data.orders, data.previousOrders)} />
            <Kpi label="Average order" value={rupees(data.aovPaise)} />
            <Kpi label="New customers" value={data.newCustomers} note={`of ${data.buyers} ${data.buyers === 1 ? "buyer" : "buyers"}`} />
            <Kpi label="Repeat buyers" value={pct(data.repeatRate)} note="bought 2+ times ever" />
            <Kpi label="Cash on delivery" value={pct(data.codShare)} note="of orders" />
            <Kpi label="Returned by courier (RTO)" value={pct(data.rtoRate)} note="of shipped orders" bad={data.rtoRate > 0.15} />
            <Kpi label="Carts left" value={data.cartsLeft} note={`${pct(data.cartAbandonmentRate)} of carts did not order`} />
          </dl>

          <Section title="Revenue by day">
            <RevenueChart series={data.series} />
          </Section>

          <Section title="Bestsellers">
            {data.bestsellers.length === 0 ? <p className="text-slate">No sales in this period.</p> : (
              <Table label="Bestsellers by revenue">
                <thead><tr><th className={th} scope="col">Product</th><th className={`${th} text-right`} scope="col">Units</th><th className={`${th} text-right`} scope="col">Revenue</th></tr></thead>
                <tbody>
                  {data.bestsellers.map((b) => (
                    <Tr key={b.name}><td className={td}>{b.name}</td><td className={`${td} tnum text-right`}>{b.units}</td><td className={`${td} tnum text-right font-semibold`}>{rupees(b.revenuePaise)}</td></Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Section>
          <p className="text-[0.8125rem] text-slate">Visitor numbers and the share of visitors who buy need a visitor analytics tool (for example Google Analytics or Search Console); the shop does not track visitors.</p>
        </div>
      )}
    </>
  );
}

function Kpi({ label, value, delta = null, note, bad = false }) {
  return (
    <div className="rounded-control bg-dhundh p-4">
      <dt className="text-[0.8125rem] text-slate">{label}</dt>
      <dd className={`tnum mt-1 text-2xl font-bold ${bad ? 'text-mirch' : ''}`}>{value}</dd>
      {delta != null && <dd className={`text-[0.8125rem] font-semibold ${delta >= 0 ? 'text-dhania' : 'text-mirch'}`}>{delta >= 0 ? '+' : ''}{delta}% vs previous period</dd>}
      {note && <dd className="text-[0.8125rem] text-slate">{note}</dd>}
    </div>
  );
}

// Bars per day; a long period is grouped into weeks so bars stay readable.
function RevenueChart({ series }) {
  const weekly = series.length > 60;
  const groups = [];
  for (let i = 0; i < series.length; i += weekly ? 7 : 1) {
    const chunk = series.slice(i, i + (weekly ? 7 : 1));
    groups.push({ day: chunk[0].day, revenuePaise: chunk.reduce((s, d) => s + d.revenuePaise, 0), orders: chunk.reduce((s, d) => s + d.orders, 0) });
  }
  const max = Math.max(1, ...groups.map((g) => g.revenuePaise));
  const W = 720, H = 200, pad = 28, bw = (W - pad) / groups.length;
  const label = (d) => new Date(`${d}T00:00:00+05:30`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const every = Math.ceil(groups.length / 8);
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H + 24}`} className="w-full" role="img" aria-label={`Revenue by ${weekly ? 'week' : 'day'}; highest ${rupees(max)}`}>
        <line x1={pad} x2={W} y1={H} y2={H} stroke="currentColor" className="text-rule" />
        <text x={0} y={12} fontSize="11" className="fill-slate">{rupees(max)}</text>
        {groups.map((g, i) => {
          const h = (g.revenuePaise / max) * (H - 20);
          return (
            <g key={g.day}>
              <rect x={pad + i * bw + 1} y={H - h} width={Math.max(1, bw - 2)} height={h} rx="2" className="fill-neel">
                <title>{`${label(g.day)}${weekly ? ' week' : ''}: ${rupees(g.revenuePaise)}, ${g.orders} orders`}</title>
              </rect>
              {i % every === 0 && <text x={pad + i * bw + bw / 2} y={H + 16} fontSize="11" textAnchor="middle" className="fill-slate">{label(g.day)}</text>}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
