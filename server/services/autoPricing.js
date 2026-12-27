// Cost-based pricing and auto-made combos.
//
// The owner enters what one pack costs. The selling price is then the lowest price, ending in 9,
// at which the order still makes the target margin after GST, the payment gateway fee, packing
// and delivery to a reference pincode (Haryana by default):
//
//   profit = price / (1 + GST) − fee × price − cost − packing − delivery  ≥  margin × price / (1 + GST)
//   ⇒ price = (cost + packing + delivery) / ((1 − margin) / (1 + GST) − fee)
//
// Delivery comes from a live Shiprocket quote when Shiprocket is connected, otherwise from the
// owner's rate card (marked as an estimate everywhere it is shown). MRP is never invented: it
// only rises to the new price if the price would otherwise be above it.
//
// Combos: packs of different products shipped as one parcel share one delivery charge, one
// packing and one gateway fee, so they can be priced lower than buying the packs one by one
// while keeping the same margin. The saving shown to customers is that real difference.
import crypto from 'node:crypto';
import { BundleItem, Category, Product, ProductImage, Variant, sequelize } from '../models/index.js';
import { getSettings } from './settings.js';
import { quoteFreight } from './shipping.js';
import { syncBundleStock } from './inventory.js';
import logger from '../lib/logger.js';

// ---- Delivery cost ---------------------------------------------------------------------

/** Couriers bill the higher of dead weight and volume weight (L×B×H / 5000 kg), in 500 g steps. */
export function billedGrams(deadGrams, dims) {
  const volume = dims ? Math.round(((dims.l || 0) * (dims.b || 0) * (dims.h || 0)) / 5) : 0;
  const g = Math.max(deadGrams, volume, 1);
  return Math.ceil(g / 500) * 500;
}

/** Cheapest tier of the rate card for this weight, before GST, in paise. */
export function rateCardPaise(grams, card) {
  const costs = card.map((t) => {
    const over = Math.max(0, grams - t.minGrams);
    return t.basePaise + Math.ceil(over / t.stepGrams) * t.stepPaise;
  });
  return Math.min(...costs);
}

const quoteCache = new Map(); // `${pincode}:${grams}` -> { at, quote }
export const resetQuoteCache = () => quoteCache.clear();

/** Delivery cost including GST on freight, in paise, with where the number came from. */
export async function deliveryCost(grams, pricing) {
  let freight = null;
  let source = 'rate card estimate';
  let courier = null;
  if (pricing.useLiveQuotes) {
    const key = `${pricing.referencePincode}:${grams}`;
    const hit = quoteCache.get(key);
    let quote = hit && Date.now() - hit.at < 12 * 3600e3 ? hit.quote : undefined;
    if (quote === undefined) {
      quote = await quoteFreight({ deliveryPincode: pricing.referencePincode, weightGrams: grams });
      quoteCache.set(key, { at: Date.now(), quote });
    }
    if (quote) {
      freight = quote.paise;
      source = 'Shiprocket live quote';
      courier = quote.courier;
    }
  }
  if (freight == null) freight = rateCardPaise(grams, pricing.rateCard);
  const paise = Math.round(freight * (1 + pricing.shippingGstPercent / 100));
  return { paise, source, courier };
}

// ---- Price from cost ---------------------------------------------------------------------

/** Round up to the next whole rupee amount that ends in 9 (₹249, ₹1,259). */
export function roundUpTo9(paise) {
  let r = Math.ceil(paise / 100);
  r += (9 - (r % 10) + 10) % 10;
  return r * 100;
}

export function profitAt(pricePaise, { costPaise, packPaise, shipPaise, gstRateBp, feeBp }) {
  const net = pricePaise / (1 + gstRateBp / 10000);
  const fee = (pricePaise * feeBp) / 10000;
  return Math.round(net - fee - costPaise - packPaise - shipPaise);
}

export function priceFromCost({ costPaise, packPaise, shipPaise, gstRateBp, pricing }) {
  const m = pricing.targetMarginPercent / 100;
  const g = gstRateBp / 10000;
  const fee = pricing.paymentFeeBp / 10000;
  const denom = (1 - m) / (1 + g) - fee;
  if (denom <= 0) throw Object.assign(new Error('Margin and fees leave no room for a price'), { status: 400, expose: true });
  const pricePaise = roundUpTo9((costPaise + packPaise + shipPaise) / denom);
  const profitPaise = profitAt(pricePaise, { costPaise, packPaise, shipPaise, gstRateBp, feeBp: pricing.paymentFeeBp });
  const netPaise = pricePaise / (1 + g);
  return { pricePaise, profitPaise, marginPercent: Math.round((profitPaise / netPaise) * 1000) / 10 };
}

