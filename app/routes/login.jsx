import { useEffect, useRef, useState } from 'react';
import { Link, redirect, useNavigate, useRevalidator, useSearchParams } from 'react-router';
import { api } from '../lib/api.js';
import { noindex } from '../lib/seo.js';
import { useCart } from '../components/cart.jsx';
import { OtpInput } from '../components/account/OtpInput.jsx';
import { BusyButton, safeNext, useCountdown, useFocusOnChange } from '../components/account/kit.jsx';

export const meta = () => noindex('Log in');

// Already logged in: go where you were headed.
export function loader({ context, request }) {
  const user = context.user;
  if (!user) return null;
  if (['admin', 'staff'].includes(user.role)) throw redirect('/admin');
  throw redirect(safeNext(new URL(request.url).searchParams.get('next')));
}
// The page itself drives navigation after login; don't let a revalidation redirect mid-flow.
export const shouldRevalidate = () => false;

const METHODS = {
  whatsapp: { label: 'WhatsApp', field: 'WhatsApp number' },
  email: { label: 'Email', field: 'Email address' },
};
// The mobile channel is named after how the code actually arrives (WhatsApp, SMS or both).
const mobileMethod = (via = ['whatsapp']) =>
  via.includes('whatsapp') && via.includes('sms') ? { label: 'Mobile', field: 'Mobile number', how: 'on WhatsApp and by SMS to' }
    : via.includes('sms') ? { label: 'Mobile (SMS)', field: 'Mobile number', how: 'by SMS to' }
      : { label: 'WhatsApp', field: 'WhatsApp number', how: 'on WhatsApp to' };

