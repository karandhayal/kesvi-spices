import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../lib/api.js';
import { noindex } from '../lib/seo.js';

export const meta = () => noindex('Stop reminders');

// One-click stop from a reminder email. Order updates are not affected.
export default function Unsubscribe() {
  const [params] = useSearchParams();
  const [state, setState] = useState('busy');
  const [error, setError] = useState('');
  useEffect(() => {
    const t = params.get('t');
    if (!t) {
      setState('error');
      setError('This link is missing its code.');
      return;
    }
    api('/unsubscribe', { method: 'POST', body: { t } })
      .then(() => setState('done'))
      .catch((err) => {
        setError(err.message);
        setState('error');
      });
  }, [params]);
  return (
    <div className="page max-w-xl py-20">
      <h1 className="t-h1">{state === 'done' ? 'Reminders stopped' : state === 'busy' ? 'One moment…' : 'Could not stop reminders'}</h1>
      <p className="mt-4 text-slate" role="status">
        {state === 'done' && 'You will not get reminders or offers from us any more. Updates about your orders still come through.'}
        {state === 'error' && error}
      </p>
      <p className="mt-6">
        <Link to="/account" className="link font-semibold text-neel">Manage messages in your account</Link>
      </p>
    </div>
  );
}
