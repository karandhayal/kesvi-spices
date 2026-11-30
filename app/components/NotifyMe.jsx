import { useState } from 'react';
import { Bell } from 'lucide-react';
import { api } from '../lib/api.js';
import { Button } from './ui.jsx';

// "Tell me when it's back": logged-in customers in one tap, guests leave an email.
export function NotifyMe({ variant, productName, user }) {
  const [email, setEmail] = useState('');
  const [state, setState] = useState('idle'); // idle | busy | done | error
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    setState('busy');
    setError('');
    try {
      await api('/stock-alerts', { method: 'POST', body: { variantId: variant.id, ...(user ? {} : { email: email.trim() }) } });
      setState('done');
    } catch (err) {
      setError(err.fields?.email || err.message);
      setState('error');
    }
  }

  if (state === 'done') {
    return <p className="mt-4 rounded-control bg-dhundh p-4" role="status">Done. We will {user ? 'message you' : `email ${email}`} once {productName} {variant.label} is back in stock.</p>;
  }
  return (
    <form onSubmit={submit} className="mt-4 rounded-control bg-dhundh p-4" noValidate>
      <p className="flex items-center gap-2 font-semibold"><Bell size={18} strokeWidth={1.75} aria-hidden /> Get a message when it is back</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {!user && (
          <>
            <label htmlFor="notify-email" className="sr-only">Your email</label>
            <input id="notify-email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className="input min-w-0 flex-1 bg-chuna" />
          </>
        )}
        <Button type="submit" busy={state === 'busy'} variant="secondary">Notify me</Button>
      </div>
      {error && <p className="field-error mt-2" role="alert">{error}</p>}
    </form>
  );
}
