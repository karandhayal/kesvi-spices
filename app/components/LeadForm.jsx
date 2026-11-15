import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { AnimatePresence, motion } from 'framer-motion';
import { api } from '../lib/api.js';
import { Button } from './ui.jsx';
import { dur, ease } from './motion.js';

export const INDIAN_STATES = [
  'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh',
  'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana',
  'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep',
  'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry',
  'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand',
  'West Bengal',
];

const REQUIRED_MSG = {
  name: 'Enter your name',
  phone: 'Enter a 10-digit mobile number',
  firmName: 'Enter the name of your firm or shop',
  city: 'Enter your city or town',
  state: 'Choose your state',
  message: 'Write a line so we know how to help',
};

/**
 * One form for every lead the site collects (distributor, contact, organic waitlist).
 * fields: [{ name, label, type?, required?, autoComplete?, inputMode?, options?, hint?, wide?, rows? }]
 * Field names match POST /api/leads; errors come back keyed by the same names.
 */
export function LeadForm({ type, fields, submitLabel = 'Send', successTitle, successBody, className = '' }) {
  const uid = useId();
  const [values, setValues] = useState(() => Object.fromEntries(fields.map((f) => [f.name, f.defaultValue || ''])));
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [status, setStatus] = useState('idle');
  const formRef = useRef(null);
  const doneRef = useRef(null);
  const honeyRef = useRef(null);

  useEffect(() => {
    if (status === 'done') doneRef.current?.focus();
  }, [status]);

  const set = (name) => (e) => {
    setValues((v) => ({ ...v, [name]: e.target.value }));
    if (errors[name]) setErrors(({ [name]: _, ...rest }) => rest);
  };

  function focusFirst(errs) {
    const first = fields.find((f) => errs[f.name]) ? fields.find((f) => errs[f.name]).name : errs.consent ? 'consent' : null;
    if (first) formRef.current?.querySelector(`[name="${first}"]`)?.focus();
  }

  async function submit(e) {
    e.preventDefault();
    const errs = {};
    for (const f of fields) if (f.required && !String(values[f.name]).trim()) errs[f.name] = REQUIRED_MSG[f.name] || 'This is needed';
    if (!consent) errs.consent = 'Please tick this so we can contact you.';
    setFormError('');
    if (Object.keys(errs).length) {
      setErrors(errs);
      focusFirst(errs);
      return;
    }
    const body = { type, consent: true, website: honeyRef.current?.value || '' };
    for (const f of fields) {
      const val = String(values[f.name]).trim();
      if (val) body[f.name] = val;
    }
    setStatus('busy');
    try {
      await api('/leads', { method: 'POST', body });
      setStatus('done');
    } catch (err) {
      setStatus('idle');
      const fe = err.fields || {};
      setErrors(fe);
      setFormError(Object.keys(fe).length ? 'Please check the highlighted fields.' : err.message);
      focusFirst(fe);
    }
  }

  if (status === 'done') {
    return (
      <div ref={doneRef} tabIndex={-1} role="status" className={`border-t-2 border-neel pt-6 outline-none ${className}`}>
        <h2 className="t-h2">{successTitle}</h2>
        <p className="mt-3 max-w-[52ch] text-slate">{successBody}</p>
      </div>
    );
  }

  return (
    <form ref={formRef} onSubmit={submit} noValidate className={`grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2 ${className}`}>
      {fields.map((f) => {
        const id = `${uid}-${f.name}`;
        const err = errors[f.name];
        const describedBy = err ? `${id}-error` : f.hint ? `${id}-hint` : undefined;
        const common = {
          id,
          name: f.name,
          value: values[f.name],
          onChange: set(f.name),
          'aria-invalid': err ? 'true' : undefined,
          'aria-describedby': describedBy,
          'aria-required': f.required || undefined,
          className: 'input',
        };
        return (
          <div key={f.name} className={f.wide || f.rows ? 'sm:col-span-2' : ''}>
            <label htmlFor={id} className="label">
              {f.label}
              {!f.required && <span className="font-normal text-slate"> (optional)</span>}
            </label>
            {f.options ? (
              <select {...common}>
                <option value="">Choose…</option>
                {f.options.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            ) : f.rows ? (
              <textarea {...common} rows={f.rows} maxLength={1000} />
            ) : (
              <input {...common} type={f.type || 'text'} autoComplete={f.autoComplete} inputMode={f.inputMode} maxLength={f.maxLength} />
            )}
            <FieldMessage id={id} error={err} hint={f.hint} />
          </div>
        );
      })}

      {/* Honeypot: hidden from people and screen readers; bots fill it in. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor={`${uid}-website`}>Website</label>
        <input ref={honeyRef} id={`${uid}-website`} name="website" type="text" tabIndex={-1} autoComplete="off" defaultValue="" />
      </div>

      <div className="sm:col-span-2">
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            name="consent"
            checked={consent}
            onChange={(e) => {
              setConsent(e.target.checked);
              if (errors.consent) setErrors(({ consent: _, ...rest }) => rest);
            }}
            aria-invalid={errors.consent ? 'true' : undefined}
            aria-describedby={errors.consent ? `${uid}-consent-error` : undefined}
            className="mt-1 h-5 w-5 shrink-0 accent-neel"
          />
          <span className="text-[0.9375rem]">
            Parosa may call, WhatsApp or email me about this request. My details are used as described in the{' '}
            <Link to="/privacy" className="link">privacy policy</Link>.
          </span>
        </label>
        <FieldMessage id={`${uid}-consent`} error={errors.consent} />
      </div>

      <div className="flex flex-wrap items-center gap-4 sm:col-span-2">
        <Button type="submit" busy={status === 'busy'} size="lg">{submitLabel}</Button>
        <AnimatePresence>
          {formError && (
            <motion.p role="alert" className="field-error mt-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: dur.state, ease: ease.out }}>
              {formError}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </form>
  );
}

function FieldMessage({ id, error, hint }) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      {error ? (
        <motion.p key="e" id={`${id}-error`} className="field-error" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: dur.press }}>
          {error}
        </motion.p>
      ) : hint ? (
        <p key="h" id={`${id}-hint`} className="hint">{hint}</p>
      ) : null}
    </AnimatePresence>
  );
}
