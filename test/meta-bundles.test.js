import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import crypto from 'node:crypto';
import config from '../server/config.js';
import { setup, client, login } from './helpers.js';
import { Order, Product, Variant, Category } from '../server/models/index.js';
import { sendPurchase, buildPurchaseEvent } from '../server/lib/metaCapi.js';

let app;
const savedMeta = { ...config.meta };
beforeAll(async () => {
  app = await setup();
});
afterEach(() => {
  Object.assign(config.meta, savedMeta);
  vi.unstubAllGlobals();
});

const address = { fullName: 'Asha Verma', phone: '9876543210', line1: '12 Station Road', city: 'Jaipur', state: 'Rajasthan', pincode: '302001' };
const sha = (v) => crypto.createHash('sha256').update(v).digest('hex');

async function placeCod(c, phone, cookies = '') {
  await login(c, 'whatsapp', phone);
  const v = await Variant.findOne({ where: { sku: 'MOL-2LITRE' } });
  await c.post('/api/cart/items').send({ variantId: v.id, quantity: 1 }).expect(200);
  const addr = await c.post('/api/me/addresses').send(address).expect(201);
  const req = c.post('/api/checkout/place-order').set('Idempotency-Key', `key-${phone}-0000000000`);
  if (cookies) req.set('Cookie', cookies);
  const res = await req.set('User-Agent', 'TestBrowser/1.0').send({ addressId: addr.body.address.id, paymentMethod: 'cod' });
  expect(res.status).toBe(201);
  return Order.findOne({ where: { order_number: res.body.orderNumber } });
}

describe('combo boxes', () => {
  it('migration adds the Combos category with both boxes at the planned prices, stock 0', async () => {
    const cat = await Category.findOne({ where: { slug: 'combos' } });
    expect(cat).toBeTruthy();
    const kitchen = await Product.findOne({ where: { slug: 'kitchen-box' }, include: [{ model: Variant, as: 'variants' }] });
    const family = await Product.findOne({ where: { slug: 'family-box' }, include: [{ model: Variant, as: 'variants' }] });
    expect(kitchen.variants[0].price_paise).toBe(139900);
    expect(family.variants[0].price_paise).toBe(219900);
    expect(kitchen.category_id).toBe(cat.id);
    expect(kitchen.gst_rate_bp).toBe(500);
    expect(kitchen.variants[0].stock_on_hand).toBe(0);
    const list = await client(app).get('/api/products?category=combos').expect(200);
    expect(list.body.products.map((p) => p.slug).sort()).toEqual(['family-box', 'kitchen-box']);
  });
});

describe('Meta Pixel and Conversions API', () => {
  it('allows the pixel in the security policy', async () => {
    const res = await client(app).get('/api/products');
    expect(res.headers['content-security-policy']).toContain('https://connect.facebook.net');
  });

  it('keeps attribution only for customers who allowed ad cookies', async () => {
    config.meta.pixelId = '1234567890';
    const without = await placeCod(client(app), '9811100001');
    expect(without.ad_attribution).toBeNull();
    const withConsent = await placeCod(client(app), '9811100002', 'parosa_consent=yes; _fbp=fb.1.1700000000000.123; _fbc=fb.1.1700000000000.AbCd');
    const attr = JSON.parse(withConsent.ad_attribution);
    expect(attr).toMatchObject({ fbp: 'fb.1.1700000000000.123', fbc: 'fb.1.1700000000000.AbCd', ua: 'TestBrowser/1.0' });
    const declined = await placeCod(client(app), '9811100003', 'parosa_consent=no; _fbp=fb.1.1.1');
    expect(declined.ad_attribution).toBeNull();
  });

  it('sends a hashed Purchase with the shared event ID, and nothing without consent', async () => {
    config.meta.pixelId = '1234567890';
    const order = await placeCod(client(app), '9811100004', 'parosa_consent=yes; _fbp=fb.1.1.1');
    const noConsent = await placeCod(client(app), '9811100005');
    Object.assign(config.meta, { capiToken: 'tok', capiEnabled: true, apiVersion: 'v26.0', testEventCode: 'TEST123' });
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ events_received: 1 }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    expect((await sendPurchase(noConsent.id)).skipped).toBe('no consent');
    expect(fetchMock).not.toHaveBeenCalled();

    const r = await sendPurchase(order.id);
    expect(r.received).toBe(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://graph.facebook.com/v26.0/1234567890/events');
    const body = JSON.parse(init.body);
    expect(body.access_token).toBe('tok');
    expect(body.test_event_code).toBe('TEST123');
    const ev = body.data[0];
    expect(ev.event_name).toBe('Purchase');
    expect(ev.event_id).toBe(`purchase-${order.order_number}`);
    expect(ev.action_source).toBe('website');
    expect(ev.user_data.ph).toEqual([sha('919876543210')]);
    expect(ev.user_data.ct).toEqual([sha('jaipur')]);
    expect(ev.user_data.zp).toEqual([sha('302001')]);
    expect(ev.user_data.fbp).toBe('fb.1.1.1');
    expect(JSON.stringify(ev)).not.toContain('9876543210'); // no raw phone
    expect(ev.custom_data.currency).toBe('INR');
    expect(ev.custom_data.value).toBe(order.grand_total_paise / 100);
    expect(ev.custom_data.num_items).toBe(1);
  });

  it('builds a sensible event without optional fields', () => {
    const ev = buildPurchaseEvent(
      { order_number: 'PRS-1', user_id: 7, grand_total_paise: 139900, items: [{ variant_id: 3, quantity: 2, unit_price_paise: 69950 }], ship_phone: '9876543210' },
      {},
    );
    expect(ev.custom_data.contents).toEqual([{ id: '3', quantity: 2, item_price: 699.5 }]);
    expect(ev.user_data.em).toBeUndefined();
  });
});
