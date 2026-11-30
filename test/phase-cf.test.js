// Phases C–F: reminders, back in stock, unsubscribe, rewards and referrals, analytics,
// customer segments, shipping exceptions, frequently bought together.
import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { setup, client, login, makeAdmin, outbox } from './helpers.js';
import { Cart, Notification, Order, PointsEntry, Product, Shipment, User, Variant, sequelize } from '../server/models/index.js';
import { processTrackingPayload } from '../server/services/shipping.js';
import { runReminders, unsubscribeToken, remindAbandonedCarts, sendBackInStock } from '../server/services/reminders.js';
import { balance, expirePoints, referralCode, parseReferralCode, attachReferral } from '../server/services/rewards.js';
import { resetPairs } from '../server/services/analytics.js';
import { boughtTogether } from '../server/services/catalogue.js';

let app;
let admin;
beforeAll(async () => {
  app = await setup();
  const totp = await makeAdmin('owner2@parosa.co.in');
  admin = client(app);
  await login(admin, 'email', 'owner2@parosa.co.in');
  await admin.post('/api/auth/admin/mfa').send({ code: totp() }).expect(200);
  await admin.put('/api/admin/settings/cod').send({ maxOpenOrdersPerCustomer: 20, minOrderPaise: 0 }).expect(200);
});

const address = { fullName: 'Ravi Kumar', phone: '9876500000', line1: '4 Mill Road', city: 'Jodhpur', state: 'Rajasthan', pincode: '342001' };
const variantId = async (sku) => (await Variant.findOne({ where: { sku } })).id;
let seq = 1;

async function order(c, skus, { usePoints = false } = {}) {
  for (const sku of skus) await c.post('/api/cart/items').send({ variantId: await variantId(sku), quantity: 1 }).expect(200);
  const addr = await c.post('/api/me/addresses').send(address).expect(201);
  const res = await c.post('/api/checkout/place-order').set('Idempotency-Key', `cf-order-key-${String(seq++).padStart(10, '0')}`).send({ addressId: addr.body.address.id, paymentMethod: 'cod', usePoints });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.orderNumber;
}
async function deliver(n) {
  for (const to of ['confirmed', 'packed']) await admin.post(`/api/admin/orders/${n}/transition`).send({ to }).expect(200);
  const awb = `AWBCF${seq++}`;
  await admin.post(`/api/admin/orders/${n}/ship`).send({ mode: 'manual', courierName: 'Delhivery', awb }).expect(200);
  await processTrackingPayload({ awb, shipment_status: 'DELIVERED', scans: [] });
  return awb;
}

