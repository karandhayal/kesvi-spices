// Business settings editable from the admin dashboard (Settings tab).
// Each group is validated with zod; defaults apply until the owner saves a value.
import { z } from 'zod';
import { Op } from 'sequelize';
import { Coupon, Setting } from '../models/index.js';
import { INDIAN_STATES } from '../lib/validators.js';

const rupeesPaise = z.coerce.number().int().min(0).max(100_000_00);

export const settingSchemas = {
  store: z
    .object({
      brandName: z.string().trim().min(1).max(60),
      legalName: z.string().trim().max(160),
      tagline: z.string().trim().max(160),
      supportPhone: z.string().trim().max(20),
      whatsappNumber: z.string().trim().max(20),
      supportEmail: z.string().trim().max(190),
      addressLine: z.string().trim().max(300),
      city: z.string().trim().max(80),
      state: z.enum(INDIAN_STATES),
      pincode: z.string().trim().regex(/^(\d{6})?$/),
      gstin: z.string().trim().toUpperCase().regex(/^([0-9A-Z]{15})?$/, 'GSTIN must be 15 characters'),
      fssaiLicense: z.string().trim().regex(/^(\d{14})?$/, 'FSSAI licence number has 14 digits'),
      grievanceOfficerName: z.string().trim().max(120),
      grievanceOfficerEmail: z.string().trim().max(190),
      instagramUrl: z.string().trim().max(300),
      facebookUrl: z.string().trim().max(300),
    })
    .strict(),
  shipping: z
    .object({
      flatFeePaise: rupeesPaise,
      freeShippingThresholdPaise: rupeesPaise,
      defaultMinDays: z.coerce.number().int().min(1).max(30),
      defaultMaxDays: z.coerce.number().int().min(1).max(30),
      pickupLocationName: z.string().trim().max(80),
      packagingWeightGrams: z.coerce.number().int().min(0).max(5000),
      requireCourierServiceability: z.boolean(),
    })
    .strict(),
  cod: z
    .object({
      enabled: z.boolean(),
      minOrderPaise: rupeesPaise,
      maxOrderPaise: rupeesPaise,
      feePaise: rupeesPaise,
      maxOpenOrdersPerCustomer: z.coerce.number().int().min(1).max(20),
      blockAfterRtoCount: z.coerce.number().int().min(1).max(20),
      requireAdminConfirmation: z.boolean(),
    })
    .strict(),
  orders: z
    .object({
      paymentTimeoutMinutes: z.coerce.number().int().min(10).max(240),
      returnWindowDays: z.coerce.number().int().min(0).max(30),
      autoConfirmPrepaid: z.boolean(),
    })
    .strict(),
  notifications: z
    .object({
      emailEnabled: z.boolean(),
      whatsappEnabled: z.boolean(),
      adminAlertEmail: z.string().trim().max(190),
    })
    .strict(),
  reminders: z
    .object({
      cartEnabled: z.boolean(),
      cartDelayHours: z.coerce.number().int().min(1).max(72),
      backInStockEnabled: z.boolean(),
      reviewRequestEnabled: z.boolean(),
      reviewRequestDays: z.coerce.number().int().min(1).max(30),
      reorderEnabled: z.boolean(),
    })
    .strict(),
  rewards: z
    .object({
      enabled: z.boolean(),
      pointsPer100Rupees: z.coerce.number().int().min(0).max(100),
      pointValuePaise: z.coerce.number().int().min(1).max(10000),
      minRedeemPoints: z.coerce.number().int().min(0).max(100000),
      maxRedeemPercent: z.coerce.number().int().min(1).max(100),
      expiryDays: z.coerce.number().int().min(0).max(3650),
      referralEnabled: z.boolean(),
      referrerPoints: z.coerce.number().int().min(0).max(100000),
      refereePoints: z.coerce.number().int().min(0).max(100000),
    })
    .strict(),
  organic: z
    .object({
      waitlistOpen: z.boolean(),
      harvestLabel: z.string().trim().max(80),
      totalSlots: z.coerce.number().int().min(0).max(100000),
    })
    .strict(),
  pricing: z
    .object({
      // Automatic prices from cost. Off until the owner has entered costs and checked the preview.
      enabled: z.boolean(),
      targetMarginPercent: z.coerce.number().min(0).max(60),
      // When off, automatic pricing only raises prices that are below the target; it never cuts one.
      allowDecrease: z.boolean(),
      packingPaise: rupeesPaise,
      packingPerExtraItemPaise: rupeesPaise,
      paymentFeeBp: z.coerce.number().int().min(0).max(1000),
      // Delivery cost is worked out for this pincode (Haryana by default).
      referencePincode: z.string().trim().regex(/^[1-9]\d{5}$/, 'A 6-digit pincode'),
      useLiveQuotes: z.boolean(),
      shippingGstPercent: z.coerce.number().min(0).max(28),
      // Rate card used when Shiprocket is not connected or does not answer. Each tier is
      // charged as base for the first minGrams, then stepPaise per stepGrams over it;
      // the cheapest tier wins (couriers offer 0.5 kg, 5 kg and 10 kg slabs).
      rateCard: z
        .array(
          z.object({
            minGrams: z.coerce.number().int().min(100).max(50000),
            basePaise: rupeesPaise,
            stepGrams: z.coerce.number().int().min(100).max(10000),
            stepPaise: rupeesPaise,
          }).strict(),
        )
        .min(1)
        .max(6),
      // Delivery is inside the price, so the customer pays no delivery fee.
      deliveryIncluded: z.boolean(),
      combosEnabled: z.boolean(),
      comboCount: z.coerce.number().int().min(0).max(12),
      comboMaxItems: z.coerce.number().int().min(2).max(4),
      comboMaxWeightGrams: z.coerce.number().int().min(1000).max(30000),
      comboMinSavingPaise: rupeesPaise,
      // A coupon code to show in the offers strip on the home page (must exist and be active).
      featuredCouponCode: z.string().trim().toUpperCase().max(40),
    })
    .strict(),
};

