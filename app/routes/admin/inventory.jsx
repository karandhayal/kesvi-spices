import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Search } from 'lucide-react';
import { api } from '../../lib/api.js';
import { noindex } from '../../lib/seo.js';
import { dateTime } from '../../lib/format.js';
import { useToast } from '../../components/toast.jsx';
import {
  useApi, useAction, PageHeader, Loading, ErrorNote, Empty, Table, Tr, th, td, Btn, Dialog, Text, Select, Badge, inputCls, Check2,
} from '../../components/admin/kit.jsx';

export const meta = () => noindex('Stock · Admin');

const REASONS = [
  ['restock', 'Restock (new stock arrived)'],
  ['count', 'Stock count correction'],
  ['damaged', 'Damaged / expired, written off'],
  ['adjustment', 'Other adjustment'],
];
const MOVE_REASON = { restock: 'Restock', count: 'Count', damaged: 'Damaged', adjustment: 'Adjustment', order: 'Order placed', release: 'Released', cancel: 'Order cancelled', ship: 'Shipped', payment_expired: 'Payment not completed', return: 'Return', rto: 'Came back' };

export default function Inventory() {
  const [params, setParams] = useSearchParams();
  const { data, error, reload } = useApi('/admin/inventory');
  const [q, setQ] = useState('');
  const low = params.get('low') === '1';
  const [adjust, setAdjust] = useState(null);
  const [moves, setMoves] = useState(null);

  if (error) return <><PageHeader title="Stock" /><ErrorNote error={error} onRetry={reload} /></>;
  if (!data) return <Loading />;
  const needle = q.trim().toLowerCase();
  const rows = data.variants.filter((v) => (!low || (v.isActive && v.available <= v.lowStockThreshold)) && (!needle || `${v.sku} ${v.product} ${v.label}`.toLowerCase().includes(needle)));
  const lowCount = data.variants.filter((v) => v.isActive && v.available <= v.lowStockThreshold).length;

  return (
    <>
      <PageHeader title="Stock" sub={`${data.variants.length} pack sizes · ${lowCount} running low`}>
        <div className="relative w-full sm:w-64">
          <label htmlFor="inv-q" className="sr-only">Filter by SKU or product</label>
          <Search size={18} strokeWidth={1.75} aria-hidden className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate" />
          <input id="inv-q" type="search" className={`${inputCls} pl-9`} placeholder="SKU or product" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </PageHeader>
      <div className="mb-3">
        <Check2 label="Only running low" checked={low} onChange={(x) => setParams(x ? { low: '1' } : {})} />
      </div>
      <p className="mb-3 text-[0.875rem] text-slate">Reserved = in open orders not yet shipped. Available = on hand − reserved; that is what the shop can sell.</p>
      {rows.length === 0 ? <Empty>{low ? 'Nothing is running low.' : 'No pack sizes match.'}</Empty> : (
        <Table label="Stock by pack size">
          <thead>
            <tr>
              <th className={th} scope="col">Product</th>
              <th className={`${th} hidden sm:table-cell`} scope="col">SKU</th>
              <th className={`${th} text-right`} scope="col">On hand</th>
              <th className={`${th} text-right`} scope="col">Reserved</th>
              <th className={`${th} text-right`} scope="col">Available</th>
              <th className={th} scope="col"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((v) => {
              const isLow = v.isActive && v.available <= v.lowStockThreshold;
              return (
                <Tr key={v.id}>
                  <td className={td}>
                    <span className="font-medium">{v.product}</span> <span className="text-slate">{v.label}</span>
                    <div className="tnum text-[0.8125rem] text-slate sm:hidden">{v.sku}</div>
                    {(!v.isActive || !v.productActive) && <Badge className="mt-1">Not on sale</Badge>}
                  </td>
                  <td className={`${td} tnum hidden text-[0.875rem] sm:table-cell`}>{v.sku}</td>
                  <td className={`${td} tnum text-right`}>{v.onHand}</td>
                  <td className={`${td} tnum text-right text-slate`}>{v.reserved}</td>
                  <td className={`${td} tnum text-right`}>
                    <span className={isLow ? 'font-bold text-mirch' : 'font-semibold'}>{v.available}</span>
                    {isLow && <span className="block text-[0.75rem] text-mirch">alert at {v.lowStockThreshold}</span>}
                  </td>
                  <td className={`${td} whitespace-nowrap text-right`}>
                    <Btn size="sm" onClick={() => setAdjust(v)} aria-label={`Adjust stock for ${v.product} ${v.label}`}>Adjust</Btn>
                    <Btn size="sm" tone="ghost" onClick={() => setMoves(v)} aria-label={`History for ${v.product} ${v.label}`}>History</Btn>
                  </td>
                </Tr>
              );
            })}
          </tbody>
        </Table>
      )}
      <AdjustDialog variant={adjust} onClose={() => setAdjust(null)} onDone={reload} />
      <Movements variant={moves} onClose={() => setMoves(null)} />
    </>
  );
}

