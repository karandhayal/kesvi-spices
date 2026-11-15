import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { api } from '../../lib/api.js';
import { noindex } from '../../lib/seo.js';
import { dateTime } from '../../lib/format.js';
import { useToast } from '../../components/toast.jsx';
import { useAdmin, useApi, useAction, PageHeader, TabLinks, Loading, ErrorNote, Empty, Badge, Btn, Select, Text, phone } from '../../components/admin/kit.jsx';

export const meta = () => noindex('Leads · Admin');

const TYPES = [['', 'All'], ['distributor', 'Distributors'], ['organic_waitlist', 'Organic atta waitlist'], ['contact', 'Contact form']];
const STATUSES = [['new', 'New', 'haldi'], ['contacted', 'Contacted', 'aasmani'], ['converted', 'Converted', 'dhania'], ['closed', 'Closed', 'slate']];
const TYPE_LABEL = { distributor: 'Distributor', organic_waitlist: 'Organic waitlist', contact: 'Contact' };

export default function Leads() {
  const [params, setParams] = useSearchParams();
  const { refreshSummary } = useAdmin();
  const type = params.get('type') || '';
  const status = params.get('status') || '';
  const qs = new URLSearchParams({ ...(type ? { type } : {}), ...(status ? { status } : {}) });
  const { data, error, reload } = useApi(`/admin/leads?${qs}`);
  const setQ = (p) => {
    const n = new URLSearchParams(params);
    for (const [k, v] of Object.entries(p)) (v ? n.set(k, v) : n.delete(k));
    setParams(n);
  };
  return (
    <>
      <PageHeader title="Leads">
        <div className="w-44">
          <Select label="Status" value={status} onChange={(e) => setQ({ status: e.target.value })}>
            <option value="">Any status</option>
            {STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
        </div>
      </PageHeader>
      <TabLinks label="Lead type" current={type} tabs={TYPES.map(([v, l]) => ({ value: v, label: l, to: `/admin/leads?${new URLSearchParams({ ...(v ? { type: v } : {}), ...(status ? { status } : {}) })}` }))} />
      {error ? <ErrorNote error={error} onRetry={reload} /> : !data ? <Loading /> : data.leads.length === 0 ? <Empty>No leads here.</Empty> : (
        <ul className="divide-y divide-rule border-y border-rule">
          {data.leads.map((l) => <Lead key={l.id} lead={l} onSaved={() => { reload(); refreshSummary(); }} />)}
        </ul>
      )}
    </>
  );
}

function Lead({ lead: l, onSaved }) {
  const { toast } = useToast();
  const { busy, errors, run } = useAction(toast);
  const [st, setSt] = useState(l.status);
  const [note, setNote] = useState(l.adminNote || '');
  useEffect(() => { setSt(l.status); setNote(l.adminNote || ''); }, [l.status, l.adminNote]);
  const dirty = st !== l.status || note !== (l.adminNote || '');
  const tone = STATUSES.find(([v]) => v === l.status)?.[2];
  return (
    <li className="grid gap-4 py-4 md:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{l.name}</span>
          {l.firmName && <span className="text-slate">· {l.firmName}</span>}
          <Badge tone={tone}>{STATUSES.find(([v]) => v === l.status)?.[1]}</Badge>
          <span className="text-[0.8125rem] text-slate">{TYPE_LABEL[l.type]} · {dateTime(l.at)}</span>
        </div>
        <div className="mt-1 flex flex-wrap gap-x-4 text-[0.9375rem]">
          {l.phone && <a href={`tel:${l.phone}`} className="tnum inline-flex min-h-9 items-center underline">{phone(l.phone)}</a>}
          {l.phone && <a href={`https://wa.me/${l.phone.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center underline">WhatsApp</a>}
          {l.email && <a href={`mailto:${l.email}`} className="inline-flex min-h-9 items-center underline">{l.email}</a>}
        </div>
        {(l.city || l.state || l.gstin) && <p className="text-[0.875rem] text-slate">{[l.city, l.state].filter(Boolean).join(', ')}{l.gstin && <> · GSTIN <span className="tnum">{l.gstin}</span></>}</p>}
        {l.message && <p className="mt-2 max-w-[70ch] whitespace-pre-line text-[0.9375rem]">{l.message}</p>}
      </div>
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          run('save', () => api(`/admin/leads/${l.id}`, { method: 'PATCH', body: { status: st, adminNote: note } }), { success: 'Lead updated.', onDone: onSaved });
        }}
      >
        <Select label="Status" value={st} onChange={(e) => setSt(e.target.value)} error={errors.status}>
          {STATUSES.map(([v, lbl]) => <option key={v} value={v}>{lbl}</option>)}
        </Select>
        <Text label="Note" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} error={errors.adminNote} placeholder="e.g. Spoke on 12 Nov, sending price list" />
        {dirty && <Btn type="submit" size="sm" tone="primary" busy={busy === 'save'}>Save</Btn>}
      </form>
    </li>
  );
}
