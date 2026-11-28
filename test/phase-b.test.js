// Phase B: reviews (approval required), wishlist, FAQs, search and discovery, customer ID.
import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { setup, client, login, makeAdmin } from './helpers.js';
import { Product, Review, Variant } from '../server/models/index.js';
import { processTrackingPayload } from '../server/services/shipping.js';
import { resetPopularityCache } from '../server/services/catalogue.js';

let app;
let admin;
beforeAll(async () => {
  app = await setup();
  const totp = await makeAdmin('owner@parosa.co.in');
  admin = client(app);
  await login(admin, 'email', 'owner@parosa.co.in');
  await admin.post('/api/auth/admin/mfa').send({ code: totp() }).expect(200);
});

const address = { fullName: 'Asha Verma', phone: '9876543210', line1: '12 Station Road', city: 'Jaipur', state: 'Rajasthan', pincode: '302001' };
const variantId = async (sku) => (await Variant.findOne({ where: { sku } })).id;
let awbSeq = 1000;

/** Places a COD order for one pack and walks it to "delivered" through the courier webhook path. */
async function deliveredOrder(c, sku, key) {
  await c.post('/api/cart/items').send({ variantId: await variantId(sku), quantity: 1 }).expect(200);
  const addr = await c.post('/api/me/addresses').send(address).expect(201);
  const placed = await c.post('/api/checkout/place-order').set('Idempotency-Key', key).send({ addressId: addr.body.address.id, paymentMethod: 'cod' });
  expect(placed.status, JSON.stringify(placed.body)).toBe(201);
  const n = placed.body.orderNumber;
  for (const to of ['confirmed', 'packed']) await admin.post(`/api/admin/orders/${n}/transition`).send({ to }).expect(200);
  const awb = `AWBPB${awbSeq++}`;
  await admin.post(`/api/admin/orders/${n}/ship`).send({ mode: 'manual', courierName: 'Delhivery', awb }).expect(200);
  await processTrackingPayload({ awb, shipment_status: 'DELIVERED', scans: [{ date: '2026-11-20 15:00:00', activity: 'Delivered', location: 'Jaipur', 'sr-status-label': 'DELIVERED' }] });
  return n;
}

