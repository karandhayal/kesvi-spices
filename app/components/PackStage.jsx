import { forwardRef, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useMotionValue, useReducedMotion, useSpring } from 'framer-motion';
import { X, ZoomIn } from 'lucide-react';
import { ProductImage } from './ui.jsx';
import { dur, ease, springSettle } from './motion.js';

function useFinePointer() {
  const [fine, setFine] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)');
    const on = () => setFine(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return fine;
}

/**
 * PDP gallery. Desktop: pack tilt (pointer, max 6°), click to inspect at 2× with the origin
 * following the pointer, thumbnail rail with a sliding marker. Touch: swipeable snap carousel
 * with dots; tap opens a full-screen view that can be pinch-zoomed and panned.
 * `scale` lets the size switch make a 200 g pack look smaller than a 1 kg one.
 */
export const PackStage = forwardRef(function PackStage({ product, scale = 1 }, imgWrapRef) {
  const images = product.images?.length ? product.images : [product.image].filter(Boolean);
  const [active, setActive] = useState(0);
  const [zoom, setZoom] = useState(false);
  const [sheet, setSheet] = useState(null);
  const fine = useFinePointer();
  const reduce = useReducedMotion();
  const frameRef = useRef(null);
  const rx = useMotionValue(0);
  const ry = useMotionValue(0);
  const srx = useSpring(rx, springSettle);
  const sry = useSpring(ry, springSettle);
  const scrollerRef = useRef(null);
  const color = product.color || 'haze';
  const many = images.length > 1;

  function move(e) {
    if (!fine) return;
    const r = frameRef.current.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    frameRef.current.style.setProperty('--zx', `${(px * 100).toFixed(1)}%`);
    frameRef.current.style.setProperty('--zy', `${(py * 100).toFixed(1)}%`);
    if (!zoom && !reduce) {
      ry.set((px - 0.5) * 12);
      rx.set(-(py - 0.5) * 12);
    }
  }
  function leave() {
    rx.set(0);
    ry.set(0);
    setZoom(false);
  }
  function activate() {
    if (fine) {
      rx.set(0);
      ry.set(0);
      setZoom((z) => !z);
    } else setSheet(active);
  }

  function onScroll() {
    const el = scrollerRef.current;
    if (!el) return;
    const i = Math.round(el.scrollLeft / el.clientWidth);
    if (i !== active) setActive(i);
  }

  return (
    <div>
      {/* Main stage: on touch screens with several photos it becomes a snap carousel. */}
      <div
        ref={frameRef}
        className={`field-${color} relative aspect-[4/5] overflow-hidden ${zoom ? 'is-zoomed' : fine ? 'cursor-zoom-in' : ''}`}
        style={{ viewTransitionName: `pack-${product.slug}`, perspective: 900 }}
        onPointerMove={move}
        onPointerLeave={leave}
      >
        {many && !fine ? (
          <div ref={scrollerRef} onScroll={onScroll} className="snap-x-gallery h-full">
            {images.map((im, i) => (
              <button key={im.path} type="button" className="relative h-full" onClick={() => setSheet(i)} aria-label={`Open photo ${i + 1} of ${images.length} full screen`}>
                <ProductImage image={im} alt={im.alt || `${product.name} pack`} priority={i === 0} sizes="100vw" className="absolute inset-0 m-auto h-[86%] w-auto object-contain" />
              </button>
            ))}
          </div>
        ) : (
          <motion.div className="absolute inset-0" style={{ rotateX: srx, rotateY: sry, transformStyle: 'preserve-3d' }}>
            <div className="absolute bottom-[8%] left-1/2 h-[5%] w-[56%] -translate-x-1/2 rounded-[50%] bg-neel/25 blur-lg" aria-hidden />
            <motion.div
              ref={imgWrapRef}
              className="absolute inset-0 flex items-end justify-center pb-[7%]"
              animate={{ scale }}
              transition={springSettle}
            >
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.div
                  key={images[active]?.path}
                  className="flex h-[86%] w-full items-end justify-center"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: dur.state }}
                >
                  <ProductImage
                    image={images[active]}
                    alt={images[active]?.alt || `${product.name} pack`}
                    priority={active === 0}
                    sizes="(min-width: 1024px) 640px, (min-width: 768px) 55vw, 100vw"
                    className="zoom-img h-full w-auto object-contain"
                  />
                </motion.div>
              </AnimatePresence>
            </motion.div>
          </motion.div>
        )}
        {!(many && !fine) && (
          <button
            type="button"
            onClick={activate}
            aria-pressed={fine ? zoom : undefined}
            aria-label={fine ? (zoom ? 'Zoom out' : 'Zoom in to read the pack') : 'Open the pack photo full screen'}
            className="absolute inset-0 h-full w-full"
          />
        )}
        <span className="pointer-events-none absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-control bg-chuna px-2.5 py-1.5 t-meta" aria-hidden>
          <ZoomIn size={16} strokeWidth={1.75} /> {fine ? (zoom ? 'Click to zoom out' : 'Click to read the pack') : 'Tap to zoom'}
        </span>
      </div>

      {many && (
        <>
          <div className="mt-3 flex justify-center gap-2 md:hidden" aria-hidden>
            {images.map((im, i) => <span key={im.path} className={`h-2 w-2 rounded-full ${i === active ? 'bg-neel' : 'bg-rule'}`} />)}
          </div>
          <ul className="mt-3 hidden gap-2 md:flex" aria-label="Photos">
            {images.map((im, i) => (
              <li key={im.path} className="relative">
                <button type="button" onClick={() => setActive(i)} aria-label={`Show photo ${i + 1}`} aria-current={i === active || undefined} className={`field-${color} block h-20 w-16`}>
                  <ProductImage image={im} alt="" sizes="64px" className="h-full w-full object-contain p-1" />
                </button>
                {i === active && <motion.span layoutId="thumb-marker" className="absolute inset-x-0 -bottom-2 h-0.5 bg-neel" transition={{ duration: dur.move, ease: ease.out }} />}
              </li>
            ))}
          </ul>
        </>
      )}

      <AnimatePresence>{sheet !== null && <ZoomSheet image={images[sheet]} name={product.name} color={color} onClose={() => setSheet(null)} />}</AnimatePresence>
    </div>
  );
});

function ZoomSheet({ image, name, color, onClose }) {
  const closeRef = useRef(null);
  useEffect(() => {
    const prev = document.activeElement;
    closeRef.current?.focus();
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      prev?.focus?.();
    };
  }, [onClose]);
  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={`${name}, full-screen photo`}
      className={`fixed inset-0 z-[85] field-${color}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: dur.state }}
    >
      <div className="h-full w-full overflow-auto" style={{ touchAction: 'pan-x pan-y pinch-zoom' }}>
        <img src={`${image.path}-1200.webp`} alt={image.alt || `${name} pack`} width="1200" height="1200" className="h-auto w-[200%] max-w-none" />
      </div>
      <button
        ref={closeRef}
        type="button"
        onClick={onClose}
        className="absolute right-3 top-[max(12px,env(safe-area-inset-top))] grid h-11 w-11 place-items-center rounded-control bg-chuna shadow-float"
        aria-label="Close full-screen photo"
      >
        <X size={20} strokeWidth={1.75} />
      </button>
    </motion.div>
  );
}