// ---- Variants ------------------------------------------------------------------------------

/** Net contents in grams (millilitres counted as grams) for the ₹/kg figure. */
export function netGrams(v) {
  const n = Number(v.net_qty_value);
  if (!Number.isFinite(n) || n <= 0) return null;
  const unit = String(v.net_qty_unit || '').toLowerCase();
  if (unit === 'kg' || unit === 'l' || unit === 'ltr' || unit === 'litre') return Math.round(n * 1000);
  if (unit === 'g' || unit === 'ml') return Math.round(n);
  return null;
}

const dimsOf = (v) => ({ l: v.length_cm, b: v.breadth_cm, h: v.height_cm });

async function pricedVariants() {
  const rows = await Variant.findAll({
    where: { is_active: true },
    include: [
      { model: Product, as: 'product', where: { is_active: true, is_auto_bundle: false }, include: [{ model: ProductImage, as: 'images' }, { model: Category, as: 'category' }] },
      { model: BundleItem, as: 'bundleItems', required: false },
    ],
    order: [['product_id', 'ASC'], ['sort_order', 'ASC']],
  });
  return rows.filter((v) => !v.bundleItems?.length);
}

/** One row per active pack: what its automatic price would be, and why. Changes nothing. */
export async function previewPrices() {
  const settings = await getSettings({ fresh: true });
  const pricing = settings.pricing;
  const packWeight = settings.shipping.packagingWeightGrams;
  const rows = [];
  for (const v of await pricedVariants()) {
    const base = {
      variantId: v.id, sku: v.sku, product: v.product.name, productId: v.product_id, label: v.label,
      costPaise: v.cost_paise, autoPrice: v.auto_price, weightGrams: v.weight_grams,
      currentPricePaise: v.price_paise, mrpPaise: v.mrp_paise, netGrams: netGrams(v),
    };
    if (v.cost_paise == null) {
      rows.push({ ...base, status: 'needs_cost' });
      continue;
    }
    const grams = billedGrams(v.weight_grams + packWeight, dimsOf(v));
    const ship = await deliveryCost(grams, pricing);
    const gstRateBp = v.product.gst_rate_bp ?? 500;
    const calc = priceFromCost({ costPaise: v.cost_paise, packPaise: pricing.packingPaise, shipPaise: ship.paise, gstRateBp, pricing });
    const currentProfitPaise = profitAt(v.price_paise, { costPaise: v.cost_paise, packPaise: pricing.packingPaise, shipPaise: ship.paise, gstRateBp, feeBp: pricing.paymentFeeBp });
    // Never sell above the MRP printed on the pack: such a row is flagged, not changed.
    // Without "allow decrease", a price already above the target stays where it is.
    let target = calc.pricePaise;
    let status = v.auto_price ? 'auto' : 'manual';
    if (status === 'auto' && !pricing.allowDecrease && v.price_paise > target) {
      target = v.price_paise;
      status = 'keep';
    }
    if (status !== 'manual' && target > v.mrp_paise) status = 'above_mrp';
    const shown = status === 'above_mrp' ? v.price_paise : target;
    const shownProfit = profitAt(shown, { costPaise: v.cost_paise, packPaise: pricing.packingPaise, shipPaise: ship.paise, gstRateBp, feeBp: pricing.paymentFeeBp });
    rows.push({
      ...base,
      status,
      neededPricePaise: calc.pricePaise,
      billedGrams: grams,
      shipPaise: ship.paise,
      shipSource: ship.source,
      courier: ship.courier,
      packPaise: pricing.packingPaise,
      gstRateBp,
      newPricePaise: shown,
      profitPaise: shownProfit,
      marginPercent: Math.round((shownProfit / (shown / (1 + gstRateBp / 10000))) * 1000) / 10,
      currentProfitPaise,
    });
  }
  return { rows, pricing: publicPricing(pricing) };
}

function publicPricing(p) {
  return { enabled: p.enabled, targetMarginPercent: p.targetMarginPercent, referencePincode: p.referencePincode, deliveryIncluded: p.deliveryIncluded, combosEnabled: p.combosEnabled };
}

