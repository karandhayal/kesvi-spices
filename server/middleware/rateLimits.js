import { rateLimit } from 'express-rate-limit';
import config from '../config.js';

// In-memory limits are per Node process; Hostinger runs one process per site.
const make = (windowMs, limit, message) =>
  rateLimit({
    windowMs,
    limit: config.isTest ? 10_000 : limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: message || 'Too many requests. Please slow down and try again shortly.' },
  });

export const apiLimiter = make(60_000, 300);
export const authLimiter = make(10 * 60_000, 30, 'Too many login attempts. Please wait a few minutes.');
export const checkoutLimiter = make(60_000, 20);
export const formLimiter = make(60 * 60_000, 8, 'Too many submissions. Please try again later.');
export const couponLimiter = make(60_000, 10);
