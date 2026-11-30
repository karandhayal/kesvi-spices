import { useRef, useState } from 'react';
import { useOutletContext } from 'react-router';
import { CheckCircle2 } from 'lucide-react';
import { api } from '../../lib/api.js';
import { date } from '../../lib/format.js';
import { noindex } from '../../lib/seo.js';
import { useToast } from '../../components/toast.jsx';
import { ContactVerify } from '../../components/account/ContactVerify.jsx';
import { OtpInput } from '../../components/account/OtpInput.jsx';
import { BusyButton, Dialog, Notice } from '../../components/account/kit.jsx';

export const meta = () => noindex('Profile');

export default function Profile() {
  const { me, setMe, onApiError, signedOut } = useOutletContext();
  const { toast } = useToast();
  const [editing, setEditing] = useState(null); // 'name' | 'email' | 'whatsapp'
  const [deleteOpen, setDeleteOpen] = useState(false);

  if (!me) {
    return (
      <div aria-busy="true">
        <h1 className="t-h1">Profile</h1>
        <div className="mt-8 space-y-4">
          {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-14" />)}
        </div>
      </div>
    );
  }

  const done = (msg) => (user) => {
    setMe(user);
    setEditing(null);
    toast(msg);
  };

  return (
    <div>
      <h1 className="t-h1">Profile</h1>
      <p className="mt-2 text-slate">
        Customer since {date(me.createdAt)}
        {me.customerCode && (
          <>
            {' · '}Customer ID <span className="tnum font-semibold text-neel">{me.customerCode}</span>
          </>
        )}
      </p>
      {me.customerCode && <p className="t-meta mt-1 text-slate">Quote your customer ID when you call or message us.</p>}

      <dl className="mt-8 border-t border-rule">
        <Row label="Name" editing={editing === 'name'} onEdit={() => setEditing('name')} action={me.name ? 'Edit' : 'Add name'} value={me.name || <span className="text-slate">Not added</span>}>
          <NameForm me={me} onDone={done('Name saved')} onCancel={() => setEditing(null)} onApiError={onApiError} />
        </Row>
        <Row
          label="Email"
          editing={editing === 'email'}
          onEdit={() => setEditing('email')}
          action={me.email ? 'Change' : 'Add email'}
          value={me.email ? <Contact value={me.email} verified={me.emailVerified} /> : <span className="text-slate">Not added. Add one for invoices and order emails.</span>}
        >
          <ContactVerify channel="email" initialDestination="" onVerified={done('Email verified')} onCancel={() => setEditing(null)} />
        </Row>
        <Row
          label="WhatsApp number"
          editing={editing === 'whatsapp'}
          onEdit={() => setEditing('whatsapp')}
          action={me.phone ? 'Change' : 'Add number'}
          value={
            me.phone ? (
              <Contact value={me.phone.replace(/^\+91(\d{5})(\d{5})$/, '+91 $1 $2')} verified={me.phoneVerified} />
            ) : (
              <span className="text-slate">Not added. A verified number unlocks cash on delivery.</span>
            )
          }
        >
          <ContactVerify channel="whatsapp" initialDestination={me.phoneVerified ? '' : me.phone || ''} onVerified={done('WhatsApp number verified')} onCancel={() => setEditing(null)} />
        </Row>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-x-8 gap-y-2 border-b border-rule py-5 md:grid-cols-[12rem_1fr]">
          <dt className="font-semibold">Messages</dt>
          <dd className="space-y-3">
            <OptIn me={me} setMe={setMe} onApiError={onApiError} />
            <OptIn
              me={me}
              setMe={setMe}
              onApiError={onApiError}
              field="remindersOptIn"
              title="Send me reminders"
              hint="A cart you left, a pack back in stock, a review request, time to restock."
              onText="Reminders are on."
              offText="No more reminders. Order updates still come through."
            />
          </dd>
        </div>
      </dl>

      <section aria-labelledby="sec-title" className="mt-14">
        <h2 id="sec-title" className="t-h2">Devices</h2>
        <p className="mt-2 max-w-[56ch] text-slate">Lost a phone, or logged in on someone else’s computer? This logs you out everywhere, including here.</p>
        <LogoutAll onApiError={onApiError} signedOut={signedOut} />
      </section>

      <section aria-labelledby="data-title" className="mt-14">
        <h2 id="data-title" className="t-h2">Your data</h2>
        <p className="mt-2 max-w-[56ch] text-slate">A copy of your profile, addresses and orders as a JSON file.</p>
        <a href="/api/me/export" download="parosa-my-data.json" className="mt-4 inline-flex min-h-12 items-center rounded-control bg-dhundh px-5 font-semibold hover:bg-rule">
          Download my data
        </a>

        <div className="mt-12 border-t border-rule pt-8">
          <h3 className="t-h3">Delete account</h3>
          <p className="mt-2 max-w-[56ch] text-slate">
            Removes your name, contact details and saved addresses, and logs you out everywhere. This cannot be undone.
          </p>
          <BusyButton variant="dangerOutline" className="mt-4" onClick={() => setDeleteOpen(true)}>
            Delete my account
          </BusyButton>
        </div>
      </section>

      <DeleteAccount open={deleteOpen} onClose={() => setDeleteOpen(false)} me={me} signedOut={signedOut} onApiError={onApiError} />
    </div>
  );
}

function Row({ label, value, action, onEdit, editing, children }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-x-8 gap-y-2 border-b border-rule py-5 md:grid-cols-[12rem_1fr_auto] md:items-baseline">
      <dt className="font-semibold">{label}</dt>
      {editing ? (
        <dd className="md:col-span-2">{children}</dd>
      ) : (
        <>
          <dd className="min-w-0 break-words">{value}</dd>
          <dd>
            <button type="button" onClick={onEdit} className="-ml-1 min-h-11 px-1 font-semibold underline md:ml-0" aria-label={`${action}: ${label}`}>
              {action}
            </button>
          </dd>
        </>
      )}
    </div>
  );
}