/**
 * Write the automatic prices. Only packs with a cost and "auto price" ticked change.
 * Runs the combo generator afterwards when combos are switched on.
 */
export async function applyPrices({ force = false } = {}) {
  const settings = await getSettings({ fresh: true });
  if (!settings.pricing.enabled && !force) return { updated: 0, skipped: 'Automatic pricing is off' };
  const { rows } = await previewPrices();
  let updated = 0;
  const changes = [];
  await sequelize.transaction(async (transaction) => {
    for (const r of rows) {
      if (!['auto', 'keep', 'above_mrp'].includes(r.status)) continue;
      const note = JSON.stringify({
        shipPaise: r.shipPaise, billedGrams: r.billedGrams, source: r.shipSource, profitPaise: r.profitPaise, marginPercent: r.marginPercent,
        neededPricePaise: r.neededPricePaise, status: r.status, at: new Date().toISOString(),
      });
      if (r.status === 'auto' && r.newPricePaise !== r.currentPricePaise) {
        changes.push({ sku: r.sku, from: r.currentPricePaise, to: r.newPricePaise });
        updated += 1;
        await Variant.update({ price_paise: r.newPricePaise, pricing_note: note }, { where: { id: r.variantId }, transaction });
      } else {
        await Variant.update({ pricing_note: note }, { where: { id: r.variantId }, transaction });
      }
    }
  });
  let combos = null;
  if (settings.pricing.combosEnabled) combos = await applyCombos();
  return { updated, changes, aboveMrp: rows.filter((r) => r.status === 'above_mrp').map((r) => r.sku), combos };
}

// ---- Combos ----------------------------------------------------------------------------------

function* combinations(list, k, start = 0, acc = []) {
  if (acc.length === k) {
    yield acc;
    return;
  }
  for (let i = start; i < list.length; i += 1) yield* combinations(list, k, i + 1, [...acc, list[i]]);
}

const comboSku = (skus) => `CMB-${crypto.createHash('sha1').update([...skus].sort().join('|')).digest('hex').slice(0, 10).toUpperCase()}`;

function packName(v) {
  const n = Number(v.net_qty_value);
  const unit = v.net_qty_unit;
  let qty = v.label;
  if (Number.isFinite(n) && unit && unit !== 'pc') {
    if (unit === 'g' && n >= 1000) qty = `${n / 1000} kg`;
    else if (unit === 'ml' && n >= 1000) qty = `${n / 1000} L`;
    else qty = `${n % 1 ? n : Math.round(n)} ${unit === 'l' ? 'L' : unit}`;
  }
  return `${v.product.name} ${qty}`.trim();
}

