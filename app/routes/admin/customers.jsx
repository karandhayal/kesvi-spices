import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Search } from 'lucide-react';
import { noindex } from '../../lib/seo.js';
import { rupees, date } from '../../lib/format.js';
import { useAdmin, useApi, PageHeader, Loading, ErrorNote, Empty, Table, Tr, th, td, Badge, Btn, Pager, inputCls, phone } from '../../components/admin/kit.jsx';

export const meta = () => noindex('Customers · Admin');

export default function Customers() {
  const { isOwner } = useAdmin();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const segment = params.get('segment') || 'all';
  const page = Number(params.get('page') || 1);
  const [text, setText] = useState(q);
  useEffect(() => setText(q), [q]);
  const qs = new URLSearchParams({ ...(q ? { q } : {}), ...(segment !== 'all' ? { segment } : {}), ...(page > 1 ? { page: String(page) } : {}) });
  const go = (next) => setParams(Object.fromEntries(Object.entries({ q, segment: segment === 'all' ? '' : segment, ...next }).filter(([, v]) => v)));
  const { data, error, loading, reload } = useApi(isOwner ? `/admin/customers?${qs}` : null);
  if (!isOwner) return <><PageHeader title="Customers" /><p>Only the owner can see customer records.</p></>;
  return (
    <>
      <PageHeader title="Customers" sub={data ? `${data.total} ${q || segment !== "all" ? "found" : data.total === 1 ? "account" : "accounts"}` : null}>
        <form role="search" className="flex w-full gap-2 sm:w-auto" onSubmit={(e) => { e.preventDefault(); go({ q: text.trim(), page: '' }); }}>
          <label htmlFor="cust-q" className="sr-only">Search customers</label>
          <div className="relative flex-1 sm:w-72">
            <Search size={18} strokeWidth={1.75} aria-hidden className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate" />
            <input id="cust-q" type="search" className={`${inputCls} pl-9`} placeholder="Name, email, phone or PC- ID" value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <Btn type="submit">Search</Btn>
        </form>
      </PageHeader>
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <span className="sr-only">Segment</span>
        {Object.entries(data?.segments || { all: 'All customers' }).map(([k, label]) => (
          <button key={k} type="button" onClick={() => go({ segment: k === 'all' ? '' : k, page: '' })} aria-pressed={segment === k} className={`inline-flex min-h-9 items-center rounded-control px-3 text-[0.875rem] font-medium ${segment === k ? 'bg-neel text-chuna' : 'bg-dhundh hover:bg-rule'}`}>{label}</button>
        ))}
        <a href={`/api/admin/customers?${new URLSearchParams({ ...(q ? { q } : {}), segment, format: 'csv' })}`} className="ml-auto inline-flex min-h-9 items-center rounded-control px-3 text-[0.875rem] font-semibold underline" download>Download CSV</a>
      </div>
      {error ? <ErrorNote error={error} onRetry={reload} /> : !data ? <Loading /> : data.customers.length === 0 ? <Empty>{q || segment !== 'all' ? 'No customers match.' : 'No customers yet.'}</Empty> : (
        <div className={loading ? 'opacity-60' : ''}>
          <Table label="Customers">
            <thead>
              <tr>
                <th className={th} scope="col">Customer</th>
                <th className={`${th} hidden md:table-cell`} scope="col">Contact</th>
                <th className={`${th} text-right`} scope="col">Orders</th>
                <th className={`${th} text-right`} scope="col">Spent</th>
                <th className={`${th} hidden lg:table-cell`} scope="col">Last order</th>
                <th className={`${th} hidden sm:table-cell`} scope="col">Since</th>
              </tr>
            </thead>
            <tbody>
              {data.customers.map((c) => (
                <Tr key={c.id} className="cursor-pointer" onClick={(e) => { if (!e.target.closest('a')) navigate(`/admin/customers/${c.id}`); }}>
                  <td className={td}>
                    <Link to={`/admin/customers/${c.id}`} className="font-semibold hover:underline">{c.name || c.email || phone(c.phone)}</Link>
                    <span className="tnum ml-2 text-[0.8125rem] text-slate">{c.customerCode}</span>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {c.status === 'blocked' && <Badge tone="mirch">Blocked</Badge>}
                      {c.codBlocked && <Badge tone="mirch">No COD</Badge>}
                      {c.rtoCount > 0 && <Badge tone="mirch">{c.rtoCount} returned</Badge>}
                    </div>
                  </td>
                  <td className={`${td} hidden text-[0.875rem] md:table-cell`}>
                    {c.email && <div className="truncate">{c.email}</div>}
                    {c.phone && <div className="tnum text-slate">{phone(c.phone)}</div>}
                  </td>
                  <td className={`${td} tnum text-right`}>{c.orders}</td>
                  <td className={`${td} tnum text-right font-semibold`}>{rupees(c.spentPaise)}</td>
                  <td className={`${td} hidden whitespace-nowrap text-[0.875rem] text-slate lg:table-cell`}>{c.lastOrderAt ? date(c.lastOrderAt) : '—'}</td>
                  <td className={`${td} hidden whitespace-nowrap text-[0.875rem] text-slate sm:table-cell`}>{date(c.createdAt)}</td>
                </Tr>
              ))}
            </tbody>
          </Table>
          <Pager page={data.page} total={data.total} pageSize={30} onPage={(p) => go({ page: p > 1 ? String(p) : '' })} />
        </div>
      )}
    </>
  );
}
