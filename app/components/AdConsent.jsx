import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { allowAds, declineAds, getConsent, initPixel, track } from '../lib/pixel.js';

// Loads the Meta Pixel (when META_PIXEL_ID is set), tracks page views on navigation, and
// asks once whether ad-measurement cookies are allowed. Nothing is sent to Meta before a yes.
export function AdConsent({ pixelId }) {
  const location = useLocation();
  const [ask, setAsk] = useState(false);

  useEffect(() => {
    if (!pixelId) return;
    initPixel(pixelId);
    setAsk(getConsent() === null);
  }, [pixelId]);

  useEffect(() => {
    if (pixelId) track('PageView');
  }, [pixelId, location.pathname]);

  if (!pixelId || !ask || location.pathname.startsWith('/admin')) return null;
  return (
    <div role="region" aria-label="Cookie choice" className="fixed inset-x-0 bottom-0 z-[60] border-t border-dhundh bg-chuna p-4 shadow-[0_-4px_16px_rgba(0,0,0,0.08)]">
      <div className="page flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <p className="max-w-[70ch] text-[0.9375rem]">
          May we use cookies to measure our Facebook and Instagram ads? It helps us show fewer, better ads. The shop works the same either way.{' '}
          <Link to="/privacy" className="underline">Privacy policy</Link>
        </p>
        <div className="flex shrink-0 gap-2">
          <button type="button" className="min-h-11 rounded-control px-4 font-semibold text-neel hover:bg-dhundh" onClick={() => { declineAds(); setAsk(false); }}>
            No thanks
          </button>
          <button type="button" className="min-h-11 rounded-control bg-neel px-4 font-semibold text-chuna hover:bg-neel-soft" onClick={() => { allowAds(); setAsk(false); }}>
            Allow
          </button>
        </div>
      </div>
    </div>
  );
}
