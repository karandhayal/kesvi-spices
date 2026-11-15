import { useEffect, useRef, useState } from 'react';
import { motion, useScroll, useSpring, useTransform } from 'framer-motion';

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
function Grain({ bran = {}, endo = {}, germ = {}, labels = false }) {
  return (
    <svg viewBox="-70 -20 340 360" className="h-full w-full" role="img" aria-labelledby="grain-title">
      <title id="grain-title">Cross-section of a wheat grain showing the bran, endosperm and germ</title>
      {/* Bran: the outer skin, with the brush hairs at the tip and the crease */}
      <motion.g style={bran}>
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
      <motion.g style={endo}>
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
      <motion.g style={germ}>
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
 * Scroll-linked anatomy (design.md §3.2 #15). Progress through a 200vh section drives the
 * layers directly through motion values: no React state per frame. Reduced motion gets a
 * static labelled diagram with the four notes as a list.
 */
export function GrainAnatomy() {
  const reduce = usePrefersReducedMotion();
  return reduce ? <StaticGrain /> : <ScrollGrain />;
}

function StaticGrain() {
  return (
    <section aria-labelledby="grain-h" className="field-aasmani">
      <div className="page grid gap-8 py-14 md:grid-cols-12 md:py-20">
        <div className="mx-auto h-[22rem] w-full max-w-sm md:col-span-5 md:h-[30rem]">
          <Grain labels />
        </div>
        <div className="md:col-span-6 md:col-start-7">
          <h2 id="grain-h" className="t-h2">Inside a grain of wheat</h2>
          <ol className="mt-6 space-y-6">
            {STEPS.map((s) => (
              <li key={s.key}>
                <h3 className="t-h3">{s.title}</h3>
                <p className="mt-1 max-w-[46ch] font-medium">{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

function ScrollGrain() {
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const p = useSpring(scrollYProgress, { stiffness: 200, damping: 30, restDelta: 0.001 });

  const branOpacity = 1;
  const branX = useTransform(p, [0.04, 0.2, 0.74, 0.9], [0, -56, -56, 0]);
  const endoOpacity = 1;
  const endoScale = useTransform(p, [0.22, 0.3, 0.47, 0.53], [1, 1.06, 1.06, 1]);
  const germOpacity = 1;
  const germY = useTransform(p, [0.5, 0.64, 0.74, 0.9], [0, 40, 40, 0]);

  const t = [
    useTransform(p, [0, 0.2, 0.25], [1, 1, 0]),
    useTransform(p, [0.22, 0.27, 0.45, 0.5], [0, 1, 1, 0]),
    useTransform(p, [0.47, 0.52, 0.7, 0.75], [0, 1, 1, 0]),
    useTransform(p, [0.72, 0.78, 1], [0, 1, 1]),
  ];
  const ty = [
    useTransform(p, [0.2, 0.25], [0, -12]),
    useTransform(p, [0.22, 0.27, 0.45, 0.5], [12, 0, 0, -12]),
    useTransform(p, [0.47, 0.52, 0.7, 0.75], [12, 0, 0, -12]),
    useTransform(p, [0.72, 0.78], [12, 0]),
  ];

  return (
    <section ref={ref} aria-labelledby="grain-h" className="field-aasmani relative h-[200vh]">
      <div className="sticky top-[var(--header-h)] flex h-[calc(100svh-var(--header-h))] items-center overflow-hidden">
        <div className="page grid w-full gap-4 md:grid-cols-12 md:items-center md:gap-8">
          <div className="mx-auto h-[38svh] w-full max-w-xs md:col-span-5 md:h-[64svh] md:max-w-none">
            <Grain bran={{ opacity: branOpacity, x: branX }} endo={{ opacity: endoOpacity, scale: endoScale, transformOrigin: '100px 160px' }} germ={{ opacity: germOpacity, y: germY }} />
          </div>
          <div className="md:col-span-6 md:col-start-7">
            <h2 id="grain-h" className="t-h2">Inside a grain of wheat</h2>
            <ol className="relative mt-6 grid">
              {STEPS.map((s, i) => (
                <motion.li key={s.key} className="[grid-area:1/1]" style={{ opacity: t[i], y: ty[i] }}>
                  <h3 className="t-h1 text-[2.25rem] md:text-[3rem]">{s.title}</h3>
                  <p className="mt-3 max-w-[40ch] text-[1.0625rem] font-medium md:text-lg">{s.body}</p>
                </motion.li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}
