import { createContext, useCallback, useContext, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

const ToastCtx = createContext({ toast: () => {}, announce: () => {} });

// Toasts for confirmations/errors plus one polite live region for screen readers.
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const [message, setMessage] = useState('');
  const id = useRef(0);
  const announce = useCallback((text) => {
    setMessage('');
    setTimeout(() => setMessage(text), 30);
  }, []);
  const toast = useCallback((text, { tone = 'info', ms = 3500 } = {}) => {
    const key = ++id.current;
    setItems((xs) => [...xs.slice(-2), { key, text, tone }]);
    announce(text);
    setTimeout(() => setItems((xs) => xs.filter((x) => x.key !== key)), ms);
  }, [announce]);
  return (
    <ToastCtx.Provider value={{ toast, announce }}>
      {children}
      <div aria-live="polite" aria-atomic="true" className="sr-only">{message}</div>
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[90] flex flex-col items-center gap-2 px-4 md:bottom-6">
        <AnimatePresence initial={false}>
          {items.map((t) => (
            <motion.div
              key={t.key}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className={`pointer-events-auto max-w-md rounded-control px-4 py-3 text-[0.9375rem] font-medium shadow-float ${t.tone === 'error' ? 'bg-mirch text-chuna' : 'bg-neel text-chuna'}`}
              role={t.tone === 'error' ? 'alert' : undefined}
            >
              {t.text}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);