export default function Login() {
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const navigate = useNavigate();
  const revalidator = useRevalidator();
  const { refresh } = useCart();

  const [options, setOptions] = useState(null);
  const [method, setMethod] = useState(null);
  const [step, setStep] = useState('contact'); // contact → code → name
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [left, startCountdown] = useCountdown(30);
  const headingRef = useFocusOnChange(step);
  const contactRef = useRef(null);
  const codeRef = useRef(null);
  const nameRef = useRef(null);

  useEffect(() => {
    api('/auth/options')
      .then((o) => {
        setOptions(o);
        METHODS.whatsapp = { ...METHODS.whatsapp, ...mobileMethod(o.mobileVia) };
        setMethod(o.whatsapp ? 'whatsapp' : 'email');
      })
      .catch(() => {
        setOptions({ email: true, whatsapp: false });
        setMethod('email');
      });
  }, []);

  useEffect(() => {
    if (step === 'code') codeRef.current?.focus();
    if (step === 'name') nameRef.current?.focus();
  }, [step]);

  const destination = method === 'whatsapp' ? `+91${phone}` : email.trim();
  const shown = method === 'whatsapp' ? `+91 ${phone.slice(0, 5)} ${phone.slice(5)}` : email.trim();

  function switchMethod(m) {
    setMethod(m);
    setError('');
    requestAnimationFrame(() => contactRef.current?.focus());
  }

  async function sendCode(e) {
    e?.preventDefault();
    if (busy) return;
    if (method === 'whatsapp' && !/^[6-9]\d{9}$/.test(phone)) {
      setError('Enter your 10-digit mobile number.');
      contactRef.current?.focus();
      return;
    }
    if (method === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address, like name@gmail.com.');
      contactRef.current?.focus();
      return;
    }
    setBusy(true);
    setError('');
    setInfo('');
    try {
      await api('/auth/otp/request', { method: 'POST', body: { channel: method, destination } });
      if (step === 'code') setInfo('A new code is on its way.');
      setStep('code');
      setCode('');
      startCountdown();
    } catch (err) {
      setError(err.message);
      if (err.status === 429 && step === 'contact' && /30 seconds/.test(err.message)) {
        // A code was sent moments ago: let them type it.
        setStep('code');
        startCountdown();
      }
    } finally {
      setBusy(false);
    }
  }

  async function finish(user) {
    await revalidator.revalidate();
    if (user?.isStaff) navigate('/admin', { replace: true });
    else navigate(next, { replace: true });
  }

  async function verify(value = code) {
    if (busy || value.length !== 6) return;
    setBusy(true);
    setError('');
    setInfo('');
    try {
      const { user, isNew } = await api('/auth/otp/verify', { method: 'POST', body: { channel: method, destination, code: value } });
      refresh(); // the guest cart has been merged into the account on the server
      if (isNew && !user.name && !user.isStaff) {
        setStep('name');
        setBusy(false);
        return;
      }
      await finish(user);
    } catch (err) {
      setError(err.message);
      setCode('');
      setBusy(false);
      codeRef.current?.focus();
    }
  }

  async function saveName(e) {
    e.preventDefault();
    if (busy) return;
    if (name.trim().length < 2) return finish();
    setBusy(true);
    try {
      await api('/me', { method: 'PATCH', body: { name: name.trim() } });
    } catch {
      /* the name is optional; carry on */
    }
    await finish();
  }

  const checkoutBound = next === '/checkout';

  return (
    <div className="page grid gap-12 py-10 md:grid-cols-12 md:py-16">
      <div className="md:col-span-7 lg:col-span-5">
        {step === 'contact' && (
          <>
            <h1 ref={headingRef} tabIndex={-1} className="t-h1 outline-none">Log in or sign up</h1>
            <p className="mt-3 max-w-[42ch] text-slate">
              {checkoutBound
                ? 'Log in to place your order. Your cart stays as it is.'
                : 'We send you a 6-digit code. No password to remember, and your account is made the first time you log in.'}
            </p>

            <form onSubmit={sendCode} noValidate className="mt-8">
              {options?.whatsapp ? (
                <fieldset className="mb-6">
                  <legend className="label">Get the code on</legend>
                  <div className="inline-grid grid-cols-2 rounded-control bg-dhundh p-1">
                    {Object.entries(METHODS).map(([key, m]) => (
                      <label
                        key={key}
                        className={`flex min-h-11 min-w-[7.5rem] cursor-pointer items-center justify-center rounded-[4px] px-4 font-semibold transition-colors duration-[120ms] has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-focus ${method === key ? 'bg-chuna text-neel' : 'text-slate hover:text-neel'}`}
                      >
                        <input type="radio" name="method" value={key} checked={method === key} onChange={() => switchMethod(key)} className="sr-only" />
                        {m.label}
                      </label>
                    ))}
                  </div>
                </fieldset>
              ) : !options ? (
                <div className="skeleton mb-6 h-[4.6rem] w-64 rounded-control" aria-hidden />
              ) : null}

              {method && (
                <>
                  <label htmlFor="contact" className="label">{METHODS[method].field}</label>
                  {method === 'whatsapp' ? (
                    <div className="relative">
                      <span className="tnum pointer-events-none absolute inset-y-0 left-0 grid w-14 place-items-center border-r border-rule text-slate">+91</span>
                      <input
                        ref={contactRef}
                        id="contact"
                        className="input tnum pl-[4.25rem] text-lg"
                        type="tel"
                        inputMode="numeric"
                        autoComplete="tel-national"
                        maxLength={10}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').replace(/^(91|0)(?=\d{10})/, '').slice(0, 10))}
                        aria-invalid={error ? true : undefined}
                        aria-describedby={error ? 'login-error' : 'contact-hint'}
                      />
                    </div>
                  ) : (
                    <input
                      ref={contactRef}
                      id="contact"
                      className="input text-lg"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      autoCapitalize="none"
                      spellCheck={false}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      aria-invalid={error ? true : undefined}
                      aria-describedby={error ? 'login-error' : 'contact-hint'}
                    />
                  )}
                  {error ? (
                    <p id="login-error" role="alert" className="field-error">{error}</p>
                  ) : (
                    <p id="contact-hint" className="hint">
                      {method === 'whatsapp' ? 'The code arrives as a WhatsApp message from Parosa.' : 'Check your inbox and spam folder for the code.'}
                    </p>
                  )}
                  <BusyButton type="submit" busy={busy} size="lg" className="mt-6 w-full sm:w-auto">Send code</BusyButton>
                </>
              )}
            </form>
          </>
        )}

        {step === 'code' && (
          <>
            <h1 ref={headingRef} tabIndex={-1} className="t-h1 outline-none">Enter the code</h1>
            <p className="mt-3 max-w-[44ch] text-slate">
              We sent a 6-digit code {method === 'whatsapp' ? METHODS.whatsapp.how || 'on WhatsApp to' : 'to'} <span className="tnum font-semibold text-neel">{shown}</span>. It works for 10 minutes.
            </p>
            <button
              type="button"
              className="mt-1 min-h-11 font-semibold underline"
              onClick={() => {
                setStep('contact');
                setError('');
                setInfo('');
                requestAnimationFrame(() => contactRef.current?.focus());
              }}
            >
              {method === 'whatsapp' ? 'Change number' : 'Change email'}
            </button>
            <form
              className="mt-6"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                verify();
              }}
            >
              <label htmlFor="otp" className="label">6-digit code</label>
              <OtpInput id="otp" ref={codeRef} value={code} onChange={setCode} onComplete={verify} invalid={Boolean(error)} describedBy={error ? 'login-error' : undefined} disabled={busy} />
              {error && <p id="login-error" role="alert" className="field-error">{error}</p>}
              {info && !error && <p role="status" className="hint">{info}</p>}
              <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
                <BusyButton type="submit" size="lg" busy={busy} disabled={code.length !== 6}>Verify and continue</BusyButton>
                {left > 0 ? (
                  <span className="t-meta tnum text-slate" aria-live="off">Resend code in 0:{String(left).padStart(2, '0')}</span>
                ) : (
                  <button type="button" className="min-h-11 font-semibold underline" onClick={sendCode} disabled={busy}>Resend code</button>
                )}
              </div>
            </form>
          </>
        )}

        {step === 'name' && (
          <>
            <h1 ref={headingRef} tabIndex={-1} className="t-h1 outline-none">What should we call you?</h1>
            <p className="mt-3 max-w-[42ch] text-slate">Your account is ready. A name helps us greet you and fills in your first delivery address.</p>
            <form onSubmit={saveName} noValidate className="mt-8">
              <label htmlFor="name" className="label">Your name <span className="font-normal text-slate">(optional)</span></label>
              <input ref={nameRef} id="name" className="input text-lg" autoComplete="name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <BusyButton type="submit" size="lg" busy={busy}>Continue</BusyButton>
                <button type="button" className="min-h-11 px-3 font-semibold text-slate underline hover:text-neel" onClick={() => finish()} disabled={busy}>
                  Skip for now
                </button>
              </div>
            </form>
          </>
        )}

        <p className="t-meta mt-10 max-w-[46ch] text-slate">
          By continuing you agree to our <Link to="/terms" className="underline">terms</Link> and <Link to="/privacy" className="underline">privacy policy</Link>.
        </p>
      </div>

      <aside className="hidden md:col-span-5 md:col-start-8 md:block lg:col-span-5 lg:col-start-8" aria-label="Why an account">
        <div className="bg-dhundh px-8 py-8">
          <h2 className="t-h3">One account for every order</h2>
          <ul className="mt-5 divide-y divide-rule">
            <li className="py-3.5">Every order and where it is, without typing an order ID.</li>
            <li className="py-3.5">Saved addresses, so a repeat order is three taps.</li>
            <li className="py-3.5">Cash on delivery once your WhatsApp number is verified.</li>
            <li className="py-3.5">Your cart follows you from phone to laptop.</li>
          </ul>
        </div>
      </aside>
    </div>
  );
}