function Contact({ value, verified }) {
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="tnum">{value}</span>
      {verified ? (
        <span className="t-meta inline-flex items-center gap-1 text-dhania">
          <CheckCircle2 size={16} strokeWidth={1.75} aria-hidden /> Verified
        </span>
      ) : (
        <span className="t-meta text-slate">Not verified</span>
      )}
    </span>
  );
}

function NameForm({ me, onDone, onCancel, onApiError }) {
  const [name, setName] = useState(me.name || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save(e) {
    e.preventDefault();
    if (busy) return;
    if (name.trim().length < 2) return setError('Enter at least 2 letters.');
    setBusy(true);
    try {
      const { user } = await api('/me', { method: 'PATCH', body: { name: name.trim() } });
      onDone(user);
    } catch (err) {
      if (!onApiError(err)) setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={save} noValidate>
      <label htmlFor="pname" className="sr-only">Name</label>
      <div className="flex flex-wrap gap-3">
        <input id="pname" className="input min-w-0 flex-1 basis-56" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={120} autoFocus aria-invalid={error ? true : undefined} aria-describedby={error ? 'pname-error' : undefined} />
        <BusyButton type="submit" busy={busy}>Save</BusyButton>
        <BusyButton variant="ghost" onClick={onCancel}>Cancel</BusyButton>
      </div>
      {error && <p id="pname-error" role="alert" className="field-error">{error}</p>}
    </form>
  );
}

function OptIn({
  me, setMe, onApiError, field = 'marketingOptIn', title = 'Tell me about offers and new stock', hint = 'On email and WhatsApp. Order updates come either way.',
  onText = 'You will hear about offers and new stock.', offText = 'No more offers. Order updates still come through.',
}) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  async function toggle() {
    if (busy) return;
    setBusy(true);
    try {
      const { user } = await api('/me', { method: 'PATCH', body: { [field]: !me[field] } });
      setMe(user);
      toast(user[field] ? onText : offText);
    } catch (err) {
      if (!onApiError(err)) toast(err.message, { tone: 'error' });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex items-start justify-between gap-6">
      <div id={`${field}-label`}>
        <p>{title}</p>
        <p className="t-meta text-slate">{hint}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={Boolean(me[field])}
        aria-labelledby={`${field}-label`}
        onClick={toggle}
        disabled={busy}
        className="grid h-11 shrink-0 place-items-center"
      >
        <span className={`relative block h-7 w-12 rounded-full transition-colors duration-[200ms] ${me[field] ? 'bg-neel' : 'bg-slate/45'}`}>
          <span className={`absolute left-0 top-1 h-5 w-5 rounded-full bg-chuna transition-transform duration-[200ms] ${me[field] ? 'translate-x-6' : 'translate-x-1'}`} />
        </span>
      </button>
    </div>
  );
}

function LogoutAll({ onApiError, signedOut }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  async function go() {
    if (busy) return;
    setBusy(true);
    try {
      await api('/auth/logout-all', { method: 'POST' });
      toast('Logged out on all devices.');
      await signedOut();
    } catch (err) {
      if (!onApiError(err)) toast(err.message, { tone: 'error' });
      setBusy(false);
    }
  }
  return <BusyButton variant="secondary" className="mt-4" busy={busy} onClick={go}>Log out of all devices</BusyButton>;
}

function DeleteAccount({ open, onClose, me, signedOut, onApiError }) {
  const [step, setStep] = useState('warn');
  const [channel, setChannel] = useState(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const codeRef = useRef(null);

  const close = () => {
    if (busy) return;
    setStep('warn');
    setCode('');
    setError('');
    onClose();
  };

  async function sendCode() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const r = await api('/me/delete/request', { method: 'POST' });
      setChannel(r.channel);
      setStep('code');
      requestAnimationFrame(() => codeRef.current?.focus());
    } catch (err) {
      if (!onApiError(err)) setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function confirm(e) {
    e?.preventDefault();
    if (busy || code.length !== 6) return;
    setBusy(true);
    setError('');
    try {
      await api('/me/delete', { method: 'POST', body: { code } });
      await signedOut();
    } catch (err) {
      if (!onApiError(err)) setError(err.message);
      setBusy(false);
    }
  }

  const where = channel === 'whatsapp' ? `on WhatsApp to ${me.phone}` : `to ${me.email}`;
  return (
    <Dialog open={open} onClose={close} title="Delete your account?">
      <ul className="list-disc space-y-1.5 pl-5">
        <li>Your name, email, WhatsApp number and saved addresses are removed.</li>
        <li>You are logged out on every device, and your cart is emptied.</li>
        <li>Order records stay with us without your profile, because tax law needs them.</li>
        <li>Orders that are on the way must be delivered or cancelled first.</li>
      </ul>
      {step === 'warn' ? (
        <div className="mt-6 flex flex-wrap gap-3">
          <BusyButton variant="danger" busy={busy} onClick={sendCode}>Send me a code to confirm</BusyButton>
          <BusyButton variant="ghost" onClick={close}>Keep my account</BusyButton>
        </div>
      ) : (
        <form onSubmit={confirm} noValidate className="mt-6">
          <label htmlFor="del-code" className="label">Enter the code we sent {where}</label>
          <OtpInput id="del-code" ref={codeRef} value={code} onChange={setCode} invalid={Boolean(error)} disabled={busy} />
          <div className="mt-5 flex flex-wrap gap-3">
            <BusyButton type="submit" variant="danger" busy={busy} disabled={code.length !== 6}>Delete my account</BusyButton>
            <BusyButton variant="ghost" onClick={close}>Keep my account</BusyButton>
          </div>
        </form>
      )}
      {error && <Notice tone="error" className="mt-4">{error}</Notice>}
    </Dialog>
  );
}
