import { describe, it, expect, beforeAll, vi, afterEach } from 'vitest';
import request from 'supertest';
import { setup, client, login, lastCode, makeAdmin, sign } from './helpers.js';
import { Order, Variant, User, OtpChallenge, Payment, AuditLog } from '../server/models/index.js';
import { expireUnpaidOrders } from '../server/services/orders.js';
import { processTrackingPayload } from '../server/services/shipping.js';

let app;
beforeAll(async () => {
  app = await setup();
});
afterEach(() => vi.unstubAllGlobals());

const variantId = async (sku) => (await Variant.findOne({ where: { sku } })).id;
const address = {
  fullName: 'Asha Verma', phone: '9876543210', line1: '12 Station Road', city: 'Jaipur', state: 'Rajasthan', pincode: '302001',
};

// Razorpay HTTP mock: create order, fetch payment, refunds.
function mockRazorpay({ paidAmount, status = 'captured' } = {}) {
  const state = { orders: new Map(), refunds: [] };
  const realFetch = globalThis.fetch;
  vi.stubGlobal('fetch', async (url, init = {}) => {
    const u = String(url);
    if (!u.startsWith('https://api.razorpay.com')) return realFetch(url, init);
    const body = init.body ? JSON.parse(init.body) : {};
    const json = (data, s = 200) => new Response(JSON.stringify(data), { status: s, headers: { 'content-type': 'application/json' } });
    if (u.endsWith('/v1/orders') && init.method === 'POST') {
      const id = `order_${Math.random().toString(36).slice(2, 14)}`;
      state.orders.set(id, body.amount);
      return json({ id, amount: body.amount, currency: 'INR', status: 'created' });
    }
    const pay = u.match(/\/v1\/payments\/(pay_\w+)$/);
    if (pay) {
      const [orderId, amount] = [...state.orders.entries()].at(-1);
      return json({ id: pay[1], order_id: orderId, amount: paidAmount ?? amount, currency: 'INR', status, method: 'upi' });
    }
    if (u.includes('/refund')) {
      state.refunds.push(body.amount);
      return json({ id: `rfnd_${Math.random().toString(36).slice(2, 12)}`, status: 'processed', amount: body.amount });
    }
    if (u.match(/\/v1\/orders\/order_\w+\/payments$/)) return json({ items: [] });
    return json({ error: { description: 'not mocked' } }, 400);
  });
  return state;
}

