// Address form: pincode first (tells you straight away whether and when we deliver), then the rest.
import { useEffect, useId, useRef, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { api } from '../../lib/api.js';
import { deliveryRange } from '../../lib/format.js';
import { BusyButton, Notice, stripCountry } from './kit.jsx';

const TYPES = [
  { value: 'home', label: 'Home' },
  { value: 'work', label: 'Work' },
  { value: 'other', label: 'Other' },
];

export function AddressForm({ address, states = [], defaults = {}, onSaved, onCancel, submitLabel, showDefaultToggle = true, autoFocus = true }) {
  const uid = useId();
  const editing = Boolean(address?.id);
  const [f, setF] = useState(() => ({
    pincode: address?.pincode || '',
    fullName: address?.fullName || defaults.fullName || '',
    phone: stripCountry(address?.phone || defaults.phone || ''),
    line1: address?.line1 || '',
    line2: address?.line2 || '',
    landmark: address?.landmark || '',
    city: address?.city || '',
    state: address?.state || '',
    type: address?.type || 'home',
    isDefault: address?.isDefault || false,
  }));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [svc, setSvc] = useState(null); // {state:'checking'|'ok'|'no'|'error', data}
  const pinRef = useRef(null);

  useEffect(() => {
    if (autoFocus) pinRef.current?.focus();
  }, [autoFocus]);

  const set = (k) => (e) => {
    const value = e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e;
    setF((x) => ({ ...x, [k]: value }));
    if (errors[k]) setErrors((x) => ({ ...x, [k]: undefined }));
  };

  // Check serviceability as soon as the pincode is complete.
  useEffect(() => {
    if (!/^[1-9]\d{5}$/.test(f.pincode)) {
      setSvc(null);
      return undefined;
    }
    const ctrl = new AbortController();
    setSvc({ state: 'checking' });
    api(`/serviceability?pincode=${f.pincode}`, { signal: ctrl.signal })
      .then((data) => {
        setSvc({ state: data.serviceable ? 'ok' : 'no', data });
        if (data.city) setF((x) => (x.city ? x : { ...x, city: data.city }));
        if (data.state && states.includes(data.state)) setF((x) => (x.state ? x : { ...x, state: data.state }));
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setSvc({ state: 'error' });
      });
    return () => ctrl.abort();
  }, [f.pincode, states]);

  function check() {
    const e = {};
    if (!/^[1-9]\d{5}$/.test(f.pincode)) e.pincode = 'Enter a valid 6-digit pincode';
    if (f.fullName.trim().length < 2) e.fullName = 'Enter the name of the person receiving the order';
    if (!/^[6-9]\d{9}$/.test(f.phone)) e.phone = 'Enter a 10-digit mobile number';
    if (f.line1.trim().length < 3) e.line1 = 'Enter house number and street';
    if (f.city.trim().length < 2) e.city = 'Enter the town or city';
    if (!f.state) e.state = 'Choose a state';
    return e;
  }

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const found = check();
    setErrors(found);
    setFormError('');
    if (Object.keys(found).length) {
      document.getElementById(`${uid}-${Object.keys(found)[0]}`)?.focus();
      return;
    }
    setBusy(true);
    try {
      const body = { ...f, phone: `+91${f.phone}`, isDefault: Boolean(f.isDefault) };
      const res = editing
        ? await api(`/me/addresses/${address.id}`, { method: 'PATCH', body })
        : await api('/me/addresses', { method: 'POST', body });
      onSaved?.(res.address);
    } catch (err) {
      if (err.fields && Object.keys(err.fields).length) {
        setErrors(err.fields);
        document.getElementById(`${uid}-${Object.keys(err.fields)[0]}`)?.focus();
      }
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const field = (k, label, props = {}, hint) => (
    <div className={props.wrap || ''}>
      <label htmlFor={`${uid}-${k}`} className="label">
        {label}
        {props.optional && <span className="font-normal text-slate"> (optional)</span>}
      </label>
      <input
        id={`${uid}-${k}`}
        className="input"
        value={f[k]}
        onChange={set(k)}
        aria-invalid={errors[k] ? true : undefined}
        aria-describedby={errors[k] ? `${uid}-${k}-error` : hint ? `${uid}-${k}-hint` : undefined}
        {...props.input}
      />
      {errors[k] ? <p id={`${uid}-${k}-error`} className="field-error">{errors[k]}</p> : hint ? <p id={`${uid}-${k}-hint`} className="hint">{hint}</p> : null}
    </div>
  );

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <div className="grid gap-x-4 gap-y-2 sm:grid-cols-[minmax(0,12rem)_1fr] sm:items-start">
        <div>
          <label htmlFor={`${uid}-pincode`} className="label">Pincode</label>
          <input
            ref={pinRef}
            id={`${uid}-pincode`}
            className="input tnum"
            inputMode="numeric"
            autoComplete="postal-code"
            maxLength={6}
            value={f.pincode}
            onChange={(e) => set('pincode')(e.target.value.replace(/\D/g, '').slice(0, 6))}
            aria-invalid={errors.pincode || svc?.state === 'no' ? true : undefined}
            aria-describedby={`${uid}-pin-status`}
          />
          {errors.pincode && <p className="field-error">{errors.pincode}</p>}
        </div>
        <p id={`${uid}-pin-status`} aria-live="polite" className="min-h-6 text-[0.9375rem] sm:pt-9">
          {svc?.state === 'checking' && <span className="text-slate">Checking delivery…</span>}
          {svc?.state === 'ok' && (
            <span className="flex items-start gap-2 text-dhania">
              <CheckCircle2 size={18} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden />
              <span>
                {svc.data.city ? `${svc.data.city}. ` : ''}Delivers {deliveryRange(svc.data.expectedDelivery)}
                {svc.data.codAvailable ? ' · cash on delivery available' : ''}
              </span>
            </span>
          )}
          {svc?.state === 'no' && <span className="font-medium text-mirch">Sorry, we do not deliver to this pincode yet.</span>}
          {svc?.state === 'error' && <span className="text-slate">We could not check this pincode just now. You can still save the address.</span>}
        </p>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        {field('fullName', 'Full name', { input: { autoComplete: 'name' } })}
        <div>
          <label htmlFor={`${uid}-phone`} className="label">Mobile number</label>
          <div className="relative">
            <span className="tnum pointer-events-none absolute inset-y-0 left-0 grid w-14 place-items-center border-r border-rule text-slate">+91</span>
            <input
              id={`${uid}-phone`}
              className="input tnum pl-[4.25rem]"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              maxLength={10}
              value={f.phone}
              onChange={(e) => set('phone')(e.target.value.replace(/\D/g, '').slice(0, 10))}
              aria-invalid={errors.phone ? true : undefined}
              aria-describedby={errors.phone ? `${uid}-phone-error` : `${uid}-phone-hint`}
            />
          </div>
          {errors.phone ? <p id={`${uid}-phone-error`} className="field-error">{errors.phone}</p> : <p id={`${uid}-phone-hint`} className="hint">The courier calls this number.</p>}
        </div>
      </div>

      {field('line1', 'House number, building, street', { input: { autoComplete: 'address-line1' } })}
      <div className="grid gap-5 sm:grid-cols-2">
        {field('line2', 'Area, colony, village', { optional: true, input: { autoComplete: 'address-line2' } })}
        {field('landmark', 'Landmark', { optional: true }, 'Near a temple, school or shop helps the courier.')}
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        {field('city', 'Town or city', { input: { autoComplete: 'address-level2' } })}
        <div>
          <label htmlFor={`${uid}-state`} className="label">State</label>
          <select
            id={`${uid}-state`}
            className="input appearance-none bg-[length:16px] bg-[right_14px_center] bg-no-repeat pr-10"
            style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%231D2B4F' stroke-width='1.75' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")" }}
            value={f.state}
            onChange={set('state')}
            autoComplete="address-level1"
            aria-invalid={errors.state ? true : undefined}
          >
            <option value="">Choose a state</option>
            {states.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          {errors.state && <p className="field-error">{errors.state}</p>}
        </div>
      </div>

      <fieldset>
        <legend className="label">Address type</legend>
        <div className="flex gap-2">
          {TYPES.map((t) => (
            <label key={t.value} className={`relative flex min-h-11 cursor-pointer items-center rounded-control px-4 font-medium transition-colors duration-[120ms] has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus ${f.type === t.value ? 'bg-neel text-chuna' : 'bg-dhundh hover:bg-rule'}`}>
              <input type="radio" name={`${uid}-type`} value={t.value} checked={f.type === t.value} onChange={set('type')} className="sr-only" />
              {t.label}
            </label>
          ))}
        </div>
      </fieldset>

      {showDefaultToggle && !address?.isDefault && (
        <label className="flex min-h-11 cursor-pointer items-center gap-3">
          <input type="checkbox" checked={f.isDefault} onChange={set('isDefault')} className="h-5 w-5 accent-neel" />
          <span>Make this my default address</span>
        </label>
      )}

      {formError && <Notice tone="error">{formError}</Notice>}
      <div className="flex flex-wrap gap-3">
        <BusyButton type="submit" busy={busy}>{submitLabel || (editing ? 'Save changes' : 'Save address')}</BusyButton>
        {onCancel && <BusyButton variant="ghost" onClick={onCancel}>Cancel</BusyButton>}
      </div>
    </form>
  );
}

export function AddressLines({ a, className = '' }) {
  if (!a) return null;
  const name = a.fullName || a.name;
  return (
    <address className={`not-italic leading-relaxed ${className}`}>
      <span className="font-semibold">{name}</span>
      <br />
      {[a.line1, a.line2].filter(Boolean).join(', ')}
      {a.landmark ? <><br /><span className="text-slate">Landmark:</span> {a.landmark}</> : null}
      <br />
      {a.city}, {a.state} <span className="tnum">{a.pincode}</span>
      <br />
      <span className="tnum text-slate">{a.phone?.replace(/^\+91/, '+91 ')}</span>
    </address>
  );
}
