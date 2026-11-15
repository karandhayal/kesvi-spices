import config from '../config.js';
import { resolveSession } from '../services/auth.js';
import { forbidden, unauthorized } from '../lib/errors.js';

// __Host- cookies must be Secure, Path=/ and have no Domain: they cannot be set or
// overwritten by any subdomain. Plain names are used on http://localhost.
export const SESSION_COOKIE = config.isProd ? '__Host-parosa_sid' : 'parosa_sid';
export const CART_COOKIE = config.isProd ? '__Host-parosa_cart' : 'parosa_cart';

export const cookieOptions = (maxAgeMs) => ({
  httpOnly: true,
  secure: config.isProd,
  sameSite: 'lax',
  path: '/',
  ...(maxAgeMs ? { maxAge: maxAgeMs } : {}),
});

export async function loadSession(req, _res, next) {
  try {
    const session = await resolveSession(req.cookies?.[SESSION_COOKIE]);
    req.session = session || null;
    req.user = session?.user || null;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireAuth(req, _res, next) {
  if (!req.user) return next(unauthorized());
  next();
}

// Staff/admin routes need the role AND a second factor on this session.
export function requireAdmin(...roles) {
  const allowed = roles.length ? roles : ['admin'];
  return (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    if (!allowed.includes(req.user.role)) return next(forbidden());
    if (!req.session?.mfa_verified_at) return next(forbidden('Enter your authenticator code to continue.'));
    next();
  };
}
