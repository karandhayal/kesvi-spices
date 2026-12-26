import { describe, it, expect, beforeAll } from 'vitest';
import * as OTPAuth from 'otpauth';
import config from '../server/config.js';
import { setup, client, login, makeAdmin } from './helpers.js';

let app;
beforeAll(async () => {
  app = await setup();
});

describe('owner admin setup from the browser', () => {
  it('promotes the owner email, sets up the authenticator once, and opens the dashboard', async () => {
    config.ownerEmail = 'owner@parosa.co.in';
    const c = client(app);
    const user = await login(c, 'email', 'owner@parosa.co.in');
    expect(user.role).toBe('admin');
    let me = (await c.get('/api/me').expect(200)).body.user;
    expect(me.mfaSetupNeeded).toBe(true);
    expect(me.mfaVerified).toBe(false);
    await c.get('/api/admin/summary').expect(403);

    const { setupKey } = (await c.post('/api/auth/admin/mfa/setup').expect(200)).body;
    const code = new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(setupKey), digits: 6, period: 30 }).generate();
    await c.post('/api/auth/admin/mfa').send({ code }).expect(200);
    me = (await c.get('/api/me').expect(200)).body.user;
    expect(me.mfaSetupNeeded).toBe(false);
    expect(me.mfaVerified).toBe(true);
    await c.get('/api/admin/summary').expect(200);
    // Setup is closed once confirmed.
    await c.post('/api/auth/admin/mfa/setup').expect(403);
  });

  it('does not promote other emails, and customers cannot start setup', async () => {
    config.ownerEmail = 'owner@parosa.co.in';
    const c = client(app);
    const user = await login(c, 'email', 'someone@example.com');
    expect(user.role).toBe('customer');
    await c.post('/api/auth/admin/mfa/setup').expect(403);
  });

  it('existing admins with an authenticator cannot replace it from the browser', async () => {
    await makeAdmin('boss@parosa.co.in');
    const c = client(app);
    await login(c, 'email', 'boss@parosa.co.in');
    await c.post('/api/auth/admin/mfa/setup').expect(403);
    config.ownerEmail = '';
  });
});