describe('rewards', () => {
  it('earns on delivery, spends at checkout within the cap, and gives points back on cancel', async () => {
    await admin.put('/api/admin/settings/rewards').send({ enabled: true, pointsPer100Rupees: 10, pointValuePaise: 100, minRedeemPoints: 20, maxRedeemPercent: 50, expiryDays: 365 }).expect(200);
    const c = client(app);
    const user = await login(c, 'whatsapp', '9820000001');
    const n1 = await order(c, ['TUR-1KG']); // ₹367 of goods
    expect(await balance(user.id)).toBe(0); // nothing until delivered
    await deliver(n1);
    expect(await balance(user.id)).toBe(36); // floor(367 / 100 × 10)

    // Quote shows what can be used; a 100g pack (₹38) caps points at 50% → 19 points.
    await c.post('/api/cart/items').send({ variantId: await variantId('TUR-100G'), quantity: 1 }).expect(200);
    const addr = (await c.get('/api/me/addresses')).body.addresses[0];
    const q = await c.post('/api/checkout/quote').send({ addressId: addr.id, paymentMethod: 'cod', usePoints: true }).expect(200);
    expect(q.body.rewards).toMatchObject({ enabled: true, balance: 36, usablePoints: 19, usableValuePaise: 1900, applied: true });
    expect(q.body.totals.pointsDiscountPaise).toBe(1900);

    const placed = await c.post('/api/checkout/place-order').set('Idempotency-Key', `cf-order-key-${String(seq++).padStart(10, '0')}`).send({ addressId: addr.id, paymentMethod: 'cod', usePoints: true }).expect(201);
    const o2 = await Order.findOne({ where: { order_number: placed.body.orderNumber } });
    expect(o2.points_redeemed).toBe(19);
    expect(o2.points_discount_paise).toBe(1900);
    expect(await balance(user.id)).toBe(17);

    // Customer cancels → points come back, once.
    await c.post(`/api/orders/${placed.body.orderNumber}/cancel`).send({ reason: 'Ordered by mistake' }).expect(200);
    expect(await balance(user.id)).toBe(36);
    const rewardsPage = await c.get('/api/me/rewards').expect(200);
    expect(rewardsPage.body.history.map((h) => h.kind)).toEqual(expect.arrayContaining(['earn', 'redeem', 'reverse_redeem']));
  });

  it('pays both sides of a referral on the friend’s first delivered order, and ignores self-referral', async () => {
    await admin.put('/api/admin/settings/rewards').send({ referralEnabled: true, referrerPoints: 100, refereePoints: 50 }).expect(200);
    const ref = client(app);
    const referrer = await login(ref, 'whatsapp', '9820000002');
    expect(parseReferralCode(referralCode(referrer.id))).toBe(referrer.id);

    // A visit with ?ref= sets a cookie; the new account made after it is linked.
    const friend = client(app);
    await friend.get(`/?ref=${referralCode(referrer.id)}`);
    const f = await login(friend, 'whatsapp', '9820000003');
    expect((await User.findByPk(f.id)).referred_by_user_id).toBe(referrer.id);
    // Own code does nothing; nor does a code for an account that already has a referrer.
    expect(await attachReferral(await User.findByPk(referrer.id), referralCode(referrer.id))).toBe(false);
    expect(await attachReferral(await User.findByPk(f.id), referralCode(referrer.id))).toBe(false);
    expect((await User.findByPk(referrer.id)).referred_by_user_id).toBeNull();

    await deliver(await order(friend, ['COR-1KG']));
    expect(await PointsEntry.sum('points', { where: { user_id: referrer.id, kind: 'referral' } })).toBe(100);
    expect(await PointsEntry.sum('points', { where: { user_id: f.id, kind: 'referral' } })).toBe(50);
    // A second delivered order pays no second bonus.
    await deliver(await order(friend, ['COR-1KG']));
    expect(await PointsEntry.count({ where: { user_id: referrer.id, kind: 'referral' } })).toBe(1);
  });

  it('expires unspent points oldest first, once', async () => {
    const c = client(app);
    const u = await login(c, 'email', 'expiry@example.com');
    const past = new Date(Date.now() - 86400e3);
    await PointsEntry.bulkCreate([
      { user_id: u.id, kind: 'earn', points: 40, expires_at: past },
      { user_id: u.id, kind: 'redeem', points: -15 },
      { user_id: u.id, kind: 'earn', points: 30, expires_at: new Date(Date.now() + 30 * 86400e3) },
    ]);
    await expirePoints();
    expect(await balance(u.id)).toBe(30); // 25 of the old 40 were unspent and expired
    await expirePoints();
    expect(await balance(u.id)).toBe(30);
  });

  it('spending points never loses free delivery', async () => {
    const { priceLines } = await import('../server/services/pricing.js');
    const settings = { shipping: { flatFeePaise: 4900, freeShippingThresholdPaise: 49900 }, cod: { feePaise: 0 } };
    const lines = [{ variant: { id: 1, product_id: 1, mrp_paise: 60000, price_paise: 52000, weight_grams: 1000, product: { gst_rate_bp: 500 } }, quantity: 1 }];
    const t = priceLines(lines, { settings, pointsValuePaise: 2200 });
    expect(t.shippingFeePaise).toBe(0);
    expect(t.grandTotalPaise).toBe(52000 - 2200);
  });

  it('admin can adjust points but not below zero', async () => {
    const c = client(app);
    const u = await login(c, 'email', 'adjust@example.com');
    await admin.post(`/api/admin/customers/${u.id}/points`).send({ points: 25, note: 'Sorry for the delay' }).expect(200);
    await admin.post(`/api/admin/customers/${u.id}/points`).send({ points: -30, note: 'Too many' }).expect(400);
    expect(await balance(u.id)).toBe(25);
  });
});

