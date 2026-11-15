import { Fragment, useState } from 'react';
import { useSearchParams } from 'react-router';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { noindex } from '../../lib/seo.js';
import { dateTime } from '../../lib/format.js';
import { useAdmin, useApi, PageHeader, Loading, ErrorNote, Empty, Table, Tr, th, td, Btn } from '../../components/admin/kit.jsx';

export const meta = () => noindex('Audit log · Admin');

const Json = ({ label, value }) => (
  <div className="min-w-0">
    <p className="mb-1 text-[0.8125rem] font-semibold text-slate">{label}</p>
    <pre className="max-h-72 overflow-auto rounded-control bg-chuna p-2 text-[0.8125rem] leading-snug">{value == null ? '—' : JSON.stringify(value, null, 2)}</pre>
  </div>
);

export default function Audit() {
  const { isOwner } = useAdmin();
  const [params, setParams] = useSearchParams();
  const page = Number(params.get('page') || 1);
  const { data, error, loading, reload } = useApi(isOwner ? `/admin/audit-log?page=${page}` : null);
  const [open, setOpen] = useState(() => new Set());
  if (!isOwner) return <><PageHeader title="Audit log" /><p>Only the owner can see the audit log.</p></>;
  const toggle = (id) => setOpen((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  return (
    <>
      <PageHeader title="Audit log" sub="Every change made from this dashboard and every staff login, newest first." />
      {error ? <ErrorNote error={error} onRetry={reload} /> : !data ? <Loading /> : data.entries.length === 0 ? <Empty>Nothing on this page.</Empty> : (
        <div className={loading ? 'opacity-60' : ''}>
          <Table label="Audit log">
            <thead>
              <tr>
                <th className={th} scope="col">When</th>
                <th className={th} scope="col">Who</th>
                <th className={th} scope="col">Action</th>
                <th className={`${th} hidden sm:table-cell`} scope="col">Record</th>
                <th className={th} scope="col"><span className="sr-only">Details</span></th>
              </tr>
            </thead>
            <tbody>
              {data.entries.map((e) => {
                const has = e.before != null || e.after != null;
                const isOpen = open.has(e.id);
                return (
                  <Fragment key={e.id}>
                    <Tr>
                      <td className={`${td} tnum whitespace-nowrap text-[0.875rem]`}>{dateTime(e.at)}</td>
                      <td className={`${td} max-w-[12rem] truncate`}>{e.actor || '—'}</td>
                      <td className={`${td} font-medium`}>{e.action}<div className="text-[0.8125rem] font-normal text-slate sm:hidden">{e.entity}</div></td>
                      <td className={`${td} tnum hidden text-[0.875rem] sm:table-cell`}>{e.entity || '—'}</td>
                      <td className={`${td} text-right`}>
                        {has && (
                          <Btn size="sm" tone="ghost" aria-expanded={isOpen} aria-controls={`audit-${e.id}`} onClick={() => toggle(e.id)}>
                            {isOpen ? <ChevronDown size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />} Changes
                          </Btn>
                        )}
                      </td>
                    </Tr>
                    {has && isOpen && (
                      <tr id={`audit-${e.id}`} className="bg-dhundh">
                        <td colSpan={5} className="px-3 py-3">
                          <div className="grid gap-3 md:grid-cols-2"><Json label="Before" value={e.before} /><Json label="After" value={e.after} /></div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </Table>
          <nav aria-label="Pages" className="mt-3 flex justify-end gap-1">
            <Btn size="sm" tone="ghost" disabled={page <= 1} onClick={() => setParams(page > 2 ? { page: String(page - 1) } : {})}>Newer</Btn>
            <Btn size="sm" tone="ghost" disabled={data.entries.length < 50} onClick={() => setParams({ page: String(page + 1) })}>Older</Btn>
          </nav>
        </div>
      )}
    </>
  );
}