export const settingDefaults = {
  store: {
    brandName: 'Parosa',
    legalName: '',
    tagline: 'परोसा का भरोसा',
    supportPhone: '',
    whatsappNumber: '',
    supportEmail: 'support@parosa.co.in',
    addressLine: '',
    city: '',
    state: 'Rajasthan',
    pincode: '',
    gstin: '',
    fssaiLicense: '',
    grievanceOfficerName: '',
    grievanceOfficerEmail: '',
    instagramUrl: '',
    facebookUrl: '',
  },
  shipping: {
    flatFeePaise: 4900,
    freeShippingThresholdPaise: 49900,
    defaultMinDays: 3,
    defaultMaxDays: 7,
    pickupLocationName: 'Primary',
    packagingWeightGrams: 150,
    requireCourierServiceability: false,
  },
  cod: {
    enabled: true,
    minOrderPaise: 19900,
    maxOrderPaise: 300000,
    feePaise: 4000,
    maxOpenOrdersPerCustomer: 2,
    blockAfterRtoCount: 2,
    requireAdminConfirmation: true,
  },
  orders: { paymentTimeoutMinutes: 30, returnWindowDays: 3, autoConfirmPrepaid: true },
  notifications: { emailEnabled: true, whatsappEnabled: true, adminAlertEmail: '' },
  organic: { waitlistOpen: false, harvestLabel: '', totalSlots: 0 },
  reminders: { cartEnabled: true, cartDelayHours: 4, backInStockEnabled: true, reviewRequestEnabled: true, reviewRequestDays: 3, reorderEnabled: true },
  // Off until the owner sets the rules in Admin > Settings > Rewards.
  rewards: {
    enabled: false, pointsPer100Rupees: 1, pointValuePaise: 100, minRedeemPoints: 50, maxRedeemPercent: 20, expiryDays: 365,
    referralEnabled: false, referrerPoints: 0, refereePoints: 0,
  },
  // Off until the owner enters costs and turns it on in Admin > Pricing.
  // Rate card: Delhivery surface, Rajasthan to Haryana (zone B), before GST. Estimates only;
  // live Shiprocket quotes replace them once SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD are set.
  pricing: {
    enabled: false,
    targetMarginPercent: 12,
    allowDecrease: false,
    packingPaise: 1500,
    packingPerExtraItemPaise: 500,
    paymentFeeBp: 236,
    referencePincode: '122001',
    useLiveQuotes: true,
    shippingGstPercent: 18,
    rateCard: [
      { minGrams: 500, basePaise: 3800, stepGrams: 500, stepPaise: 3500 },
      { minGrams: 5000, basePaise: 17763, stepGrams: 1000, stepPaise: 2986 },
      { minGrams: 10000, basePaise: 26123, stepGrams: 1000, stepPaise: 2986 },
    ],
    deliveryIncluded: true,
    combosEnabled: false,
    comboCount: 6,
    comboMaxItems: 3,
    comboMaxWeightGrams: 12000,
    comboMinSavingPaise: 3000,
    featuredCouponCode: '',
  },
};

