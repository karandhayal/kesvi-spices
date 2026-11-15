import crypto from 'node:crypto';
import request from 'supertest';
import * as OTPAuth from 'otpauth';
import { createApp } from '../server/app.js';
import { createMigrator } from '../server/db/migrator.js';
import { seedCatalogue } from '../server/db/seed-catalogue.js';
import { outbox } from '../server/lib/outbox.js';
import { User } from '../server/models/index.js';
import { encryptSecret, newTotp } from '../server/services/auth.js';

export async function setup() {
  await createMigrator().up();
  await seedCatalogue({ stock: 10 });
  return createApp({ ssr: false });
}

// supertest agent that keeps cookies and always sends the CSRF header.
export function client(app) {
  const agent = request.agent(app);
  const wrap = (method) => (url) => agent[method](url).set('X-Requested-With', 'parosa');
  return { get: wrap('get'), post: wrap('post'), patch: wrap('patch'), put: wrap('put'), delete: wrap('delete'), raw: agent };
}

export function lastCode(to) {
  for (let i = outbox.length - 1; i >= 0; i -= 1) {
    const m = outbox[i];
    if (m.to === to) return (m.subject || m.text).match(/\d{6}/)[0];
  }
  throw new Error(`no code for ${to}`);
}

let ipCounter = 1;
export async function login(c, channel, destination) {
  const ip = `10.0.${Math.floor(ipCounter / 250)}.${ipCounter++ % 250}`;
  await c.post('/api/auth/otp/request').set('X-Forwarded-For', ip).send({ channel, destination }).expect(200);
  const to = channel === 'whatsapp' ? `+91${destination.replace(/\D/g, '').slice(-10)}` : destination;
  const res = await c.post('/api/auth/otp/verify').send({ channel, destination, code: lastCode(to) });
  if (res.status !== 200) throw new Error(`login failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.user;
}

export async function makeAdmin(email) {
  const { base32 } = newTotp(email);
  await User.create({ email, email_verified_at: new Date(), role: 'admin', totp_secret_enc: encryptSecret(base32), totp_enabled_at: new Date() });
  return () => new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(base32), digits: 6, period: 30 }).generate();
}

export const sign = (secret, data) => crypto.createHmac('sha256', secret).update(data).digest('hex');
export { outbox };
