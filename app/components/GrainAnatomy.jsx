import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';

// Four steps through a grain of wheat. General botany only, no numbers we cannot stand behind.
const STEPS = [
  { key: 'bran', title: 'Bran', body: 'The outer skin of the grain, and where most of its fibre is. A chakki grinds it into the atta. A roller mill sieves most of it away.' },
  { key: 'endo', title: 'Endosperm', body: 'The white, starchy middle, and most of the grain by weight. Ground fine and sifted on its own, it becomes maida.' },
  { key: 'germ', title: 'Germ', body: 'The small seed at one end, the part that would sprout. It carries the grain’s oil and much of its vitamins and minerals.' },
  { key: 'all', title: 'Chakki atta: all three', body: 'A stone chakki grinds the whole grain together, so all three stay in. That is why chakki atta is a little darker than maida, and why the roti tastes of wheat.' },
];

function usePrefersReducedMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduce(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduce;
}

/** The grain, drawn as three separable layers. Positions/opacities can be motion values. */
function Grain({ bran = {}, endo = {}, germ = {}, labels = false, onPick }) {
  return (
    <svg viewBox="-70 -20 340 360" className="h-full w-full" role="img" aria-labelledby="grain-title">
      <title id="grain-title">Cross-section of a wheat grain showing the bran, endosperm and germ</title>
      {/* Bran: the outer skin, with the brush hairs at the tip and the crease */}
      <motion.g style={bran} {...(onPick ? { onClick: () => onPick('bran'), className: 'cursor-pointer' } : {})}>
        <g stroke="var(--color-neel)" strokeWidth="2" strokeLinecap="round">
          <path d="M92 10 L84 -10" />
          <path d="M100 8 L100 -14" />
          <path d="M108 10 L116 -10" />
        </g>
        <path
          d="M100 8 C 148 8, 184 76, 186 164 C 188 252, 152 314, 100 314 C 48 314, 12 252, 14 164 C 16 76, 52 8, 100 8 Z"
          fill="var(--color-sarson)"
          stroke="var(--color-neel)"
          strokeWidth="2.5"
        />
        <path d="M100 22 C 136 24, 168 84, 170 164" fill="none" stroke="var(--color-neel)" strokeWidth="1.5" opacity=".35" />
        <path d="M100 22 C 64 24, 32 84, 30 164" fill="none" stroke="var(--color-neel)" strokeWidth="1.5" opacity=".35" />
      </motion.g>
      {/* Endosperm: the starchy middle */}
      <motion.g style={endo} {...(onPick ? { onClick: () => onPick('endo'), className: 'cursor-pointer' } : {})}>
        <path
          d="M100 28 C 142 28, 166 92, 166 164 C 166 230, 142 266, 100 266 C 58 266, 34 230, 34 164 C 34 92, 58 28, 100 28 Z"
          fill="var(--color-chuna)"
          stroke="var(--color-neel)"
          strokeWidth="2"
        />
        <path d="M100 44 C 104 120, 104 190, 100 252" fill="none" stroke="var(--color-rule)" strokeWidth="3" strokeLinecap="round" />
        <g fill="var(--color-dhundh)">
          <circle cx="70" cy="110" r="5" /><circle cx="128" cy="96" r="4" /><circle cx="76" cy="190" r="4" /><circle cx="134" cy="178" r="5" /><circle cx="112" cy="226" r="4" /><circle cx="64" cy="150" r="3" />
        </g>
      </motion.g>
      {/* Germ: at the base */}
      <motion.g style={germ} {...(onPick ? { onClick: () => onPick('germ'), className: 'cursor-pointer' } : {})}>
        <path d="M100 258 C 130 258, 144 278, 136 296 C 128 310, 72 310, 64 296 C 56 278, 70 258, 100 258 Z" fill="var(--color-haldi)" stroke="var(--color-neel)" strokeWidth="2.5" />
        <path d="M100 268 C 100 280, 92 290, 86 296" fill="none" stroke="var(--color-neel)" strokeWidth="1.5" opacity=".5" />
      </motion.g>
      {labels && (
        <g fontSize="15" fontWeight="600" fill="var(--color-neel)" fontFamily="inherit">
          <line x1="14" y1="120" x2="-30" y2="80" stroke="var(--color-neel)" strokeWidth="1.5" />
          <text x="-66" y="72">Bran</text>
          <line x1="140" y1="150" x2="214" y2="120" stroke="var(--color-neel)" strokeWidth="1.5" />
          <text x="196" y="110">Endosperm</text>
          <line x1="132" y1="290" x2="200" y2="316" stroke="var(--color-neel)" strokeWidth="1.5" />
          <text x="204" y="322">Germ</text>
        </g>
      )}
    </svg>
  );
}

/**
 * Tap-through anatomy: pick a part (or tap it on the grain) and the other parts fade back.
 * Every note is in the HTML; only the picked one is shown.
 */
