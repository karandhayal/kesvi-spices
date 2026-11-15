import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { api } from '../../lib/api.js';
import { noindex } from '../../lib/seo.js';
import { useToast } from '../../components/toast.jsx';
import {
  useAdmin, useApi, useAction, PageHeader, Loading, ErrorNote, Empty, Table, Tr, th, td, Btn, Dialog, Confirm, Text, Select, Check2, Badge,
} from '../../components/admin/kit.jsx';

export const meta = () => noindex('Store finder · Admin');

const blank = { name: '', address: '', city: '', state: 'Rajasthan', pincode: '', phone: '', lat: '', lng: '', mapsUrl: '', hours: '', isActive: true };

export default function Stores() {
  const { isOwner } = useAdmin();
  const { data, error, reload } = useApi(isOwner ? '/admin/stores' : null);
  const settings = useApi(isOwner ? '/admin/settings' : null);
  const [editing, setEditing] = useState(null);
  if (!isOwner) return <><PageHeader title="Store finder" /><p>Only the owner can edit the store list.</p></>;
  return (
    <>
      <PageHeader title="Store finder" sub="Shops that stock Parosa, shown on the public Stores page.">
        <Btn tone="primary" onClick={() => setEditing({})}><Plus size={18} strokeWidth={1.75} aria-hidden /> Add store</Btn>
      </PageHeader>
      {error ? <ErrorNote error={error} onRetry={reload} /> : !data ? <Loading /> : data.stores.length === 0 ? <Empty>No stores listed yet.</Empty> : (
        <Table label="Stores">
          <thead>
            <tr>
              <th className={th} scope="col">Store</th>
              <th className={th} scope="col">City</th>
              <th className={`${th} hidden md:table-cell`} scope="col">Phone</th>
              <th className={`${th} hidden sm:table-cell`} scope="col">Shown</th>
            </tr>
          </thead>
          <tbody>
            {data.stores.map((s) => (
              <Tr key={s.id}>
                <td className={td}>
                  <button type="button" className="min-h-9 text-left font-semibold hover:underline" onClick={() => setEditing(s)}>{s.name}</button>
                  <div className="text-[0.875rem] text-slate">{s.address}</div>
                </td>
                <td className={td}>{s.city}<div className="text-[0.8125rem] text-slate">{s.state} <span className="tnum">{s.pincode}</span></div></td>
                <td className={`${td} tnum hidden md:table-cell`}>{s.phone}</td>
                <td className={`${td} hidden sm:table-cell`}>{s.isActive ? <Badge tone="dhania">Shown</Badge> : <Badge>Hidden</Badge>}</td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
      <StoreDialog store={editing} states={settings.data?.states || ['Rajasthan']} onClose={() => setEditing(null)} onDone={reload} />
    </>
  );
}

function StoreDialog({ store, states, onClose, onDone }) {
  const { toast } = useToast();
  const { busy, errors, setErrors, run } = useAction(toast);
  const [f, setF] = useState(blank);
  const [del, setDel] = useState(false);
  const isNew = !store?.id;
  useEffect(() => {
    if (!store) return;
    setErrors({});
    setDel(false);
    setF(store.id ? Object.fromEntries(Object.entries({ ...blank, ...store }).map(([k, v]) => [k, v == null ? '' : typeof v === 'number' ? String(v) : v])) : blank);
  }, [store, setErrors]);
  const b = (k) => ({ value: f[k], onChange: (e) => setF({ ...f, [k]: e.target.value }), error: errors[k] });
  const submit = (e) => {
    e.preventDefault();
    const body = {
      name: f.name, address: f.address, city: f.city, state: f.state, pincode: f.pincode || null, phone: f.phone || null,
      lat: f.lat === '' ? null : Number(f.lat), lng: f.lng === '' ? null : Number(f.lng), mapsUrl: f.mapsUrl || null, hours: f.hours || null, isActive: f.isActive,
    };
    run('save', () => api(isNew ? '/admin/stores' : `/admin/stores/${store.id}`, { method: isNew ? 'POST' : 'PUT', body }), { success: isNew ? 'Store added.' : 'Store saved.', onDone: () => { onClose(); onDone(); } });
  };
  return (
    <>
      <Dialog
        open={Boolean(store) && !del}
        onClose={onClose}
        wide
        title={isNew ? 'Add store' : store?.name}
        footer={
          <>
            {!isNew && <Btn tone="danger" className="mr-auto" onClick={() => setDel(true)}>Delete</Btn>}
            <Btn tone="ghost" onClick={onClose}>Cancel</Btn>
            <Btn type="submit" form="store-form" tone="primary" busy={busy === 'save'}>{isNew ? 'Add store' : 'Save'}</Btn>
          </>
        }
      >
        <form id="store-form" onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
          <Text label="Shop name" maxLength={120} {...b('name')} className="sm:col-span-2" />
          <Text label="Address" maxLength={300} rows={2} {...b('address')} className="sm:col-span-2" />
          <Text label="City" maxLength={80} {...b('city')} />
          <Select label="State" {...b('state')}>{states.map((s) => <option key={s}>{s}</option>)}</Select>
          <Text label="PIN code" inputMode="numeric" maxLength={6} {...b('pincode')} />
          <Text label="Phone" type="tel" maxLength={15} {...b('phone')} />
          <Text label="Opening hours" placeholder="9 am – 9 pm, closed Tuesday" maxLength={120} {...b('hours')} className="sm:col-span-2" />
          <Text label="Google Maps link" type="url" placeholder="https://maps.app.goo.gl/…" maxLength={500} {...b('mapsUrl')} className="sm:col-span-2" />
          <Text label="Latitude (optional)" inputMode="decimal" {...b('lat')} hint="e.g. 26.2389" />
          <Text label="Longitude (optional)" inputMode="decimal" {...b('lng')} hint="e.g. 73.0243" />
          <div className="sm:col-span-2"><Check2 label="Show on the Stores page" checked={f.isActive} onChange={(x) => setF({ ...f, isActive: x })} /></div>
        </form>
      </Dialog>
      <Confirm
        open={del}
        onClose={() => setDel(false)}
        title={`Delete ${store?.name}?`}
        body="It is removed from the store finder for good. To hide it for a while, untick “Show on the Stores page” instead."
        confirmLabel="Delete store"
        tone="danger"
        busy={busy === 'del'}
        onConfirm={() => run('del', () => api(`/admin/stores/${store.id}`, { method: 'DELETE' }), { success: 'Store deleted.', onDone: () => { setDel(false); onClose(); onDone(); } })}
      />
    </>
  );
}
