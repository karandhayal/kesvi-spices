// Add or change a contact (email or WhatsApp number) on the logged-in account with a one-time code.
// Used on the profile page and inline at checkout (WhatsApp, to unlock cash on delivery).
import { useEffect, useId, useRef, useState } from 'react';
import { api } from '../../lib/api.js';
import { OtpInput } from './OtpInput.jsx';
import { BusyButton, useCountdown, stripCountry } from './kit.jsx';

export function ContactVerify({ channel, initialDestination = '', onVerified, onCancel, intro, autoFocus = true }) {
  const uid = useId();
  const isPhone = channel === 'whatsapp';
  const [step, setStep] = useState('enter');
  const [dest, setDest] = useState(isPhone ? stripCountry(initialDestination) : initialDestination || '');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [left, startCountdown] = useCountdown(30);
  const destRef = useRef(null);
  const codeRef = useRef(null);

  useEffect(() => {
    if (step === 'code') codeRef.current?.focus();
    else if (autoFocus) destRef.current?.focus();
  }, [step, autoFocus]);

  const destination = isPhone ? `+91${dest.replace(/\D/g, '').slice(-10)}` : dest.trim();

  async function send(e) {
    e?.preventDefault();
    if (busy) return;
    if (isPhone && !/^[6-9]\d{9}$/.test(dest.replace(/\D/g, ''))) return setError('Enter a 10-digit mobile number.');
    if (!isPhone && !/^\S+@\S+\.\S+$/.test(dest.trim())) return setError('Enter a valid email address.');
    setBusy(true);
    setError('');
    try {
      await api('/me/contact/request', { method: 'POST', body: { channel, destination } });
      setStep('code');
      setCode('');
      startCountdown();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function verify(value = code) {
    if (busy || value.length !== 6) return;
    setBusy(true);
    setError('');
    try {
      const { user } = await api('/me/contact/verify', { method: 'POST', body: { channel, destination, code: value } });
      onVerified?.(user);
    } catch (err) {
      setError(err.message);
      setCode('');
      codeRef.current?.focus();
    } finally {
      setBusy(false);
    }
  }

  const errId = `${uid}-err`;
  return (
    <div>
      {step === 'enter' ? (
        <form onSubmit={send} noValidate>
          {intro && <p className="mb-3 text-[0.9375rem] text-slate">{intro}</p>}
          <label htmlFor={`${uid}-dest`} className="label">{isPhone ? 'WhatsApp number' : 'Email address'}</label>
          <div className="flex flex-wrap gap-3">
            <div className="relative min-w-0 flex-1 basis-56">
              {isPhone && <span className="pointer-events-none absolute inset-y-0 left-0 grid w-14 place-items-center border-r border-rule text-slate tnum">+91</span>}
              <input
                ref={destRef}
                id={`${uid}-dest`}
                className={`input ${isPhone ? 'pl-[4.25rem] tnum' : ''}`}
                type={isPhone ? 'tel' : 'email'}
                inputMode={isPhone ? 'numeric' : 'email'}
                autoComplete={isPhone ? 'tel-national' : 'email'}
                maxLength={isPhone ? 10 : 190}
                value={dest}
                onChange={(e) => setDest(isPhone ? e.target.value.replace(/\D/g, '') : e.target.value)}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? errId : undefined}
              />
            </div>
            <BusyButton type="submit" busy={busy}>Send code</BusyButton>
            {onCancel && <BusyButton variant="ghost" onClick={onCancel}>Cancel</BusyButton>}
          </div>
        </form>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            verify();
          }}
          noValidate
        >
          <p className="mb-3 text-[0.9375rem]">
            Enter the code we sent {isPhone ? 'on WhatsApp to ' : 'to '}
            <span className="font-semibold tnum">{isPhone ? `+91 ${dest}` : dest}</span>.{' '}
            <button type="button" className="font-semibold underline" onClick={() => { setStep('enter'); setError(''); }}>
              Change
            </button>
          </p>
          <label htmlFor={`${uid}-code`} className="sr-only">6-digit code</label>
          <OtpInput id={`${uid}-code`} ref={codeRef} value={code} onChange={setCode} onComplete={verify} invalid={Boolean(error)} describedBy={error ? errId : undefined} disabled={busy} />
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <BusyButton type="submit" busy={busy} disabled={code.length !== 6}>Verify</BusyButton>
            {left > 0 ? (
              <span className="t-meta text-slate tnum">Resend in 0:{String(left).padStart(2, '0')}</span>
            ) : (
              <BusyButton variant="ghost" onClick={send}>Resend code</BusyButton>
            )}
            {onCancel && <BusyButton variant="ghost" onClick={onCancel}>Cancel</BusyButton>}
          </div>
        </form>
      )}
      {error && <p id={errId} role="alert" className="field-error">{error}</p>}
    </div>
  );
}