export function GrainAnatomy() {
  const [active, setActive] = useState('bran');
  const reduce = usePrefersReducedMotion();
  const t = reduce ? { duration: 0 } : { duration: 0.32, ease: [0.22, 1, 0.36, 1] };
  const lit = (k) => active === 'all' || active === k;
  const idx = STEPS.findIndex((x) => x.key === active);
  // The picked part keeps its colour; the others turn grey and pale so the picked one stands out.
  const dim = (on) => ({ opacity: on ? 1 : 0.4, filter: on ? 'none' : 'grayscale(1)', transition: 'opacity .3s, filter .3s' });

  return (
    <section aria-labelledby="grain-h" className="field-aasmani">
      <div className="page grid gap-5 py-10 md:grid-cols-12 md:items-center md:gap-x-8 md:gap-y-4 md:py-16">
        <div className="md:col-span-6 md:col-start-7 md:row-start-1 md:self-end">
          <h2 id="grain-h" className="t-h2">Inside a grain of wheat</h2>
          <p className="mt-2 font-medium">Tap a part to see what it does.</p>
        </div>
        <div role="tablist" aria-label="Parts of the grain" className="flex flex-wrap gap-2 md:col-span-6 md:col-start-7 md:row-start-2">
          {STEPS.map((s) => {
            const on = s.key === active;
            return (
              <button
                key={s.key}
                type="button"
                role="tab"
                id={`grain-tab-${s.key}`}
                aria-selected={on}
                aria-controls={`grain-panel-${s.key}`}
                onClick={() => setActive(s.key)}
                className={`min-h-11 rounded-full px-4 text-[0.9375rem] font-semibold transition-colors ${on ? 'bg-neel text-chuna' : 'bg-chuna/80 text-neel hover:bg-chuna'}`}
              >
                {s.key === 'all' ? 'Whole grain' : s.title}
              </button>
            );
          })}
        </div>
        <div className="mx-auto h-[15rem] w-full max-w-[16rem] md:col-span-5 md:col-start-1 md:row-span-3 md:row-start-1 md:h-[28rem] md:max-w-none">
          <Grain
            onPick={setActive}
            bran={dim(lit('bran'))}
            endo={dim(lit('endo'))}
            germ={dim(lit('germ'))}
          />
        </div>
        <div className="md:col-span-6 md:col-start-7 md:row-start-3 md:self-start">
          {STEPS.map((s) => (
            <div key={s.key} id={`grain-panel-${s.key}`} role="tabpanel" aria-labelledby={`grain-tab-${s.key}`} hidden={s.key !== active} className="rounded-[10px] bg-chuna/90 p-5">
              <motion.div key={active} initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={t}>
                <h3 className="t-h3">{s.title}</h3>
                <p className="mt-1.5 max-w-[46ch] font-medium">{s.body}</p>
              </motion.div>
            </div>
          ))}
          <div className="mt-4 flex items-center gap-2" aria-hidden>
            {STEPS.map((s, i) => (
              <span key={s.key} className={`h-1.5 rounded-full transition-all ${i === idx ? 'w-6 bg-neel' : 'w-1.5 bg-neel/30'}`} />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/** Which parts of the grain end up in chakki atta and in maida. From the notes above. */
export function AttaVsMaida() {
  const rows = [
    ['Bran (fibre)', true, false],
    ['Endosperm (starch)', true, true],
    ['Germ (oil, vitamins, minerals)', true, false],
  ];
  return (
    <section aria-labelledby="vs-h" className="page mt-14 md:mt-20">
      <h2 id="vs-h" className="t-h2">Chakki atta or maida?</h2>
      <p className="mt-2 max-w-[48ch] text-slate">What each one keeps from the grain.</p>
      <div className="mt-6 overflow-hidden rounded-[10px] border border-rule">
        <table className="w-full text-left">
          <caption className="sr-only">Parts of the wheat grain kept in chakki atta and in maida</caption>
          <thead className="bg-dhundh text-[0.875rem]">
            <tr>
              <th scope="col" className="p-3 font-semibold sm:p-4">Part of the grain</th>
              <th scope="col" className="p-3 text-center font-semibold sm:p-4">Chakki atta</th>
              <th scope="col" className="p-3 text-center font-semibold sm:p-4">Maida</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([part, atta, maida]) => (
              <tr key={part} className="border-t border-rule">
                <th scope="row" className="p-3 text-[0.9375rem] font-medium sm:p-4">{part}</th>
                {[atta, maida].map((yes, i) => (
                  <td key={i} className="p-3 text-center sm:p-4">
                    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-1 text-[0.8125rem] font-semibold ${yes ? 'bg-dhania/15 text-dhania' : 'bg-mirch/10 text-mirch'}`}>
                      {yes ? '✓ Kept' : '✕ Removed'}
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