/** All candidate combos, priced, best first. Changes nothing. */
export async function planCombos() {
  const settings = await getSettings({ fresh: true });
  const pricing = settings.pricing;
  const packWeight = settings.shipping.packagingWeightGrams;
  const variants = (await pricedVariants()).filter((v) => v.cost_paise != null);

  // What each pack sells for on its own: the automatic price for auto packs, else today's price.
  const single = new Map();
  for (const v of variants) {
    if (!v.auto_price) {
      single.set(v.id, v.price_paise);
      continue;
    }
    const grams = billedGrams(v.weight_grams + packWeight, dimsOf(v));
    const ship = await deliveryCost(grams, pricing);
    let p = priceFromCost({ costPaise: v.cost_paise, packPaise: pricing.packingPaise, shipPaise: ship.paise, gstRateBp: v.product.gst_rate_bp ?? 500, pricing }).pricePaise;
    if (!pricing.allowDecrease) p = Math.max(p, v.price_paise);
    if (p > v.mrp_paise) p = v.price_paise; // flagged above MRP: still sells at today's price
    single.set(v.id, p);
  }

  const candidates = [];
  for (let k = 2; k <= pricing.comboMaxItems; k += 1) {
    for (const set of combinations(variants, k)) {
      if (new Set(set.map((v) => v.product_id)).size !== set.length) continue; // one size per product
      const dead = set.reduce((s, v) => s + v.weight_grams, 0) + packWeight;
      if (dead > pricing.comboMaxWeightGrams) continue;
      const volume = set.reduce((s, v) => s + (v.length_cm || 0) * (v.breadth_cm || 0) * (v.height_cm || 0), 0);
      const grams = billedGrams(dead, { l: volume, b: 1, h: 1 });
      const ship = await deliveryCost(grams, pricing);
      const gstRateBp = Math.max(...set.map((v) => v.product.gst_rate_bp ?? 500));
      const costPaise = set.reduce((s, v) => s + v.cost_paise, 0);
      const packPaise = pricing.packingPaise + (set.length - 1) * pricing.packingPerExtraItemPaise;
      const calc = priceFromCost({ costPaise, packPaise, shipPaise: ship.paise, gstRateBp, pricing });
      const separatePaise = set.reduce((s, v) => s + single.get(v.id), 0);
      const savingPaise = separatePaise - calc.pricePaise;
      if (savingPaise < pricing.comboMinSavingPaise) continue;
      const net = set.every((v) => netGrams(v)) ? set.reduce((s, v) => s + netGrams(v), 0) : null;
      candidates.push({
        sku: comboSku(set.map((v) => v.sku)),
        name: set.map(packName).join(' + '),
        items: set.map((v) => ({ variantId: v.id, sku: v.sku, name: packName(v), quantity: 1, pricePaise: single.get(v.id), mrpPaise: v.mrp_paise })),
        variants: set,
        costPaise,
        packPaise,
        deadGrams: dead,
        itemsGrams: dead - packWeight,
        billedGrams: grams,
        shipPaise: ship.paise,
        shipSource: ship.source,
        gstRateBp,
        pricePaise: calc.pricePaise,
        profitPaise: calc.profitPaise,
        marginPercent: calc.marginPercent,
        separatePaise,
        savingPaise,
        savingPercent: Math.round((savingPaise / separatePaise) * 100),
        mrpPaise: Math.max(calc.pricePaise, set.reduce((s, v) => s + v.mrp_paise, 0)),
        netGrams: net,
        perKgPaise: net ? Math.round((calc.pricePaise * 1000) / net) : null,
      });
    }
  }

  // Half the combos are the cheapest to buy, half give the most kilos per rupee.
  // A pack appears in at most two combos so the shelf is varied.
  const want = pricing.comboCount;
  const chosen = [];
  const uses = new Map();
  const take = (list, n, pick) => {
    for (const c of list) {
      if (chosen.length >= n) break;
      if (chosen.some((x) => x.sku === c.sku)) continue;
      if (c.variants.some((v) => (uses.get(v.id) || 0) >= 2)) continue;
      // Not a near-copy of one already chosen (sharing two or more packs with it).
      if (chosen.some((x) => c.variants.filter((v) => x.items.some((it) => it.variantId === v.id)).length > 1)) continue;
      chosen.push({ ...c, pick });
      for (const v of c.variants) uses.set(v.id, (uses.get(v.id) || 0) + 1);
    }
  };
  take([...candidates].sort((a, b) => a.pricePaise - b.pricePaise || b.savingPaise - a.savingPaise), Math.ceil(want / 2), 'affordable');
  // The rest: the biggest saving for the money, i.e. combos that fill a courier weight slab best.
  take([...candidates].sort((a, b) => b.savingPaise / b.pricePaise - a.savingPaise / a.pricePaise || a.pricePaise - b.pricePaise), want, 'value');
  const strip = ({ variants: _v, ...c }) => c;
  return { candidates: candidates.length, chosen: chosen.map(strip), _chosen: chosen };
}

function slugify(s) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 120);
}

/**
 * Create or update the chosen combos and switch off auto combos that are no longer chosen
 * (kept, not deleted, because past orders point at them). Manual boxes are never touched.
 */
