import crypto from 'node:crypto';
import config from '../config.js';

export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
export const hmac = (value) => crypto.createHmac('sha256', config.secret).update(String(value)).digest('hex');
export const safeEqual = (a, b) => {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
};
export const otpCode = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');

// Public, non-sequential order reference such as PRS-2611-7K4QX9.
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export function orderNumber(date = new Date()) {
  const yy = String(date.getUTCFullYear()).slice(2);
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  let tail = '';
  for (let i = 0; i < 6; i += 1) tail += ALPHABET[crypto.randomInt(0, ALPHABET.length)];
  return `PRS-${yy}${mm}-${tail}`;
}