describe('reminders', () => {
  it('reminds about an idle cart once, and not after an order', async () => {
    const c = client(app);
    const u = await login(c, 'email', 'cart@example.com');
    await c.post('/api/cart/items').send({ variantId: await variantId('TUR-500G'), quantity: 2 }).expect(200);
    const cart = await Cart.findOne({ where: { user_id: u.id } });
    await sequelize.query('UPDATE carts SET updated_at = ? WHERE id = ?', { replacements: [new Date(Date.now() - 5 * 3600e3).toISOString().replace('T', ' ').replace('Z', ' +00:00'), cart.id] });
    outbox.length = 0;
    expect(await remindAbandonedCarts()).toBe(1);
    expect(outbox.some((m) => m.to === 'cart@example.com' && /left something in your cart/.test(m.subject))).toBe(true);
    expect(outbox.find((m) => m.to === 'cart@example.com').text).toMatch(/\/unsubscribe\?t=/);
    expect(await remindAbandonedCarts()).toBe(0); // once
    expect(await Notification.count({ where: { user_id: u.id, template: 'cart', status: 'sent' } })).toBe(1);
  });

  it('back-in-stock: guests need an email, sends once when stock returns', async () => {
    const big = await Product.findOne({ where: { slug: 'kachi-ghani-mustard-oil-15l' } });
    const v = await Variant.findOne({ where: { product_id: big.id } });
    await v.update({ stock_on_hand: 0, stock_reserved: 0 });
    await request(app).post('/api/stock-alerts').set('X-Requested-With', 'parosa').send({ variantId: v.id }).expect(400);
    await request(app).post('/api/stock-alerts').set('X-Requested-With', 'parosa').send({ variantId: v.id, email: 'guest@example.com' }).expect(201);
    expect(await sendBackInStock()).toBe(0); // still out of stock
    await v.update({ stock_on_hand: 10 });
    outbox.length = 0;
    expect(await sendBackInStock()).toBe(1);
    expect(outbox[0]).toMatchObject({ to: 'guest@example.com' });
    expect(outbox[0].subject).toMatch(/back in stock/);
    expect(await sendBackInStock()).toBe(0);
    await request(app).post('/api/stock-alerts').set('X-Requested-With', 'parosa').send({ variantId: v.id, email: 'x@example.com' }).expect(400); // in stock now
  });

  it('one-click unsubscribe stops reminders; a forged link does nothing', async () => {
    const c = client(app);
    const u = await login(c, 'email', 'unsub@example.com');
    await request(app).post('/api/unsubscribe').set('X-Requested-With', 'parosa').send({ t: `${u.id}.forgedforgedforged00000` }).expect(400);
    await request(app).post('/api/unsubscribe').set('X-Requested-With', 'parosa').send({ t: unsubscribeToken(u.id) }).expect(200);
    const row = await User.findByPk(u.id);
    expect(row.reminders_opt_in).toBe(false);
    expect((await c.get('/api/me')).body.user.remindersOptIn).toBe(false);
    await c.patch('/api/me').send({ remindersOptIn: true }).expect(200);
    expect((await User.findByPk(u.id)).reminders_opt_in).toBe(true);
  });

  it('asks for a review some days after delivery, once, skipping opted-out customers', async () => {
    const c = client(app);
    const u = await login(c, 'whatsapp', '9820000004');
    await c.patch('/api/me').send({ name: 'Meena Joshi' }).expect(200);
    const n = await order(c, ['RCP-500G']);
    await deliver(n);
    await Order.update({ delivered_at: new Date(Date.now() - 4 * 86400e3) }, { where: { order_number: n } });
    const out = await runReminders();
    expect(out.reviews).toBeGreaterThanOrEqual(1);
    expect(await Notification.count({ where: { user_id: u.id, template: 'review_request' } })).toBeGreaterThanOrEqual(1);
    expect((await runReminders()).reviews).toBe(0);
  });
});

