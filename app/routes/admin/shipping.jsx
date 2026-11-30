import { useState } from 'react';
import { Link } from 'react-router';
import { noindex } from '../../lib/seo.js';
import { api } from '../../lib/api.js';
import { rupees, dateTime } from '../../lib/format.js';
import { useToast } from '../../components/toast.jsx';
import { useApi, useAction, PageHeader, Section, Loading, ErrorNote, Empty, Table, Tr, th, td, Btn, Badge, phone } from '../../components/admin/kit.jsx';

export const meta = () => noindex('Shipping · Admin');

// Parcels that need a person (failed delivery, coming back, lost) and today's handover.
export default function Shipping() {
  const { toast } = useToast();
  const ex = useApi('/admin/shipping/exceptions');
  const pk = useApi('/admin/shipping/pickups');
  const { busy, run } = useAction(toast);
  const [picked, setPicked] = useState(() => new Set());
  const shiprocket = ex.data?.shiprocket;

  const ndr = (s, action) =>
    run(`${action}-${s.id}`, () => api(`/admin/shipments/${s.id}/ndr`, { method: 'POST', body: { action } }), {
      success: action === 'return' ? 'Asked the courier to bring it back.' : 'Asked the courier to try again.',
      onDone: ex.reload,
    });

  async function manifest() {
    const ids = [...picked];
    await run('manifest', () => api('/admin/shipping/manifest', { method: 'POST', body: { shipmentIds: ids } }), {
      onDone: (r) => {
        if (r?.url) window.open(r.url, '_blank', 'noopener');
        else toast('Manifest created. Download it from the Shiprocket panel.');
        pk.reload();
      },
    });
  }

  return (
    <>
      <PageHeader title="Shipping" sub="Failed deliveries, parcels coming back, and the handover sheet for today's pickup." />
      {!shiprocket && ex.data && <p className="mb-6 rounded-control bg-dhundh p-4 text-[0.9375rem]">Shiprocket is not connected, so actions here open nothing at the courier. Add the Shiprocket settings to use them; until then, use your courier's panel.</p>}

      <Section title="Needs attention">
        {ex.error ? <ErrorNote error={ex.error} onRetry={ex.reload} /> : !ex.data ? <Loading /> : ex.data.shipments.length === 0 ? <Empty>No failed deliveries or returns. Good.</Empty> : (
          <Table label="Shipments that need attention">
            <thead><tr><th className={th} scope="col">Order</th><th className={th} scope="col">Status</th><th className={`${th} hidden md:table-cell`} scope="col">Customer</th><th className={th} scope="col"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {ex.data.shipments.map((s) => (
                <Tr key={s.id}>
                  <td className={td}>
                    {s.order && <Link to={`/admin/orders/${s.order.number}`} className="tnum font-semibold hover:underline">{s.order.number}</Link>}
                    <div className="text-[0.8125rem] text-slate">{s.courier || 'Courier'} · <span className="tnum">{s.awb}</span></div>
                    {s.order && <div className="text-[0.8125rem] text-slate">{s.order.paymentMethod === 'cod' ? 'COD' : 'Paid'} · {rupees(s.order.totalPaise)}</div>}
                  </td>
                  <td className={td}>
                    <Badge tone={s.status === 'undelivered' ? 'sarson' : 'mirch'}>{s.statusLabel}</Badge>
                    {s.lastEvent && <div className="mt-1 max-w-[28ch] text-[0.8125rem] text-slate">{s.lastEvent.description}{s.lastEvent.location ? `, ${s.lastEvent.location}` : ''} · {dateTime(s.lastEvent.at)}</div>}
                  </td>
                  <td className={`${td} hidden md:table-cell`}>
                    {s.order && <><div>{s.order.name}</div><a href={`tel:${s.order.phone}`} className="tnum text-[0.875rem] underline">{phone(s.order.phone)}</a> <span className="text-[0.8125rem] text-slate">· {s.order.city} {s.order.pincode}</span></>}
                  </td>
                  <td className={`${td} text-right`}>
                    {s.status === 'undelivered' && (
                      <div className="flex flex-wrap justify-end gap-1">
                        <Btn size="sm" tone="primary" busy={busy === `reattempt-${s.id}`} disabled={!shiprocket} onClick={() => ndr(s, 'reattempt')}>Try again</Btn>
                        <Btn size="sm" tone="danger" busy={busy === `return-${s.id}`} disabled={!shiprocket} onClick={() => ndr(s, 'return')}>Return to us</Btn>
                      </div>
                    )}
                  </td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
        <p className="mt-2 text-[0.8125rem] text-slate">Call the customer first: most failed deliveries are a wrong landmark or a phone that was off. Returned parcels are restocked when the order shows “Returned to seller”.</p>
      </Section>

      <Section title="Today's pickup">
        {pk.error ? <ErrorNote error={pk.error} onRetry={pk.reload} /> : !pk.data ? <Loading /> : pk.data.shipments.length === 0 ? <Empty>Nothing waiting for the courier.</Empty> : (
          <>
            <Table label="Shipments waiting for pickup">
              <thead><tr><th className={th} scope="col"><span className="sr-only">Select</span></th><th className={th} scope="col">Order</th><th className={th} scope="col">Courier</th><th className={th} scope="col">Label</th></tr></thead>
              <tbody>
                {pk.data.shipments.map((s) => (
                  <Tr key={s.id}>
                    <td className={td}>
                      <input type="checkbox" aria-label={`Include ${s.order?.number} in the manifest`} className="h-5 w-5 accent-neel" checked={picked.has(s.id)} onChange={(e) => setPicked((p) => { const n = new Set(p); if (e.target.checked) n.add(s.id); else n.delete(s.id); return n; })} />
                    </td>
                    <td className={td}>{s.order && <Link to={`/admin/orders/${s.order.number}`} className="tnum font-semibold hover:underline">{s.order.number}</Link>}<div className="text-[0.8125rem] text-slate">{s.order?.name}, {s.order?.city}</div></td>
                    <td className={td}>{s.courier}<div className="tnum text-[0.8125rem] text-slate">{s.awb} · {s.statusLabel}</div></td>
                    <td className={td}>{s.labelUrl ? <a href={s.labelUrl} target="_blank" rel="noreferrer" className="underline">Label</a> : '—'}{s.manifestUrl && <> · <a href={s.manifestUrl} target="_blank" rel="noreferrer" className="underline">Manifest</a></>}</td>
                  </Tr>
                ))}
              </tbody>
            </Table>
            <div className="mt-3 flex items-center gap-3">
              <Btn tone="primary" disabled={!picked.size || !shiprocket} busy={busy === 'manifest'} onClick={manifest}>Create manifest ({picked.size})</Btn>
              <span className="text-[0.8125rem] text-slate">The courier signs the manifest at pickup.</span>
            </div>
          </>
        )}
      </Section>
    </>
  );
}
