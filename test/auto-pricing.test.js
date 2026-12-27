import { describe, it, expect, beforeAll } from 'vitest';
import { setup, client, login } from './helpers.js';
import { BundleItem, Order, Product, Variant } from '../server/models/index.js';
import { getSettings, updateSettingGroup } from '../server/services/settings.js';
import * as ap from '../server/services/autoPricing.js';

let app;
beforeAll(async () => {
  app = await setup();
});

const pricing = (over = {}) => ({
  targetMarginPercent: 12, paymentFeeBp: 236, allowDecrease: false,
  rateCard: [
    { minGrams: 500, basePaise: 3800, stepGrams: 500, stepPaise: 3500 },
    { minGrams: 5000, basePaise: 17763, stepGrams: 1000, stepPaise: 2986 },
  ],
  ...over,
});

describe('price maths', () => {
  it('bills the higher of dead and volume weight, in 500 g steps', () => {
    expect(ap.billedGrams(1150)).toBe(1500);
    expect(ap.billedGrams(300, { l: 30, b: 20, h: 10 })).toBe(1500); // 6000 cm³ → 1.2 kg
  });

  it('uses the cheapest rate-card tier', () => {
    const card = pricing().rateCard;
    expect(ap.rateCardPaise(500, card)).toBe(3800);
    expect(ap.rateCardPaise(2000, card)).toBe(3800 + 3 * 3500);
    // 6 kg: the 5 kg slab (177.63 + 29.86) beats eleven 500 g steps.
    expect(ap.rateCardPaise(6000, card)).toBe(17763 + 2986);
  });

  it('rounds up to a price ending in 9', () => {
    expect(ap.roundUpTo9(24001)).toBe(24900);
    expect(ap.roundUpTo9(24900)).toBe(24900);
    expect(ap.roundUpTo9(25000)).toBe(25900);
  });

  it('price clears the target margin after GST, gateway fee, packing and delivery', () => {
    const input = { costPaise: 34500, packPaise: 1500, shipPaise: 34349, gstRateBp: 500, pricing: pricing() };
    const { pricePaise, profitPaise, marginPercent } = ap.priceFromCost(input);
    expect(pricePaise % 1000).toBe(900);
    expect(profitPaise).toBeGreaterThan(0);
    expect(marginPercent).toBeGreaterThanOrEqual(12);
    // ₹10 lower would miss the target.
    const lower = ap.profitAt(pricePaise - 1000, { ...input, feeBp: 236 });
    expect(lower / ((pricePaise - 1000) / 1.05)).toBeLessThan(0.12);
  });
});