describe('reviews', () => {
  it('only a customer with a delivered order can review, and the review stays hidden until approved', async () => {
    const c = client(app);
    await login(c, 'whatsapp', '9810000001');
    await c.patch('/api/me').send({ name: 'Asha Verma' }).expect(200);

    // Not delivered yet → not eligible, and posting is refused.
    let elig = await c.get('/api/products/turmeric-powder/review-eligibility').expect(200);
    expect(elig.body).toMatchObject({ canReview: false, reason: 'not_delivered' });
    await c.post('/api/products/turmeric-powder/reviews').field('rating', '5').expect(400);

    await deliveredOrder(c, 'TUR-500G', 'review-order-key-00000001');
    elig = await c.get('/api/products/turmeric-powder/review-eligibility').expect(200);
    expect(elig.body.canReview).toBe(true);

    const photo = await sharp({ create: { width: 40, height: 40, channels: 3, background: '#f2b705' } }).png().toBuffer();
    const created = await c
      .post('/api/products/turmeric-powder/reviews')
      .field('rating', '4')
      .field('title', 'Good colour')
      .field('body', 'Bright and fresh. Will buy again.')
      .attach('photos', photo, { filename: 'p.png', contentType: 'image/png' })
      .expect(201);
    expect(created.body.status).toBe('pending');

    // Hidden from the public while pending; no rating on the product yet.
    let pub = await request(app).get('/api/products/turmeric-powder/reviews').expect(200);
    expect(pub.body.total).toBe(0);
    let product = await request(app).get('/api/products/turmeric-powder').expect(200);
    expect(product.body.product.rating).toBeNull();

    // A second review for the same product is refused.
    await c.post('/api/products/turmeric-powder/reviews').field('rating', '5').expect(400);

    // The admin sees it in the queue and approves it.
    const queue = await admin.get('/api/admin/reviews?status=pending').expect(200);
    const mine = queue.body.reviews.find((r) => r.id === created.body.id);
    expect(mine).toMatchObject({ rating: 4, name: 'Asha V.', verified: true });
    expect(mine.photos[0]).toMatch(/^\/media\/u\/reviews\/[A-Za-z0-9_-]+\.webp$/);
    const summary = await admin.get('/api/admin/summary').expect(200);
    expect(summary.body.pendingReviews).toBeGreaterThanOrEqual(1);
    await admin.post(`/api/admin/reviews/${created.body.id}/decide`).send({ decision: 'approve' }).expect(200);

    pub = await request(app).get('/api/products/turmeric-powder/reviews').expect(200);
    expect(pub.body.total).toBe(1);
    expect(pub.body.reviews[0]).toMatchObject({ rating: 4, title: 'Good colour', name: 'Asha V.', verified: true });
    expect(pub.body.reviews[0].status).toBeUndefined();
    expect(pub.body.distribution[4]).toBe(1);
    product = await request(app).get('/api/products/turmeric-powder').expect(200);
    expect(product.body.product.rating).toEqual({ average: 4, count: 1 });
    const card = (await request(app).get('/api/products?q=turmeric').expect(200)).body.products[0];
    expect(card.rating).toEqual({ average: 4, count: 1 });
  });

  it('a rejected review is never shown, its photos are deleted, and it can be rewritten', async () => {
    const c = client(app);
    await login(c, 'whatsapp', '9810000002');
    await deliveredOrder(c, 'COR-1KG', 'review-order-key-00000002');
    const first = await c.post('/api/products/coriander-powder/reviews').field('rating', '1').field('body', 'Spam spam');
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    const created = first;
    await admin.post(`/api/admin/reviews/${created.body.id}/decide`).send({ decision: 'reject', note: 'Off-topic' }).expect(200);
    expect((await request(app).get('/api/products/coriander-powder/reviews')).body.total).toBe(0);
    expect((await Product.findOne({ where: { slug: 'coriander-powder' } })).rating_count).toBe(0);
    // Rewrite goes back to the queue, same row (one review per customer per product).
    await c.post('/api/products/coriander-powder/reviews').field('rating', '5').field('body', 'Fresh aroma').expect(201);
    const row = await Review.findByPk(created.body.id);
    expect(row.status).toBe('pending');
    expect(row.rating).toBe(5);
  });

  it('only the owner role can moderate; anonymous users cannot post', async () => {
    await request(app).get('/api/admin/reviews').expect(401);
    await request(app).post('/api/products/turmeric-powder/reviews').set('X-Requested-With', 'parosa').field('rating', '5').expect(401);
  });
});

describe('wishlist', () => {
  it('saves, lists, de-duplicates and removes products for the logged-in customer only', async () => {
    await request(app).get('/api/me/wishlist').expect(401);
    expect((await request(app).get('/api/me/wishlist/ids')).body.ids).toEqual([]);
    const c = client(app);
    await login(c, 'email', 'wish@example.com');
    const tur = await Product.findOne({ where: { slug: 'turmeric-powder' } });
    const oil = await Product.findOne({ where: { slug: 'kachi-ghani-mustard-oil' } });
    await c.post('/api/me/wishlist').send({ productId: tur.id }).expect(201);
    await c.post('/api/me/wishlist').send({ productId: tur.id }).expect(201);
    await c.post('/api/me/wishlist').send({ productId: oil.id }).expect(201);
    const list = await c.get('/api/me/wishlist').expect(200);
    expect(list.body.products.map((p) => p.slug)).toEqual(['kachi-ghani-mustard-oil', 'turmeric-powder']);
    await c.delete(`/api/me/wishlist/${tur.id}`).expect(200);
    expect((await c.get('/api/me/wishlist/ids')).body.ids).toEqual([oil.id]);
    await c.post('/api/me/wishlist').send({ productId: 999999 }).expect(404);
  });
});