let cache = null;
let cacheAt = 0;

export async function getSettings({ fresh = false } = {}) {
  if (!fresh && cache && Date.now() - cacheAt < 30_000) return cache;
  const rows = await Setting.findAll();
  const merged = structuredClone(settingDefaults);
  for (const row of rows) {
    if (merged[row.key]) {
      const value = typeof row.value === 'string' ? JSON.parse(row.value) : row.value;
      merged[row.key] = { ...merged[row.key], ...value };
    }
  }
  cache = merged;
  cacheAt = Date.now();
  return merged;
}

export async function updateSettingGroup(group, input, actorUserId) {
  const schema = settingSchemas[group];
  if (!schema) throw new Error(`Unknown settings group ${group}`);
  const current = (await getSettings({ fresh: true }))[group];
  const value = schema.parse({ ...current, ...input });
  if (group === 'cod' && value.maxOrderPaise && value.minOrderPaise > value.maxOrderPaise) {
    throw Object.assign(new Error('COD minimum cannot be more than the maximum'), { status: 400, expose: true, code: 'VALIDATION', details: { maxOrderPaise: 'Must be at least the minimum order value' } });
  }
  if (group === 'shipping' && value.defaultMinDays > value.defaultMaxDays) {
    throw Object.assign(new Error('Minimum delivery days cannot exceed maximum'), { status: 400, expose: true, code: 'VALIDATION', details: { defaultMaxDays: 'Must be at least the minimum days' } });
  }
  await Setting.upsert({ key: group, value, updated_by: actorUserId ?? null });
  cache = null;
  return { before: current, after: value };
}

// The coupon the owner chose to show in the offers strip, if it is live. Cached a minute.
let couponCache = { at: 0, key: null, value: null };
async function featuredCoupon(code) {
  if (!code) return null;
  if (couponCache.key === code && Date.now() - couponCache.at < 60_000) return couponCache.value;
  const now = new Date();
  const c = await Coupon.findOne({
    where: {
      code, is_active: true,
      [Op.and]: [{ [Op.or]: [{ starts_at: null }, { starts_at: { [Op.lte]: now } }] }, { [Op.or]: [{ expires_at: null }, { expires_at: { [Op.gt]: now } }] }],
    },
  });
  const value = c && (c.usage_limit_total == null || c.used_count < c.usage_limit_total)
    ? { code: c.code, description: c.description, type: c.type, value: c.value, minOrderPaise: c.min_order_paise, firstOrderOnly: Boolean(c.first_order_only) }
    : null;
  couponCache = { at: Date.now(), key: code, value };
  return value;
}

// Only these groups are exposed to the storefront.
export async function publicSettings() {
  const s = await getSettings();
  const included = Boolean(s.pricing.enabled && s.pricing.deliveryIncluded);
  return {
    store: s.store,
    shipping: {
      // Delivery included in prices: shown as free delivery on every order.
      flatFeePaise: included ? 0 : s.shipping.flatFeePaise,
      freeShippingThresholdPaise: included ? 0 : s.shipping.freeShippingThresholdPaise,
      defaultMinDays: s.shipping.defaultMinDays,
      defaultMaxDays: s.shipping.defaultMaxDays,
    },
    cod: { enabled: s.cod.enabled, minOrderPaise: s.cod.minOrderPaise, maxOrderPaise: s.cod.maxOrderPaise, feePaise: s.cod.feePaise },
    orders: { returnWindowDays: s.orders.returnWindowDays },
    pricing: { deliveryIncluded: included },
    offers: { coupon: await featuredCoupon(s.pricing.featuredCouponCode) },
    organic: s.organic,
    rewards: s.rewards.enabled
      ? { enabled: true, pointsPer100Rupees: s.rewards.pointsPer100Rupees, pointValuePaise: s.rewards.pointValuePaise, minRedeemPoints: s.rewards.minRedeemPoints, maxRedeemPercent: s.rewards.maxRedeemPercent, referralEnabled: s.rewards.referralEnabled, refereePoints: s.rewards.refereePoints }
      : { enabled: false },
  };
}