describe('analytics and segments', () => {
  it('reports sales figures and segments customers, with a safe CSV export', async () => {
    const a = await admin.get('/api/admin/analytics?days=30').expect(200);
    expect(a.body.orders).toBeGreaterThan(0);
    expect(a.body.revenuePaise).toBeGreaterThan(0);
    expect(a.body.series).toHaveLength(30);
    expect(a.body.bestsellers[0]).toHaveProperty('units');
    await admin.get('/api/admin/analytics?days=12').expect(400);

    const repeat = await admin.get('/api/admin/customers?segment=repeat').expect(200);
    expect(repeat.body.customers.every((c) => c.orders >= 2)).toBe(true);
    const none = await admin.get('/api/admin/customers?segment=no_orders').expect(200);
    expect(none.body.customers.every((c) => c.orders === 0)).toBe(true);

    const c = client(app);
    const u = await login(c, 'email', 'formula@example.com');
    await c.patch('/api/me').send({ name: '=HYPERLINK("http://x")' }).expect(200);
    const csv = await admin.get('/api/admin/customers?format=csv&segment=all').expect(200);
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    expect(csv.text).toContain(`'=HYPERLINK`);
    expect(csv.text).toContain(`PC-${10000 + u.id}`);
  });
});

describe('shipping exceptions', () => {
  it('lists failed deliveries and refuses courier actions when Shiprocket is not connected', async () => {
    const c = client(app);
    await login(c, 'whatsapp', '9820000005');
    const n = await order(c, ['TUR-200G']);
    for (const to of ['confirmed', 'packed']) await admin.post(`/api/admin/orders/${n}/transition`).send({ to }).expect(200);
    const awb = `AWBNDR${seq++}`;
    await admin.post(`/api/admin/orders/${n}/ship`).send({ mode: 'manual', courierName: 'Delhivery', awb }).expect(200);
    await processTrackingPayload({ awb, shipment_status: 'UNDELIVERED', scans: [{ date: '2026-11-20 15:00:00', activity: 'Customer not available', location: 'Jodhpur', 'sr-status-label': 'UNDELIVERED' }] });
    const ex = await admin.get('/api/admin/shipping/exceptions').expect(200);
    const row = ex.body.shipments.find((s) => s.awb === awb);
    expect(row).toMatchObject({ status: 'undelivered', order: { number: n } });
    expect(row.statusLabel).toBe('Delivery attempted');
    await admin.post(`/api/admin/shipments/${row.id}/ndr`).send({ action: 'reattempt' }).expect(400);
    const summary = await admin.get('/api/admin/summary').expect(200);
    expect(summary.body).toHaveProperty('shippingExceptions');
    // A return pickup row never moves the original order.
    const s = await Shipment.create({ order_id: (await Order.findOne({ where: { order_number: n } })).id, provider: 'shiprocket-return', awb: `RET${seq++}`, status: 'created' });
    const before = (await Order.findOne({ where: { order_number: n } })).status;
    await processTrackingPayload({ awb: s.awb, shipment_status: 'DELIVERED', is_return: 1, scans: [] });
    expect((await Order.findOne({ where: { order_number: n } })).status).toBe(before);
    expect((await Shipment.findByPk(s.id)).status).toBe('delivered');
  });
});

describe('frequently bought together', () => {
  it('pairs products ordered together twice or more, and completes the basket otherwise', async () => {
    const c = client(app);
    await login(c, 'whatsapp', '9820000006');
    await order(c, ['BRA-5KG', 'MOL-1LITRE']);
    await order(c, ['BRA-5KG', 'MOL-1LITRE']);
    resetPairs();
    const brown = await Product.findOne({ where: { slug: 'brown-atta' } });
    const t = await boughtTogether({ id: brown.id, category: { slug: 'atta' } }, 3);
    expect(t.fromOrders).toBe(true);
    expect(t.products[0].slug).toBe('kachi-ghani-mustard-oil');
    // No history for this one: picks come from the other shelves, one per shelf.
    const teja = await Product.findOne({ where: { slug: 'teja-chilli-powder' } });
    const f = await boughtTogether({ id: teja.id, category: { slug: 'spices' } }, 3);
    expect(f.fromOrders).toBe(false);
    expect(f.products.map((p) => p.category.slug).sort()).toEqual(['atta', 'mustard-oil']);
  });
});