export async function applyCombos() {
  const plan = await planCombos();
  const [category] = await Category.findOrCreate({
    where: { slug: 'combos' },
    defaults: { slug: 'combos', name: 'Combos', color: 'sarson', sort_order: 0, description: 'Boxes of our staples, priced lower than buying each one.' },
  });
  const keep = new Set();
  const componentIds = new Set();
  await sequelize.transaction(async (transaction) => {
    for (const [i, c] of plan._chosen.entries()) {
      keep.add(c.sku);
      c.variants.forEach((v) => componentIds.add(v.id));
      const note = JSON.stringify({
        separatePaise: c.separatePaise, savingPaise: c.savingPaise, shipPaise: c.shipPaise, billedGrams: c.billedGrams,
        source: c.shipSource, profitPaise: c.profitPaise, marginPercent: c.marginPercent, netGrams: c.netGrams, pick: c.pick, at: new Date().toISOString(),
      });
      const heaviest = [...c.variants].sort((a, b) => b.weight_grams - a.weight_grams)[0];
      const names = c.items.map((x) => x.name);
      const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
      const saving = `₹${Math.round(c.savingPaise / 100).toLocaleString('en-IN')}`;
      const productFields = {
        category_id: category.id,
        name: c.name.slice(0, 160),
        subtitle: `${c.items.length} packs in one parcel`,
        short_description: `${list}, delivered together. ${saving} less than buying them one by one.`.slice(0, 300),
        description: `${list} in one parcel. Because they travel together, you pay for one delivery and one packing instead of ${c.items.length}, and we pass that on: ${saving} less than buying them separately.`,
        highlights: names,
        ingredients: c.variants.map((v) => v.product.ingredients).filter(Boolean).join('; ') || null,
        storage_instructions: c.variants.find((v) => v.product.storage_instructions)?.product.storage_instructions || null,
        shelf_life_days: Math.min(...c.variants.map((v) => v.product.shelf_life_days || 365)),
        hsn_code: heaviest.product.hsn_code,
        gst_rate_bp: c.gstRateBp,
        color: heaviest.product.color || heaviest.product.category?.color || 'sarson',
        is_active: true,
        is_auto_bundle: true,
        sort_order: 100 + i,
        seo_title: `${c.name} combo | Parosa`.slice(0, 70),
        seo_description: `${list} in one parcel from Parosa. ${saving} less than buying separately.`.slice(0, 170),
      };
      const variantFields = {
        label: 'Combo', net_qty_value: 1, net_qty_unit: 'pc',
        mrp_paise: c.mrpPaise, price_paise: c.pricePaise, cost_paise: c.costPaise, auto_price: true, pricing_note: note,
        weight_grams: c.itemsGrams,
        length_cm: Math.max(...c.variants.map((v) => v.length_cm || 20)),
        breadth_cm: Math.max(...c.variants.map((v) => v.breadth_cm || 15)),
        height_cm: Math.min(200, c.variants.reduce((s, v) => s + (v.height_cm || 5), 0)),
        is_default: true, is_active: true,
      };
      const existing = await Variant.findOne({ where: { sku: c.sku }, include: [{ model: Product, as: 'product' }], transaction });
      if (existing) {
        await existing.update(variantFields, { transaction });
        await existing.product.update(productFields, { transaction });
        continue;
      }
      const hash = c.sku.slice(4, 8).toLowerCase();
      const product = await Product.create({ ...productFields, slug: `combo-${slugify(names.join(' '))}-${hash}`.slice(0, 160) }, { transaction });
      let order = 0;
      for (const v of c.variants) {
        const img = [...(v.product.images || [])].sort((a, b) => a.sort_order - b.sort_order)[0];
        if (img) await ProductImage.create({ product_id: product.id, path: img.path, alt: `${c.name}: ${img.alt}`.slice(0, 200), width: img.width, height: img.height, sort_order: order++ }, { transaction });
      }
      const variant = await Variant.create({ ...variantFields, product_id: product.id, sku: c.sku, stock_on_hand: 0, stock_reserved: 0, sort_order: 0 }, { transaction });
      for (const it of c.items) {
        await BundleItem.create({ bundle_variant_id: variant.id, component_variant_id: it.variantId, quantity: it.quantity }, { transaction });
      }
    }
    // Retire auto combos that were not chosen this time.
    const old = await Product.findAll({ where: { is_auto_bundle: true, is_active: true }, include: [{ model: Variant, as: 'variants' }], transaction });
    for (const p of old) {
      if (!p.variants.some((v) => keep.has(v.sku))) await p.update({ is_active: false }, { transaction });
    }
    await syncBundleStock([...componentIds], transaction);
  });
  logger.info({ combos: keep.size }, 'auto combos updated');
  return { active: keep.size, candidates: plan.candidates };
}

/** Daily: re-quote delivery and refresh prices and combos, only when automatic pricing is on. */
export async function refreshAutoPricing() {
  const settings = await getSettings({ fresh: true });
  if (!settings.pricing.enabled) return null;
  resetQuoteCache();
  return applyPrices();
}

export const _test = { combinations, comboSku };
