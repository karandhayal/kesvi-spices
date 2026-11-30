// Business settings editable from the admin dashboard (Settings tab).
// Each group is validated with zod; defaults apply until the owner saves a value.
import { z } from 'zod';
import { Setting } from '../models/index.js';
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

// Only these groups are exposed to the storefront.
export async function publicSettings() {
  const s = await getSettings();
  return {
    store: s.store,
    shipping: {
      flatFeePaise: s.shipping.flatFeePaise,
      freeShippingThresholdPaise: s.shipping.freeShippingThresholdPaise,
      defaultMinDays: s.shipping.defaultMinDays,
      defaultMaxDays: s.shipping.defaultMaxDays,
    },
    cod: { enabled: s.cod.enabled, minOrderPaise: s.cod.minOrderPaise, maxOrderPaise: s.cod.maxOrderPaise, feePaise: s.cod.feePaise },
    orders: { returnWindowDays: s.orders.returnWindowDays },
    organic: s.organic,
    rewards: s.rewards.enabled
      ? { enabled: true, pointsPer100Rupees: s.rewards.pointsPer100Rupees, pointValuePaise: s.rewards.pointValuePaise, minRedeemPoints: s.rewards.minRedeemPoints, maxRedeemPercent: s.rewards.maxRedeemPercent, referralEnabled: s.rewards.referralEnabled, refereePoints: s.rewards.refereePoints }
      : { enabled: false },
  };
}