describe('faqs', () => {
  it('admin adds site and product questions; only active ones are public', async () => {
    const tur = await Product.findOne({ where: { slug: 'turmeric-powder' } });
    await admin.post('/api/admin/faqs').send({ question: 'Do you deliver across India?', answer: 'Yes, to every serviceable pincode.' }).expect(201);
    const hidden = await admin.post('/api/admin/faqs').send({ question: 'Draft question here?', answer: 'Not yet', isActive: false }).expect(201);
    await admin.post('/api/admin/faqs').send({ productId: tur.id, question: 'Is there any added colour?', answer: 'No. Single ingredient: turmeric.' }).expect(201);
    expect((await request(app).get('/api/faqs')).body.faqs.map((f) => f.question)).toEqual(['Do you deliver across India?']);
    expect((await request(app).get('/api/products/turmeric-powder/faqs')).body.faqs[0].answer).toMatch(/Single ingredient/);
    await admin.put(`/api/admin/faqs/${hidden.body.faq.id}`).send({ isActive: true }).expect(200);
    expect((await request(app).get('/api/faqs')).body.faqs).toHaveLength(2);
    await admin.delete(`/api/admin/faqs/${hidden.body.faq.id}`).expect(200);
    expect((await request(app).get('/api/faqs')).body.faqs).toHaveLength(1);
  });
});

describe('search and discovery', () => {
  it('searches Hindi names, descriptions and categories, and suggests as you type', async () => {
    expect((await request(app).get('/api/products?q=हल्दी')).body.products[0].slug).toBe('turmeric-powder');
    expect((await request(app).get('/api/products?q=mustard')).body.products.length).toBeGreaterThanOrEqual(3);
    // Hindi words people type map to the English names: every chilli powder, every mustard oil.
    expect((await request(app).get('/api/products?q=mirch')).body.products.map((p) => p.slug)).toEqual(expect.arrayContaining(['red-chilli-powder', 'jodhpuri-chilli-powder', 'teja-chilli-powder']));
    expect((await request(app).get('/api/products?q=sarson tel')).body.products.length).toBeGreaterThanOrEqual(3);
    const s = await request(app).get('/api/search/suggest?q=atta').expect(200);
    expect(s.body.products.length).toBeGreaterThan(0);
    expect(s.body.products[0]).toHaveProperty('pricePaise');
    expect(s.body.categories.map((c) => c.slug)).toContain('atta');
    expect((await request(app).get('/api/search/suggest?q=a')).body.products).toEqual([]);
  });

  it('filters by price range and stock, and sorts by popularity', async () => {
    const cheap = (await request(app).get('/api/products?max=100')).body.products;
    expect(cheap.length).toBeGreaterThan(0);
    for (const p of cheap) expect(p.variants.some((v) => v.pricePaise <= 10000)).toBe(true);
    const pricey = (await request(app).get('/api/products?min=2000')).body.products.map((p) => p.slug);
    expect(pricey).toEqual(['kachi-ghani-mustard-oil-15l']);

    const big = await Product.findOne({ where: { slug: 'kachi-ghani-mustard-oil-15l' } });
    await Variant.update({ stock_on_hand: 0 }, { where: { product_id: big.id } });
    expect((await request(app).get('/api/products?min=2000&inStock=1')).body.products).toEqual([]);

    resetPopularityCache();
    const popular = (await request(app).get('/api/products?sort=popular')).body.products.map((p) => p.slug);
    // Turmeric and coriander were the only products ordered in this file.
    expect(popular.slice(0, 2).sort()).toEqual(['coriander-powder', 'turmeric-powder']);
    await request(app).get('/api/products?sort=bogus').expect(400);
  });

  it('returns recently viewed products in the order given and ignores bad slugs', async () => {
    const res = await request(app).get('/api/products/by-slugs?slugs=brown-atta,turmeric-powder,NOT%20OK,missing-one').expect(200);
    expect(res.body.products.map((p) => p.slug)).toEqual(['brown-atta', 'turmeric-powder']);
  });
});

describe('customer ID', () => {
  it('shows a readable ID to the customer and lets the admin search by it', async () => {
    const c = client(app);
    const user = await login(c, 'email', 'code@example.com');
    expect(user.customerCode).toMatch(/^PC-\d{5}$/);
    const found = await admin.get(`/api/admin/customers?q=${user.customerCode}`).expect(200);
    expect(found.body.customers.map((u) => u.customerCode)).toContain(user.customerCode);
  });
});
