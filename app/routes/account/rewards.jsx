import { useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router';
import { Copy, Gift } from 'lucide-react';
import { api } from '../../lib/api.js';
import { noindex } from '../../lib/seo.js';
import { date, rupees } from '../../lib/format.js';
import { useToast } from '../../components/toast.jsx';

export const meta = () => noindex('Rewards');

const KIND = { earn: 'Earned', redeem: 'Used', reverse_redeem: 'Given back', reverse_earn: 'Taken back', referral: 'Referral', adjust: 'Adjusted', expire: 'Expired' };

export default function Rewards() {
  const { onApiError } = useOutletContext();
  const { toast } = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/me/rewards').then(setData).catch((err) => !onApiError(err) && setError(err.message));
  }, [onApiError]);

  if (error) return <p className="field-error" role="alert">{error}</p>;
  if (!data) return <div className="skeleton h-40" aria-busy="true" />;
  if (!data.enabled) {
    return (
      <div>
        <h1 className="t-h1">Rewards</h1>
        <p className="mt-3 text-slate">Our points programme is not running right now.</p>
      </div>
    );
  }
  const r = data.rules;
  const link = typeof window !== 'undefined' ? `${window.location.origin}/?ref=${data.referralCode}` : '';
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      toast('Link copied');
    } catch {
      toast('Copy the link from the box', { tone: 'error' });
    }
  }

  return (
    <div>
      <h1 className="t-h1">Rewards</h1>
      <div className="mt-6 flex flex-wrap items-end gap-x-8 gap-y-2 rounded-control bg-dhundh p-6">
        <p>
          <span className="t-price block text-5xl leading-none">{data.balance}</span>
          <span className="t-meta text-slate">points · worth {rupees(data.balance * r.pointValuePaise)}</span>
        </p>
        <p className="t-meta max-w-[46ch] text-slate">
          Earn {r.pointsPer100Rupees} {r.pointsPer100Rupees === 1 ? 'point' : 'points'} for every ₹100 when your order is delivered. Use {r.minRedeemPoints}+ points at checkout to pay up to {r.maxRedeemPercent}% of your items.
          {r.expiryDays ? ` Points last ${r.expiryDays} days; the oldest are used first.` : ''}
        </p>
      </div>

      {r.referralEnabled && (
        <section aria-labelledby="ref-title" className="mt-10">
          <h2 id="ref-title" className="t-h3 flex items-center gap-2"><Gift size={20} strokeWidth={1.75} aria-hidden /> Refer a friend</h2>
          <p className="mt-2 max-w-[60ch] text-slate">
            Share your link. When a friend joins through it and their first order is delivered, {r.referrerPoints ? `you get ${r.referrerPoints} points` : 'you both benefit'}{r.refereePoints ? ` and they get ${r.refereePoints} points` : ''}.
          </p>
          <div className="mt-3 flex max-w-xl gap-2">
            <label htmlFor="ref-link" className="sr-only">Your referral link</label>
            <input id="ref-link" readOnly value={link} onFocus={(e) => e.target.select()} className="input flex-1 font-mono text-[0.9375rem]" />
            <button type="button" onClick={copy} className="inline-flex min-h-12 items-center gap-2 rounded-control bg-neel px-4 font-semibold text-chuna hover:bg-neel-soft"><Copy size={18} aria-hidden /> Copy</button>
          </div>
          <p className="t-meta mt-2 text-slate">Your code: <span className="font-mono font-semibold text-neel">{data.referralCode}</span></p>
        </section>
      )}

      <section aria-labelledby="hist-title" className="mt-10">
        <h2 id="hist-title" className="t-h3">History</h2>
        {data.history.length === 0 ? (
          <p className="mt-2 text-slate">No points yet. <Link to="/products" className="link font-semibold text-neel">Start shopping</Link>.</p>
        ) : (
          <ul className="mt-3 divide-y divide-rule border-y border-rule">
            {data.history.map((h) => (
              <li key={h.id} className="flex items-center justify-between gap-4 py-3">
                <span>
                  <span className="font-medium">{KIND[h.kind] || h.kind}</span>
                  {h.orderNumber ? <> · <Link to={`/account/orders/${h.orderNumber}`} className="tnum underline">{h.orderNumber}</Link></> : h.note ? <span className="text-slate"> · {h.note}</span> : null}
                  <span className="t-meta block text-slate">{date(h.createdAt)}{h.expiresAt && h.points > 0 ? ` · expires ${date(h.expiresAt)}` : ''}</span>
                </span>
                <span className={`tnum font-semibold ${h.points > 0 ? 'text-dhania' : 'text-slate'}`}>{h.points > 0 ? '+' : ''}{h.points}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
