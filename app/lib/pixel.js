// Meta Pixel, loaded only after the visitor allows ad-measurement cookies.
// Purchase uses the same event ID as the server's Conversions API event, so Meta counts it once.
const COOKIE = 'parosa_consent';
let pixelId = null;
let loaded = false;
let initialised = false;
// Events fired by pages before the root has set up the pixel (child effects run first).
const early = [];

export function getConsent() {
  if (typeof document === 'undefined') return null;
  const m = document.cookie.match(/(?:^|;\s*)parosa_consent=(yes|no)/);
  return m ? m[1] : null;
}

function writeConsent(value) {
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${COOKIE}=${value}; Max-Age=${180 * 86400}; Path=/; SameSite=Lax${secure}`;
}

function load() {
  if (loaded || !pixelId || typeof window === 'undefined') return;
  loaded = true;
  const w = window;
  if (!w.fbq) {
    // Meta's standard queue stub: calls made before the script arrives are replayed by it.
    const n = function fbq(...args) {
      if (n.callMethod) n.callMethod(...args);
      else n.queue.push(args);
    };
    w.fbq = n;
    if (!w._fbq) w._fbq = n;
    n.push = n;
    n.loaded = true;
    n.version = '2.0';
    n.queue = [];
  }
  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://connect.facebook.net/en_US/fbevents.js';
  document.head.appendChild(s);
  w.fbq('init', pixelId);
}

export function initPixel(id) {
  pixelId = id || null;
  initialised = true;
  if (pixelId && getConsent() === 'yes') {
    load();
    for (const args of early.splice(0)) send(...args);
  } else early.length = 0;
}

export function allowAds() {
  writeConsent('yes');
  load();
  track('PageView');
}

export function declineAds() {
  writeConsent('no');
}

function send(event, params, eventId) {
  if (eventId) window.fbq('track', event, params || {}, { eventID: eventId });
  else window.fbq('track', event, params || {});
}

export function track(event, params, eventId) {
  if (typeof window === 'undefined') return;
  if (!initialised) {
    if (early.length < 20) early.push([event, params, eventId]);
    return;
  }
  if (loaded && window.fbq) send(event, params, eventId);
}

export const rupeesValue = (paise) => Math.round(Number(paise || 0)) / 100;
