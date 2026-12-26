import crypto from 'node:crypto';
import helmet from 'helmet';
import config from '../config.js';
import { forbidden } from '../lib/errors.js';

// A fresh nonce per response; React Router's inline hydration scripts carry it.
export function cspNonce(_req, res, next) {
  res.locals.cspNonce = crypto.randomBytes(16).toString('base64');
  next();
}

// CSP compatible with Razorpay Standard Checkout. Fonts are self-hosted.
// In development Vite injects its own inline scripts, so CSP is report-free/off there.
export const securityHeaders = helmet({
  contentSecurityPolicy: config.env === 'development' ? false : {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      // connect.facebook.net + www.facebook.com: the Meta Pixel, loaded only after the visitor allows ad cookies.
      scriptSrc: ["'self'", (_req, res) => `'nonce-${res.locals.cspNonce}'`, 'https://checkout.razorpay.com', 'https://connect.facebook.net'],
      frameSrc: ['https://api.razorpay.com', 'https://checkout.razorpay.com'],
      connectSrc: ["'self'", 'https://api.razorpay.com', 'https://lumberjack.razorpay.com', 'https://checkout.razorpay.com', 'https://www.facebook.com', 'https://connect.facebook.net'],
      imgSrc: ["'self'", 'data:', 'blob:', 'https://*.razorpay.com', 'https://www.facebook.com'],
      styleSrc: ["'self'", "'unsafe-inline'"],
      fontSrc: ["'self'"],
      frameAncestors: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      objectSrc: ["'none'"],
      ...(config.isProd ? { upgradeInsecureRequests: [] } : {}),
    },
  },
  strictTransportSecurity: config.isProd ? { maxAge: 31536000, includeSubDomains: true } : false,
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  crossOriginEmbedderPolicy: false,
});

export function permissionsPolicy(_req, res, next) {
  res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(), microphone=(), payment=(self "https://checkout.razorpay.com" "https://api.razorpay.com")');
  next();
}

// CSRF defence for cookie-authenticated requests:
// 1) every state-changing API call must carry the X-Requested-With header (a custom
//    header cannot be sent cross-site without a CORS preflight, which we never allow);
// 2) if the browser sends Origin, it must be our own origin.
const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);
export function csrfGuard(req, _res, next) {
  if (SAFE.has(req.method)) return next();
  if (req.get('x-requested-with') !== 'parosa') return next(forbidden('Request blocked.'));
  const origin = req.get('origin');
  if (origin && origin !== config.appUrl) return next(forbidden('Request blocked.'));
  const site = req.get('sec-fetch-site');
  if (site && !['same-origin', 'none'].includes(site)) return next(forbidden('Request blocked.'));
  next();
}
