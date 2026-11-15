import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router';
import { api } from '../../lib/api.js';
import { noindex } from '../../lib/seo.js';
import { useToast } from '../../components/toast.jsx';
import { AddressForm, AddressLines } from '../../components/account/AddressForm.jsx';
import { BusyButton, Dialog, Notice } from '../../components/account/kit.jsx';

export const meta = () => noindex('Addresses');

const TYPE = { home: 'Home', work: 'Work', other: 'Other' };

export default function Addresses() {
  const { me, onApiError } = useOutletContext();
  const { toast } = useToast();
  const [list, setList] = useState(null);
  const [states, setStates] = useState([]);
  const [error, setError] = useState('');
  const [form, setForm] = useState(null); // null | 'new' | address
  const [toDelete, setToDelete] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const load = () =>
    api('/me/addresses')
      .then((r) => {
        setList(r.addresses);
        setStates(r.states);
      })
      .catch((err) => !onApiError(err) && setError(err.message));

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function makeDefault(a) {
    setBusyId(a.id);
    try {
      await api(`/me/addresses/${a.id}/default`, { method: 'POST' });
      await load();
      toast('Default address changed');
    } catch (err) {
      if (!onApiError(err)) toast(err.message, { tone: 'error' });
    } finally {
      setBusyId(null);
    }
  }

  async function remove() {
    const a = toDelete;
    setBusyId(a.id);
    try {
      await api(`/me/addresses/${a.id}`, { method: 'DELETE' });
      setToDelete(null);
      await load();
      toast('Address deleted');
    } catch (err) {
      if (!onApiError(err)) toast(err.message, { tone: 'error' });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="t-h1">Addresses</h1>
        {list?.length > 0 && !form && (
          <BusyButton variant="secondary" onClick={() => setForm('new')}>Add an address</BusyButton>
        )}
      </div>
      {error && <Notice tone="error" className="mt-6">{error}</Notice>}

      {form && (
        <section aria-labelledby="addr-form-title" className="mt-8 border-y border-rule py-8">
          <h2 id="addr-form-title" className="t-h3 mb-6">{form === 'new' ? 'New address' : 'Edit address'}</h2>
          <AddressForm
            address={form === 'new' ? null : form}
            states={states}
            defaults={{ fullName: me?.name || '', phone: me?.phone || '' }}
            onSaved={() => {
              toast(form === 'new' ? 'Address saved' : 'Address updated');
              setForm(null);
              load();
            }}
            onCancel={() => setForm(null)}
          />
        </section>
      )}

      {!list && !error ? (
        <div className="mt-8 grid gap-4 sm:grid-cols-2" aria-busy="true">
          <div className="skeleton h-44" />
          <div className="skeleton h-44" />
        </div>
      ) : list?.length === 0 && !form ? (
        <div className="mt-8 bg-dhundh px-6 py-10">
          <p className="t-h3">No saved addresses yet</p>
          <p className="mt-2 max-w-[48ch] text-slate">Save your home or shop address once and checkout becomes a few taps.</p>
          <BusyButton className="mt-6" onClick={() => setForm('new')}>Add an address</BusyButton>
        </div>
      ) : (
        <ul className="mt-8 grid gap-4 sm:grid-cols-2">
          {list?.map((a) => (
            <li key={a.id} className="flex flex-col bg-dhundh px-5 py-5">
              <p className="t-meta mb-2 flex items-center gap-2 text-slate">
                {TYPE[a.type] || 'Home'}
                {a.isDefault && <span className="rounded-control bg-neel px-2 py-0.5 text-chuna">Default</span>}
              </p>
              <AddressLines a={a} />
              <div className="mt-auto flex flex-wrap gap-x-4 pt-4">
                <button type="button" className="min-h-11 font-semibold underline" onClick={() => setForm(a)} aria-label={`Edit ${a.line1}`}>Edit</button>
                {!a.isDefault && (
                  <button type="button" className="min-h-11 font-semibold underline disabled:opacity-50" disabled={busyId === a.id} onClick={() => makeDefault(a)} aria-label={`Set ${a.line1} as default`}>
                    Set as default
                  </button>
                )}
                <button type="button" className="min-h-11 font-semibold text-mirch underline" onClick={() => setToDelete(a)} aria-label={`Delete ${a.line1}`}>Delete</button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={Boolean(toDelete)} onClose={() => setToDelete(null)} title="Delete this address?">
        {toDelete && <AddressLines a={toDelete} className="text-slate" />}
        <p className="mt-4">Orders already placed to this address are not affected.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <BusyButton variant="danger" busy={busyId === toDelete?.id} onClick={remove}>Delete address</BusyButton>
          <BusyButton variant="ghost" onClick={() => setToDelete(null)}>Keep it</BusyButton>
        </div>
      </Dialog>
    </div>
  );
}