function AdjustDialog({ variant, onClose, onDone }) {
  const { toast } = useToast();
  const { busy, errors, run } = useAction(toast);
  const [dir, setDir] = useState('add');
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState('restock');
  const [note, setNote] = useState('');
  useEffect(() => {
    if (variant) { setDir('add'); setQty(''); setReason('restock'); setNote(''); }
  }, [variant]);
  if (!variant) return <Dialog open={false} onClose={onClose} title="" />;
  const n = Number(qty) || 0;
  const delta = dir === 'add' ? n : -n;
  const after = variant.onHand + delta;
  return (
    <Dialog
      open={Boolean(variant)}
      onClose={onClose}
      title={`${variant.product} ${variant.label}`}
      footer={<><Btn tone="ghost" onClick={onClose}>Cancel</Btn><Btn type="submit" form="adjust-form" tone="primary" busy={busy === 'adj'} disabled={!n}>Save</Btn></>}
    >
      <form
        id="adjust-form"
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          run('adj', () => api(`/admin/inventory/${variant.id}/adjust`, { method: 'POST', body: { delta, reason, ...(note ? { note } : {}) } }), {
            success: `${variant.sku}: ${delta > 0 ? '+' : ''}${delta}. Now ${after} on hand.`,
            onDone: () => { onClose(); onDone(); },
          });
        }}
      >
        <p className="tnum text-[0.9375rem] text-slate">{variant.sku} · {variant.onHand} on hand · {variant.reserved} reserved</p>
        <fieldset>
          <legend className="label">Change</legend>
          <div className="flex gap-2">
            {[['add', 'Add'], ['remove', 'Remove']].map(([v, l]) => (
              <label key={v} className={`flex min-h-11 flex-1 cursor-pointer items-center gap-2 rounded-control px-3 ring-1 ring-inset ${dir === v ? 'bg-dhundh font-semibold ring-neel' : 'ring-rule'}`}>
                <input type="radio" name="dir" checked={dir === v} onChange={() => { setDir(v); if (v === 'remove' && reason === 'restock') setReason('damaged'); if (v === 'add' && reason === 'damaged') setReason('restock'); }} className="accent-[var(--color-neel)]" /> {l}
              </label>
            ))}
          </div>
        </fieldset>
        <Text label="Units" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ''))} error={errors.delta} hint={n ? `On hand becomes ${after}${after < variant.reserved ? ` — below the ${variant.reserved} reserved, not allowed` : ''}.` : undefined} data-autofocus />
        <Select label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} error={errors.reason}>
          {REASONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </Select>
        <Text label="Note (optional)" placeholder="e.g. Batch 24-11, invoice 2231" value={note} maxLength={255} onChange={(e) => setNote(e.target.value)} error={errors.note} />
      </form>
    </Dialog>
  );
}

function Movements({ variant, onClose }) {
  const { data, error, loading } = useApi(variant ? `/admin/inventory/${variant.id}/movements` : null);
  return (
    <Dialog open={Boolean(variant)} onClose={onClose} side title={variant ? `${variant.product} ${variant.label}` : ''}>
      {variant && <p className="tnum mb-3 text-[0.875rem] text-slate">{variant.sku} · last 100 changes</p>}
      {error ? <ErrorNote error={error} /> : loading || !data ? <Loading /> : data.movements.length === 0 ? <Empty>No stock changes yet.</Empty> : (
        <Table label="Stock movements">
          <thead><tr><th className={th}>When</th><th className={th}>What</th><th className={`${th} text-right`}>On hand</th><th className={`${th} text-right`}>Reserved</th></tr></thead>
          <tbody>
            {data.movements.map((m, i) => (
              <Tr key={i}>
                <td className={`${td} tnum whitespace-nowrap text-[0.875rem]`}>{dateTime(m.at)}</td>
                <td className={`${td} text-[0.875rem]`}>
                  {MOVE_REASON[m.reason] || m.reason}
                  {m.ref && <span className="tnum block text-[0.8125rem] text-slate">{m.ref}</span>}
                  {m.note && <span className="block text-[0.8125rem] text-slate">{m.note}</span>}
                </td>
                <td className={`${td} tnum text-right ${m.deltaOnHand < 0 ? 'text-mirch' : ''}`}>{m.deltaOnHand ? (m.deltaOnHand > 0 ? `+${m.deltaOnHand}` : m.deltaOnHand) : '—'}</td>
                <td className={`${td} tnum text-right text-slate`}>{m.deltaReserved ? (m.deltaReserved > 0 ? `+${m.deltaReserved}` : m.deltaReserved) : '—'}</td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
    </Dialog>
  );
}
