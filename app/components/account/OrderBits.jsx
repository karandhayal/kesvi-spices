// Order display pieces shared by the order-placed page, My orders and the order detail.
import { Check } from 'lucide-react';
import { rupees, dateTime } from '../../lib/format.js';
import { Thumb, arriving } from './kit.jsx';

export function statusTone(status) {
  if (status === 'delivered') return 'text-dhania';
  if (status === 'pending_payment') return 'text-mirch';
  if (['cancelled', 'payment_failed', 'rto', 'rto_received'].includes(status)) return 'text-slate';
  return 'text-neel';
}

/** "Arriving Thu, 23 Jan" / "Delivered 12 Nov" / status label. */
export function deliveryLine(o) {
  if (o.status === 'delivered') return `Delivered ${arriving(o.deliveredAt)}`;
  if (['placed', 'confirmed', 'packed', 'shipped', 'out_for_delivery'].includes(o.status) && o.expectedDeliveryDate) {
    return o.status === 'out_for_delivery' ? 'Arriving today' : `Arriving by ${arriving(o.expectedDeliveryDate)}`;
  }
  return null;
}

/** Amazon-style progress: horizontal from md up, vertical on phones. */
export function Tracker({ milestones }) {
  if (!milestones?.length) return null;
  const reached = milestones.reduce((last, m, i) => (m.at ? i : last), -1);
  return (
    <ol className="relative grid gap-0 md:grid-cols-6" aria-label="Order progress">
      {milestones.map((m, i) => {
        const done = i <= reached;
        const current = i === reached;
        return (
          <li key={m.key} className="relative flex gap-4 pb-6 last:pb-0 md:block md:pb-0" aria-current={current ? 'step' : undefined}>
            {/* connector */}
            {i < milestones.length - 1 && (
              <span
                aria-hidden
                className={`absolute left-[11px] top-6 h-[calc(100%-24px)] w-0.5 md:left-6 md:top-[11px] md:h-0.5 md:w-[calc(100%-24px)] ${i < reached ? 'bg-neel' : 'bg-rule'}`}
              />
            )}
            <span
              aria-hidden
              className={`relative z-10 grid h-6 w-6 shrink-0 place-items-center rounded-full ${done ? 'bg-neel text-chuna' : 'bg-chuna ring-2 ring-inset ring-rule'} ${current ? 'outline outline-4 outline-neel/15' : ''}`}
            >
              {done && <Check size={14} strokeWidth={2.5} />}
            </span>
            <div className="md:mt-3 md:pr-3">
              <p className={`font-semibold leading-tight ${done ? '' : 'text-slate'}`}>
                {m.label}
                <span className="sr-only">{done ? ', done' : ', not yet'}</span>
              </p>
              {m.at && <p className="t-meta tnum mt-0.5 text-slate">{dateTime(m.at)}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Courier scans, newest first. */
export function ShipmentEvents({ events }) {
  if (!events?.length) return null;
  return (
    <ol className="relative mt-2">
      {events.map((e, i) => (
        <li key={`${e.at}-${i}`} className="relative grid grid-cols-[16px_1fr] gap-x-4 pb-5 last:pb-0">
          {i < events.length - 1 && <span aria-hidden className="absolute left-[7px] top-4 h-full w-px bg-rule" />}
          <span aria-hidden className={`relative mt-1.5 h-[15px] w-[15px] rounded-full ${i === 0 ? 'bg-neel' : 'bg-chuna ring-2 ring-inset ring-rule'}`} />
          <div>
            <p className={i === 0 ? 'font-semibold' : ''}>{e.description || e.status}</p>
            <p className="t-meta tnum text-slate">
              {dateTime(e.at)}
              {e.location ? ` · ${e.location}` : ''}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function OrderItems({ items, showPrices = true, size = 72 }) {
  return (
    <ul className="divide-y divide-dhundh">
      {items.map((it) => (
        <li key={it.id || `${it.name}-${it.variantLabel}`} className="flex items-center gap-4 py-3">
          <Thumb imagePath={it.imagePath} color={it.color} size={size} />
          <div className="min-w-0 flex-1">
            <p className="font-semibold leading-snug">{it.name}</p>
            <p className="t-meta tnum text-slate">
              {it.variantLabel} · Qty {it.quantity}
              {showPrices && it.quantity > 1 && it.unitPricePaise ? ` · ${rupees(it.unitPricePaise)} each` : ''}
            </p>
          </div>
          {showPrices && it.lineTotalPaise != null && <p className="t-price">{rupees(it.lineTotalPaise)}</p>}
        </li>
      ))}
    </ul>
  );
}