describe('automatic pricing and combos', () => {
  const costs = { 'ATA-10KG': 34500, 'ATA-5KG': 17250, 'MOL-1LITRE': 20500, 'MOL-500ML': 10250, 'TUR-200G': 4600, 'COR-200G': 3800 };

  beforeAll(async () => {
    for (const [sku, cost] of Object.entries(costs)) await Variant.update({ cost_paise: cost }, { where: { sku } });
    // Room under MRP so nothing is flagged in this test.
    await Variant.update({ mrp_paise: 99900 }, { where: { sku: ['TUR-200G', 'COR-200G', 'ATA-5KG'] } });
    await updateSettingGroup('pricing', { enabled: true, combosEnabled: true, comboCount: 4, comboMinSavingPaise: 1000, useLiveQuotes: false });
  });

  it('preview changes nothing and explains every row', async () => {
    const before = (await Variant.findOne({ where: { sku: 'ATA-10KG' } })).price_paise;
    const { rows } = await ap.previewPrices();
    const atta = rows.find((r) => r.sku === 'ATA-10KG');
    expect(atta.shipSource).toBe('rate card estimate');
    expect(atta.shipPaise).toBeGreaterThan(0);
    expect(atta.profitPaise).toBeGreaterThan(0);
    expect(rows.find((r) => r.sku === 'PRA-5KG').status).toBe('needs_cost');
    expect((await Variant.findOne({ where: { sku: 'ATA-10KG' } })).price_paise).toBe(before);
  });

  it('never sells above the printed MRP: such packs are flagged and left alone', async () => {
    await Variant.update({ cost_paise: 90000 }, { where: { sku: 'MOL-2LITRE' } });
    const { rows } = await ap.previewPrices();
    const oil = rows.find((r) => r.sku === 'MOL-2LITRE');
    expect(oil.status).toBe('above_mrp');
    expect(oil.neededPricePaise).toBeGreaterThan(oil.mrpPaise);
    expect(oil.newPricePaise).toBe(oil.currentPricePaise);
    await Variant.update({ cost_paise: null }, { where: { sku: 'MOL-2LITRE' } });
  });

  it('apply writes prices, keeps higher prices, then builds combos that are cheaper than buying separately', async () => {
    const out = await ap.applyPrices();
    expect(out.updated).toBeGreaterThan(0);
    for (const sku of Object.keys(costs)) {
      const v = await Variant.findOne({ where: { sku } });
      expect(v.price_paise).toBeLessThanOrEqual(v.mrp_paise);
      expect(JSON.parse(v.pricing_note).profitPaise).toBeGreaterThan(0);
    }
    expect(out.combos.active).toBeGreaterThan(0);
    const combos = await Product.findAll({ where: { is_auto_bundle: true, is_active: true }, include: [{ model: Variant, as: 'variants', include: [{ model: BundleItem, as: 'bundleItems' }] }] });
    expect(combos.length).toBe(out.combos.active);
    for (const p of combos) {
      const v = p.variants[0];
      const note = JSON.parse(v.pricing_note);
      expect(v.price_paise).toBeLessThan(note.separatePaise);
      expect(note.profitPaise).toBeGreaterThan(0);
      expect(v.bundleItems.length).toBeGreaterThanOrEqual(2);
      expect(v.price_paise).toBeLessThanOrEqual(v.mrp_paise);
    }
  });

  it('combo stock follows its packs, and selling a combo takes stock from each pack', async () => {
    const combo = await Variant.findOne({ include: [{ model: Product, as: 'product', where: { is_auto_bundle: true, is_active: true } }, { model: BundleItem, as: 'bundleItems', include: [{ model: Variant, as: 'component' }] }] });
    const parts = combo.bundleItems.map((b) => b.component);
    expect(combo.stock_on_hand).toBe(Math.min(...parts.map((p) => p.stock_on_hand - p.stock_reserved)));

    const c = client(app);
    await login(c, 'whatsapp', '9822200001');
    await c.post('/api/cart/items').send({ variantId: combo.id, quantity: 1 }).expect(200);
    const addr = await c.post('/api/me/addresses').send({ fullName: 'Ravi K', phone: '9822200001', line1: '4 Mall Road', city: 'Gurugram', state: 'Haryana', pincode: '122001' }).expect(201);
    const res = await c.post('/api/checkout/place-order').set('Idempotency-Key', 'combo-order-0000000001').send({ addressId: addr.body.address.id, paymentMethod: 'cod' });
    expect(res.status).toBe(201);
    const order = await Order.findOne({ where: { order_number: res.body.orderNumber } });
    expect(order.shipping_fee_paise).toBe(0); // delivery is inside the price

    for (const p of parts) {
      const after = await Variant.findByPk(p.id);
      expect(after.stock_reserved).toBe(p.stock_reserved + 1);
    }
    const comboAfter = await Variant.findByPk(combo.id);
    expect(comboAfter.stock_reserved).toBe(0);
    expect(comboAfter.stock_on_hand).toBe(combo.stock_on_hand - 1);
  });

  it('storefront shows price per kg and the combo saving, never the cost', async () => {
    const res = await client(app).get('/api/products?category=combos').expect(200);
    const auto = res.body.products.find((p) => p.slug.startsWith('combo-'));
    expect(auto.defaultVariant.comboSavingPaise).toBeGreaterThan(0);
    expect(JSON.stringify(res.body)).not.toContain('cost');
    const atta = await client(app).get('/api/products?category=atta').expect(200);
    expect(atta.body.products[0].defaultVariant.perKgPaise).toBeGreaterThan(0);
    const settings = await client(app).get('/api/settings/public').expect(200);
    expect(settings.body.pricing.deliveryIncluded).toBe(true);
    expect(settings.body.shipping.flatFeePaise).toBe(0);
    expect(JSON.stringify(settings.body)).not.toContain('rateCard');
  });

  it('regenerating retires combos that are no longer chosen instead of deleting them', async () => {
    await updateSettingGroup('pricing', { comboCount: 1 });
    const out = await ap.applyCombos();
    expect(out.active).toBe(1);
    expect(await Product.count({ where: { is_auto_bundle: true, is_active: true } })).toBe(1);
    expect(await Product.count({ where: { is_auto_bundle: true, is_active: false } })).toBeGreaterThan(0);
    expect((await getSettings({ fresh: true })).pricing.comboCount).toBe(1);
  });
});

describe('delivery check without Shiprocket', () => {
  it('does not refuse every pincode when "only deliverable" is on but Shiprocket is not connected', async () => {
    await updateSettingGroup('shipping', { requireCourierServiceability: true });
    const res = await client(app).get('/api/serviceability?pincode=122002').expect(200);
    expect(res.body.serviceable).toBe(true);
    await updateSettingGroup('shipping', { requireCourierServiceability: false });
  });
});

describe('error pages', () => {
  it('server errors on a page are a branded HTML page, never raw JSON or details', async () => {
    const { errorPage } = await import('../server/middleware/errors.js');
    const html = errorPage(500, 'boom <script>', 'req-1');
    expect(html).toContain('Something went wrong');
    expect(html).not.toContain('boom');
    expect(html).toContain('req-1');
    expect(errorPage(403, 'Request <b>blocked</b>.')).toContain('Request &lt;b&gt;blocked&lt;/b&gt;.');
  });

  it('unknown pages answer 404 with the shop’s own page', async () => {
    const res = await client(app).get('/api/nope').expect(404);
    expect(res.body.error).toBeTruthy();
  });
});
