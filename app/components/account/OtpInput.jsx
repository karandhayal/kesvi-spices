// Six-digit code entry. One real input (so autofill from SMS/email, paste and screen readers all
// just work) drawn as six boxes. Calls onComplete when the sixth digit lands.
import { forwardRef, useEffect, useRef, useState } from 'react';

export const OtpInput = forwardRef(function OtpInput({ id = 'otp', value, onChange, onComplete, invalid, disabled, describedBy }, ref) {
  const inner = useRef(null);
  const [focused, setFocused] = useState(false);
  const setRef = (el) => {
    inner.current = el;
    if (typeof ref === 'function') ref(el);
    else if (ref) ref.current = el;
  };

  const handle = (raw) => {
    const digits = String(raw).replace(/\D/g, '').slice(0, 6);
    onChange(digits);
    if (digits.length === 6 && digits !== value) onComplete?.(digits);
  };

  // Keep the caret at the end so boxes always fill left to right.
  useEffect(() => {
    const el = inner.current;
    if (el && focused) el.setSelectionRange(value.length, value.length);
  }, [value, focused]);

  return (
    <div className="relative w-full max-w-[22rem]">
      <div className="grid grid-cols-6 gap-2" aria-hidden>
        {Array.from({ length: 6 }, (_, i) => {
          const active = focused && (i === value.length || (value.length === 6 && i === 5));
          return (
            <div
              key={i}
              className={`tnum grid aspect-[4/5] place-items-center rounded-control border text-[1.625rem] font-semibold transition-[border-color,box-shadow] duration-[120ms] ${
                invalid ? 'border-mirch' : active ? 'border-focus shadow-[0_0_0_3px_rgba(18,87,214,0.18)]' : value[i] ? 'border-neel' : 'border-rule'
              } ${disabled ? 'opacity-60' : ''}`}
            >
              {value[i] || (active ? <span className="h-7 w-px animate-pulse bg-neel" /> : '')}
            </div>
          );
        })}
      </div>
      <input
        ref={setRef}
        id={id}
        name="code"
        value={value}
        onChange={(e) => handle(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={6}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className="absolute inset-0 h-full w-full cursor-text bg-transparent text-transparent caret-transparent opacity-[0.01] outline-none [font-size:16px]"
      />
    </div>
  );
});
