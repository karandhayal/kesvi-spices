import { useEffect, useId, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ChevronDown } from 'lucide-react';
import { dur, ease } from './motion.js';

/**
 * Short facts as icon cards. Two across on a phone, three or four on wider screens.
 * items: [{ icon: LucideIcon, title, text, tone? }] — tone is a field colour (haldi, dhania, …).
 */
export function FactGrid({ items, className = '', cols = 3 }) {
  const list = items.filter(Boolean);
  if (!list.length) return null;
  const wide = cols === 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-3';
  return (
    <ul className={`grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-3 ${wide} ${className}`}>
      {list.map(({ icon: Icon, title, text, tone }) => (
        <li key={title} className="flex flex-col gap-2 rounded-[10px] bg-dhundh p-3.5 sm:p-4">
          {Icon && (
            <span className={`grid h-9 w-9 place-items-center rounded-full ${tone ? `field-${tone}` : 'bg-chuna'} text-neel`} aria-hidden>
              <Icon size={18} strokeWidth={2} />
            </span>
          )}
          <span className="text-[0.9375rem] font-semibold leading-snug">{title}</span>
          {text && <span className="text-[0.875rem] leading-snug text-slate">{text}</span>}
        </li>
      ))}
    </ul>
  );
}

/** Small pill facts in a row: icon + a few words. */
export function Chips({ items, className = '', onField = false }) {
  const list = items.filter(Boolean);
  if (!list.length) return null;
  return (
    <ul className={`flex flex-wrap gap-2 ${className}`}>
      {list.map(({ icon: Icon, label }) => (
        <li
          key={label}
          className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 py-1 text-[0.875rem] font-medium ${onField ? 'bg-chuna/85 text-neel' : 'bg-dhundh text-neel'}`}
        >
          {Icon && <Icon size={16} strokeWidth={2} aria-hidden className="shrink-0" />}
          {label}
        </li>
      ))}
    </ul>
  );
}

/**
 * Tabs. Every panel is rendered on the server (search engines and no-JS readers get all of it);
 * only the selected one is shown. Arrow keys move between tabs.
 * tabs: [{ id, label, content }]
 */
export function Tabs({ tabs, label, className = '', initial }) {
  const list = tabs.filter(Boolean);
  const [active, setActive] = useState(initial && list.some((t) => t.id === initial) ? initial : list[0]?.id);
  const uid = useId();
  const refs = useRef({});
  if (!list.length) return null;

  function onKey(e, i) {
    const n = list.length;
    let next = null;
    if (e.key === 'ArrowRight') next = (i + 1) % n;
    if (e.key === 'ArrowLeft') next = (i - 1 + n) % n;
    if (e.key === 'Home') next = 0;
    if (e.key === 'End') next = n - 1;
    if (next === null) return;
    e.preventDefault();
    setActive(list[next].id);
    refs.current[list[next].id]?.focus();
  }

  return (
    <div className={`min-w-0 ${className}`}>
      <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
        <div role="tablist" aria-label={label} className="relative flex min-w-max gap-1 border-b border-rule">
          {list.map((t, i) => {
            const on = t.id === active;
            return (
              <button
                key={t.id}
                ref={(el) => (refs.current[t.id] = el)}
                id={`${uid}-tab-${t.id}`}
                role="tab"
                type="button"
                aria-selected={on}
                aria-controls={`${uid}-panel-${t.id}`}
                tabIndex={on ? 0 : -1}
                onClick={() => setActive(t.id)}
                onKeyDown={(e) => onKey(e, i)}
                className={`relative min-h-12 whitespace-nowrap px-3.5 text-[0.9375rem] font-semibold transition-colors sm:px-4 ${on ? 'text-neel' : 'text-slate hover:text-neel'}`}
              >
                {t.label}
                {on && (
                  <motion.span
                    layoutId={`${uid}-tab-line`}
                    className="absolute inset-x-2 -bottom-px h-[3px] rounded-full bg-neel"
                    transition={{ duration: dur.state, ease: ease.out }}
                    aria-hidden
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>
      {list.map((t) => (
        <div
          key={t.id}
          id={`${uid}-panel-${t.id}`}
          role="tabpanel"
          aria-labelledby={`${uid}-tab-${t.id}`}
          hidden={t.id !== active}
          tabIndex={0}
          className="pt-6 focus-visible:outline-offset-4"
        >
          {t.content}
        </div>
      ))}
    </div>
  );
}

/** Expanding rows built on <details>: no JavaScript needed, keyboard and screen reader friendly. */
export function Accordion({ items, className = '' }) {
  const list = items.filter(Boolean);
  if (!list.length) return null;
  return (
    <ul className={`divide-y divide-rule border-y border-rule ${className}`}>
      {list.map((it) => (
        <li key={it.title}>
          <details className="group" open={it.open || undefined}>
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3.5 font-semibold [&::-webkit-details-marker]:hidden">
              <span className="flex items-center gap-3">
                {it.icon && <it.icon size={20} strokeWidth={1.75} aria-hidden className="shrink-0 text-slate" />}
                {it.title}
              </span>
              <ChevronDown size={20} strokeWidth={1.75} className="shrink-0 transition-transform duration-200 group-open:rotate-180" aria-hidden />
            </summary>
            <div className="pb-5">{it.content}</div>
          </details>
        </li>
      ))}
    </ul>
  );
}

/**
 * Numbered steps. A swipeable row on a phone, a row of cards on wider screens.
 * steps: [{ title, text, icon? }]
 */
export function Steps({ steps, className = '', label }) {
  return (
    <ol aria-label={label} className={`rail-steps ${className}`}>
      {steps.map((s, i) => (
        <li key={s.title} className="relative flex flex-col gap-2 rounded-[10px] border border-rule bg-chuna p-4">
          <span className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-neel text-[0.875rem] font-bold text-chuna tnum" aria-hidden>
              {i + 1}
            </span>
            {s.icon && <s.icon size={20} strokeWidth={1.75} aria-hidden className="text-slate" />}
          </span>
          <span className="font-semibold leading-snug">{s.title}</span>
          {s.text && <span className="text-[0.875rem] leading-snug text-slate">{s.text}</span>}
        </li>
      ))}
    </ol>
  );
}

/** Long text that shows a few lines on a phone with a "Read more" toggle; full on wider screens. */
export function ReadMore({ children, className = '', lines = 3 }) {
  const [open, setOpen] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setOverflows(el.scrollHeight > el.clientHeight + 2);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);
  const clamp = { 2: 'max-md:line-clamp-2', 3: 'max-md:line-clamp-3', 4: 'max-md:line-clamp-4' }[lines];
  return (
    <div className={className}>
      <div ref={ref} className={open ? '' : clamp}>
        {children}
      </div>
      {(overflows || open) && (
        <button type="button" onClick={() => setOpen((o) => !o)} className="link mt-1 min-h-10 font-semibold md:hidden" aria-expanded={open}>
          {open ? 'Show less' : 'Read more'}
        </button>
      )}
    </div>
  );
}
