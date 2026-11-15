import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { rupees } from '../../lib/format.js';
import { useToast } from '../toast.jsx';
import { Btn, Dialog, Money, Text, toPaise, fromPaise, useAction } from './kit.jsx';

/**
 * Approve (refund) or reject one return request.
 * `request` needs: id, items [{name, variantLabel, quantity, unitPaise}], customerUpi?;
 * `paymentMethod` is the order's ('prepaid' refunds through Razorpay; 'cod' is paid by hand first).
 */
export function ReturnDecision({ open, onClose, request, paymentMethod, onDone }) {
  const { toast } = useToast();
  const { busy, errors, run } = useAction(toast);
  const itemsValue = (request?.items || []).reduce((s, i) => s + (i.unitPaise || 0) * i.quantity, 0);
  const [decision, setDecision] = useState('approve');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [reference, setReference] = useState('');
  useEffect(() => {
    if (open) {
      setDecision('approve');
      setAmount(fromPaise(itemsValue));
      setNote('');
      setReference('');
    }
  }, [open, itemsValue]);
  const cod = paymentMethod === 'cod';

  const submit = (e) => {
    e.preventDefault();
    const body = decision === 'approve'
      ? { decision, refundPaise: toPaise(amount), note: note || undefined, ...(cod ? { manualReference: reference } : {}) }
      : { decision, note: note || undefined };
    run('decide', () => api(`/admin/returns/${request.id}/decide`, { method: 'POST', body }), {
      success: decision === 'approve' ? (cod ? 'Refund recorded. Return closed.' : 'Refund started through Razorpay. Return closed.') : 'Return rejected.',
      onDone: () => {
        onClose();
        onDone?.();
      },
    });
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Return #${request?.id ?? ''}`}
      footer={
        <>
          <Btn tone="ghost" onClick={onClose}>Cancel</Btn>
          <Btn type="submit" form="return-decide" tone={decision === 'reject' ? 'danger' : 'primary'} busy={busy === 'decide'} disabled={decision === 'approve' && (!toPaise(amount) || (cod && !reference.trim()))}>
            {decision === 'approve' ? `Approve and refund${amount ? ` ₹${amount}` : ''}` : 'Reject request'}
          </Btn>
        </>
      }
    >
      <form id="return-decide" onSubmit={submit} className="space-y-4" noValidate>
        <ul className="rounded-control bg-dhundh px-3 py-2 text-[0.9375rem]">
          {(request?.items || []).map((i) => (
            <li key={i.orderItemId} className="flex justify-between gap-3 py-0.5">
              <span>{i.quantity} × {i.name} {i.variantLabel}</span>
              <span className="tnum">{rupees((i.unitPaise || 0) * i.quantity)}</span>
            </li>
          ))}
        </ul>
        <fieldset>
          <legend className="label">Decision</legend>
          <div className="flex gap-2">
            {[['approve', 'Approve refund'], ['reject', 'Reject']].map(([v, l]) => (
              <label key={v} className={`flex min-h-11 flex-1 cursor-pointer items-center gap-2 rounded-control px-3 ring-1 ring-inset ${decision === v ? 'bg-dhundh font-semibold ring-neel' : 'ring-rule'}`}>
                <input type="radio" name="decision" value={v} checked={decision === v} onChange={() => setDecision(v)} className="accent-[var(--color-neel)]" />
                {l}
              </label>
            ))}
          </div>
        </fieldset>
        {decision === 'approve' && (
          <>
            <Money label="Refund amount" value={amount} onChange={setAmount} error={errors.refundPaise} hint={`Value of the items: ${rupees(itemsValue)}. You can add the delivery fee if it was our mistake.`} />
            {cod ? (
              <div className="space-y-3">
                <p className="rounded-control bg-dhundh px-3 py-2 text-[0.875rem]">
                  This was a cash-on-delivery order. Pay the customer first by UPI or bank transfer
                  {request?.customerUpi ? <> (their UPI ID: <strong className="tnum">{request.customerUpi}</strong>)</> : null}, then enter the transaction reference here.
                </p>
                <Text label="UPI / bank transaction reference" value={reference} onChange={(e) => setReference(e.target.value)} required maxLength={120} error={errors.manualReference} />
              </div>
            ) : (
              <p className="text-[0.875rem] text-slate">The money goes back to the customer’s original payment method through Razorpay (usually 5–7 working days).</p>
            )}
          </>
        )}
        <Text label={decision === 'reject' ? 'Reason (the customer sees this)' : 'Note (optional)'} rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} error={errors.note} />
      </form>
    </Dialog>
  );
}