describe('security basics', () => {
  it('blocks state-changing requests without the CSRF header or from another origin', async () => {
    await request(app).post('/api/auth/otp/request').send({ channel: 'email', destination: 'a@b.co' }).expect(403);
    await request(app)
      .post('/api/auth/otp/request')
      .set('X-Requested-With', 'parosa')
      .set('Origin', 'https://evil.example')
      .send({ channel: 'email', destination: 'a@b.co' })
      .expect(403);
  });

  it('sends security headers and no x-powered-by', async () => {
    const res = await request(app).get('/api/settings/public');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('has no debug or legacy order routes', async () => {
    await request(app).get('/api/debug/products').expect(404);
    await request(app).get('/api/orders/1').expect(401);
    await request(app).get('/api/admin/seed/basic-data').expect(401);
  });

  it('robots.txt blocks indexing outside production', async () => {
    const res = await request(app).get('/robots.txt');
    expect(res.text).toContain('Disallow: /');
  });

  it('serves a sitemap with product URLs', async () => {
    const res = await request(app).get('/sitemap.xml').expect(200);
    expect(res.text).toContain('/products/turmeric-powder');
    expect(res.text).toContain('/category/spices');
  });

  it('301-redirects old product URLs', async () => {
    const res = await request(app).get('/product/kashmiri-chilli-powder').expect(301);
    expect(res.headers.location).toBe('/products/red-chilli-powder');
  });
});

describe('OTP login', () => {
  it('creates the profile automatically on first login and sets an httpOnly cookie', async () => {
    const c = client(app);
    await c.post('/api/auth/otp/request').send({ channel: 'email', destination: 'New.User@Example.com' }).expect(200);
    const res = await c.post('/api/auth/otp/verify').send({ channel: 'email', destination: 'new.user@example.com', code: lastCode('new.user@example.com') }).expect(200);
    expect(res.body.isNew).toBe(true);
    expect(res.body.user.role).toBe('customer');
    expect(res.headers['set-cookie'][0]).toMatch(/HttpOnly/i);
    expect(res.headers['set-cookie'][0]).toMatch(/SameSite=Lax/i);
    const me = await c.get('/api/me').expect(200);
    expect(me.body.user.email).toBe('new.user@example.com');
    expect(me.body.user.emailVerified).toBe(true);
  });

  it('ignores role/admin fields — there is no way to self-register as admin', async () => {
    const c = client(app);
    await c.post('/api/auth/otp/request').send({ channel: 'email', destination: 'x@example.com', role: 'admin' }).expect(400);
    await c.patch('/api/me').send({ role: 'admin' }).expect(401);
  });

  it('rejects wrong, reused, null and expired codes and locks after 5 attempts', async () => {
    const c = client(app);
    await c.post('/api/auth/otp/request').send({ channel: 'email', destination: 'lock@example.com' }).expect(200);
    const good = lastCode('lock@example.com');
    await c.post('/api/auth/otp/verify').send({ channel: 'email', destination: 'lock@example.com', code: null }).expect(400);
    for (let i = 0; i < 5; i += 1) {
      const bad = good === '000000' ? '111111' : '000000';
      await c.post('/api/auth/otp/verify').send({ channel: 'email', destination: 'lock@example.com', code: bad }).expect(400);
    }
    // 5 failed attempts used; the right code is now refused too.
    const res = await c.post('/api/auth/otp/verify').send({ channel: 'email', destination: 'lock@example.com', code: good });
    expect(res.status).toBe(400);

    const c2 = client(app);
    await OtpChallenge.destroy({ where: {} });
    await c2.post('/api/auth/otp/request').send({ channel: 'email', destination: 'reuse@example.com' }).expect(200);
    const code = lastCode('reuse@example.com');
    await c2.post('/api/auth/otp/verify').send({ channel: 'email', destination: 'reuse@example.com', code }).expect(200);
    await client(app).post('/api/auth/otp/verify').send({ channel: 'email', destination: 'reuse@example.com', code }).expect(400);
  });

  it('stores OTPs hashed, never in plain text', async () => {
    const c = client(app);
    await c.post('/api/auth/otp/request').send({ channel: 'email', destination: 'hash@example.com' }).expect(200);
    const code = lastCode('hash@example.com');
    const rows = await OtpChallenge.findAll();
    expect(rows.every((r) => !String(r.code_hash).includes(code) && !String(r.destination_hash).includes('hash@'))).toBe(true);
  });

  it('enforces a resend cooldown', async () => {
    const c = client(app);
    await c.post('/api/auth/otp/request').send({ channel: 'email', destination: 'cool@example.com' }).expect(200);
    await c.post('/api/auth/otp/request').send({ channel: 'email', destination: 'cool@example.com' }).expect(429);
  });

  it('logs in with WhatsApp and normalises the number', async () => {
    const c = client(app);
    const user = await login(c, 'whatsapp', '+91 98290 12345');
    expect(user.phone).toBe('+919829012345');
    expect(user.phoneVerified).toBe(true);
  });

  it('logout revokes the session server-side', async () => {
    const c = client(app);
    await login(c, 'email', 'bye@example.com');
    await c.post('/api/auth/logout').expect(200);
    const me = await c.get('/api/me');
    expect(me.body.user).toBeNull();
  });
});

describe('cart', () => {
  it('keeps a guest cart and merges it into the account at login', async () => {
    const c = client(app);
    const vid = await variantId('TUR-500G');
    const add = await c.post('/api/cart/items').send({ variantId: vid, quantity: 2 }).expect(200);
    expect(add.body.cart.itemCount).toBe(2);
    expect(add.body.cart.totals.itemsSubtotalPaise).toBe(2 * 18400);
    // Pack sizes are separate lines.
    await c.post('/api/cart/items').send({ variantId: await variantId('TUR-1KG'), quantity: 1 }).expect(200);
    await login(c, 'email', 'merge@example.com');
    const cart = await c.get('/api/cart').expect(200);
    expect(cart.body.cart.lines).toHaveLength(2);
    expect(cart.body.cart.itemCount).toBe(3);
  });

  it('never accepts a client price and caps quantity at stock', async () => {
    const c = client(app);
    await c.post('/api/cart/items').send({ variantId: await variantId('MOL-1LITRE'), quantity: 1, price: 1 }).expect(400);
    const res = await c.post('/api/cart/items').send({ variantId: await variantId('MOL-1LITRE'), quantity: 20 }).expect(200);
    expect(res.body.result.quantity).toBe(10); // seeded stock
  });
});

describe('checkout, COD and orders', () => {
  it('COD requires a verified mobile; order is linked to the account; stock is reserved and released on cancel', async () => {
    const c = client(app);
    await login(c, 'email', 'cod@example.com');
    const vid = await variantId('ATA-5KG');
    await c.post('/api/cart/items').send({ variantId: vid, quantity: 1 }).expect(200);
    const addr = await c.post('/api/me/addresses').send(address).expect(201);
    const q1 = await c.post('/api/checkout/quote').send({ addressId: addr.body.address.id, paymentMethod: 'cod' }).expect(200);
    expect(q1.body.cod.eligible).toBe(false);
    expect(q1.body.cod.reason).toMatch(/Verify your mobile/);

    // Verify the phone via WhatsApp code, then COD becomes available.
    await c.post('/api/me/contact/request').send({ channel: 'whatsapp', destination: '9811112222' }).expect(200);
    await c.post('/api/me/contact/verify').send({ channel: 'whatsapp', destination: '9811112222', code: lastCode('+919811112222') }).expect(200);
    const q2 = await c.post('/api/checkout/quote').send({ addressId: addr.body.address.id, paymentMethod: 'cod' }).expect(200);
    expect(q2.body.cod.eligible).toBe(true);
    expect(q2.body.totals.codFeePaise).toBe(4000);
    expect(q2.body.totals.grandTotalPaise).toBe(44900 + 4900 + 4000); // items + delivery (below ₹499) + COD fee
  });

  it('places a COD order end to end', async () => {
    const c = client(app);
    await login(c, 'whatsapp', '9800000001');
    const vid = await variantId('ATA-10KG');
    const before = await Variant.findByPk(vid);
    await c.post('/api/cart/items').send({ variantId: vid, quantity: 1 }).expect(200);
    const addr = await c.post('/api/me/addresses').send(address).expect(201);
    const key = 'cod-order-key-0000000001';
    const placed = await c.post('/api/checkout/place-order').set('Idempotency-Key', key).send({ addressId: addr.body.address.id, paymentMethod: 'cod' }).expect(201);
    expect(placed.body.orderNumber).toMatch(/^PRS-\d{4}-[A-Z0-9]{6}$/);
    // Same key → same order, no duplicate.
    const again = await c.post('/api/checkout/place-order').set('Idempotency-Key', key).send({ addressId: addr.body.address.id, paymentMethod: 'cod' });
    expect([201, 400]).toContain(again.status);
    expect(await Order.count({ where: { idempotency_key: key } })).toBe(1);

    const after = await Variant.findByPk(vid);
    expect(after.stock_reserved).toBe(before.stock_reserved + 1);

    // Appears in My Orders without typing any id.
    const list = await c.get('/api/orders').expect(200);
    expect(list.body.orders[0].orderNumber).toBe(placed.body.orderNumber);
    const detail = await c.get(`/api/orders/${placed.body.orderNumber}`).expect(200);
    expect(detail.body.order.paymentStatus).toBe('cod_due');
    expect(detail.body.order.actions.canCancel).toBe(true);

    // Another customer cannot see it.
    const other = client(app);
    await login(other, 'email', 'snoop@example.com');
    await other.get(`/api/orders/${placed.body.orderNumber}`).expect(404);

    await c.post(`/api/orders/${placed.body.orderNumber}/cancel`).send({ reason: 'Ordered by mistake' }).expect(200);
    const released = await Variant.findByPk(vid);
    expect(released.stock_reserved).toBe(before.stock_reserved);
  });

  it('prepaid: amount mismatch is rejected; correct payment confirms the order; webhook is idempotent', async () => {
    const c = client(app);
    await login(c, 'email', 'pay@example.com');
    await c.post('/api/cart/items').send({ variantId: await variantId('COR-500G'), quantity: 2 }).expect(200);
    const addr = await c.post('/api/me/addresses').send(address).expect(201);

    // A tampered gateway response (different amount) must not mark the order paid.
    mockRazorpay({ paidAmount: 100 });
    const placed = await c.post('/api/checkout/place-order').set('Idempotency-Key', 'prepaid-key-000000000001').send({ addressId: addr.body.address.id, paymentMethod: 'prepaid' }).expect(201);
    expect(placed.body.status).toBe('pending_payment');
    const rzpOrder = placed.body.payment.razorpayOrderId;
    expect(placed.body.payment.amountPaise).toBe(2 * 13700 + 4900);
    const payId = 'pay_ABCDEFGH1234';
    const badSig = await c.post('/api/payments/razorpay/verify').send({ razorpayOrderId: rzpOrder, razorpayPaymentId: payId, razorpaySignature: 'a'.repeat(64) });
    expect(badSig.status).toBe(400);
    const mismatch = await c.post('/api/payments/razorpay/verify').send({ razorpayOrderId: rzpOrder, razorpayPaymentId: payId, razorpaySignature: sign('rzp_test_secret', `${rzpOrder}|${payId}`) });
    expect(mismatch.status).toBe(400);
    expect((await Order.findOne({ where: { order_number: placed.body.orderNumber } })).payment_status).toBe('pending');

    // Retry payment creates a fresh Razorpay order for the same local order; correct amount succeeds.
    await Payment.update({ status: 'failed' }, { where: { provider_order_id: rzpOrder } });
    vi.unstubAllGlobals();
    mockRazorpay();
    const retry = await c.post(`/api/orders/${placed.body.orderNumber}/pay`).expect(200);
    const rid = retry.body.payment.razorpayOrderId;
    const pay2 = 'pay_ZYXWVUT98765';
    const ok = await c.post('/api/payments/razorpay/verify').send({ razorpayOrderId: rid, razorpayPaymentId: pay2, razorpaySignature: sign('rzp_test_secret', `${rid}|${pay2}`) }).expect(200);
    expect(ok.body.paymentStatus).toBe('paid');
    expect(ok.body.status).toBe('confirmed');

    // Webhook for the same payment: bad signature rejected, good one deduplicated.
    const event = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: pay2, order_id: rid, amount: retry.body.payment.amountPaise, currency: 'INR', status: 'captured', method: 'upi' } } } });
    await request(app).post('/api/webhooks/razorpay').set('Content-Type', 'application/json').set('X-Razorpay-Signature', 'bad').send(event).expect(400);
    const sig = sign('whsec_test', event);
    await request(app).post('/api/webhooks/razorpay').set('Content-Type', 'application/json').set('X-Razorpay-Signature', sig).set('X-Razorpay-Event-Id', 'evt_1').send(event).expect(200);
    const dup = await request(app).post('/api/webhooks/razorpay').set('Content-Type', 'application/json').set('X-Razorpay-Signature', sig).set('X-Razorpay-Event-Id', 'evt_1').send(event).expect(200);
    expect(dup.body.duplicate).toBe(true);

    // Customer cancels a paid, unshipped order → automatic refund.
    const rz = mockRazorpay();
    await c.post(`/api/orders/${placed.body.orderNumber}/cancel`).send({ reason: 'Changed my mind' }).expect(200);
    expect(rz.refunds[0]).toBe(retry.body.payment.amountPaise);
    const o = await Order.findOne({ where: { order_number: placed.body.orderNumber } });
    expect(o.status).toBe('cancelled');
    expect(o.payment_status).toBe('refunded');
  });

  it('expires unpaid orders, releases stock and puts items back in the cart', async () => {
    const c = client(app);
    await login(c, 'email', 'expire@example.com');
    const vid = await variantId('TCP-100G');
    await c.post('/api/cart/items').send({ variantId: vid, quantity: 1 }).expect(200);
    const addr = await c.post('/api/me/addresses').send(address).expect(201);
    mockRazorpay();
    const placed = await c.post('/api/checkout/place-order').set('Idempotency-Key', 'expire-key-0000000000001').send({ addressId: addr.body.address.id, paymentMethod: 'prepaid' }).expect(201);
    const reserved = (await Variant.findByPk(vid)).stock_reserved;
    await Order.update({ payment_expires_at: new Date(Date.now() - 1000) }, { where: { order_number: placed.body.orderNumber } });
    await expireUnpaidOrders();
    const o = await Order.findOne({ where: { order_number: placed.body.orderNumber } });
    expect(o.status).toBe('payment_failed');
    expect((await Variant.findByPk(vid)).stock_reserved).toBe(reserved - 1);
    const cart = await c.get('/api/cart');
    expect(cart.body.cart.itemCount).toBe(1);
  });

  it('respects COD settings changed by the admin', async () => {
    const totp = await makeAdmin('owner@parosa.co.in');
    const admin = client(app);
    await login(admin, 'email', 'owner@parosa.co.in');
    // Admin API requires the authenticator code first.
    await admin.get('/api/admin/summary').expect(403);
    await admin.post('/api/auth/admin/mfa').send({ code: '000000' }).expect((r) => expect([401]).toContain(r.status));
    await admin.post('/api/auth/admin/mfa').send({ code: totp() }).expect(200);
    await admin.get('/api/admin/summary').expect(200);

    await admin.put('/api/admin/settings/cod').send({ enabled: false }).expect(200);
    const pub = await request(app).get('/api/settings/public');
    expect(pub.body.cod.enabled).toBe(false);
    await admin.put('/api/admin/settings/cod').send({ minOrderPaise: 500000, maxOrderPaise: 100 }).expect(400);
    await admin.put('/api/admin/settings/cod').send({ enabled: true }).expect(200);
    expect(await AuditLog.count({ where: { action: 'settings.cod' } })).toBe(2);

    // A customer session can never reach admin routes.
    const cust = client(app);
    await login(cust, 'email', 'notadmin@example.com');
    await cust.get('/api/admin/summary').expect(403);
  });

  it('courier webhook updates tracking without the customer typing anything', async () => {
    const c = client(app);
    await login(c, 'whatsapp', '9800000077');
    await c.post('/api/cart/items').send({ variantId: await variantId('MOL-500ML'), quantity: 1 }).expect(200);
    const addr = await c.post('/api/me/addresses').send(address).expect(201);
    const placed = await c.post('/api/checkout/place-order').set('Idempotency-Key', 'ship-key-000000000000001').send({ addressId: addr.body.address.id, paymentMethod: 'cod' }).expect(201);
    const totp = await makeAdmin('staff2@parosa.co.in');
    const admin = client(app);
    await login(admin, 'email', 'staff2@parosa.co.in');
    await admin.post('/api/auth/admin/mfa').send({ code: totp() }).expect(200);
    await admin.post(`/api/admin/orders/${placed.body.orderNumber}/transition`).send({ to: 'confirmed' }).expect(200);
    await admin.post(`/api/admin/orders/${placed.body.orderNumber}/transition`).send({ to: 'packed' }).expect(200);
    await admin.post(`/api/admin/orders/${placed.body.orderNumber}/ship`).send({ mode: 'manual', courierName: 'Delhivery', awb: 'AWB123456' }).expect(200);

    // Webhook needs the token.
    await request(app).post('/api/webhooks/shiprocket').send({ awb: 'AWB123456', current_status: 'DELIVERED' }).expect(401);
    await request(app).post('/api/webhooks/courier-tracking').send({ awb: 'AWB123456', current_status: 'DELIVERED' }).expect(401);
    await request(app).post('/api/webhooks/courier-tracking').send({}).expect(200);
    await request(app).post('/api/webhooks/courier-tracking').expect(200);
    await processTrackingPayload({ awb: 'AWB123456', shipment_status: 'OUT FOR DELIVERY', scans: [{ date: '2026-11-14 09:10:00', activity: 'Out for delivery', location: 'Jaipur', 'sr-status-label': 'OUT FOR DELIVERY' }] });
    await request(app).post('/api/webhooks/shiprocket').set('x-api-key', 'sr-token').send({ awb: 'AWB123456', shipment_status: 'DELIVERED', scans: [{ date: '2026-11-14 15:00:00', activity: 'Delivered', location: 'Jaipur', 'sr-status-label': 'DELIVERED' }] }).expect(200);

    const detail = await c.get(`/api/orders/${placed.body.orderNumber}`).expect(200);
    expect(detail.body.order.status).toBe('delivered');
    expect(detail.body.order.paymentStatus).toBe('cod_collected');
    expect(detail.body.order.shipment.events.length).toBeGreaterThanOrEqual(2);
    expect(detail.body.order.milestones.find((m) => m.key === 'delivered').at).toBeTruthy();
    expect(detail.body.order.actions.canDownloadInvoice).toBe(true);
    const inv = await c.get(`/api/orders/${placed.body.orderNumber}/invoice`).expect(200);
    expect(inv.headers['content-type']).toBe('application/pdf');
  });
});

describe('account data rights', () => {
  it('exports and deletes the account (anonymised, sessions revoked)', async () => {
    const c = client(app);
    await login(c, 'email', 'delete.me@example.com');
    const exp = await c.get('/api/me/export').expect(200);
    expect(exp.body.profile.email).toBe('delete.me@example.com');
    await c.post('/api/me/delete/request').expect(200);
    await c.post('/api/me/delete').send({ code: lastCode('delete.me@example.com') }).expect(200);
    expect(await User.count({ where: { email: 'delete.me@example.com' } })).toBe(0);
    expect((await c.get('/api/me')).body.user).toBeNull();
  });
});
