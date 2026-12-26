// Customer-facing JSON API, mounted at /api.
import { Router } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { z } from 'zod';
import config from '../config.js';
import * as v from '../lib/validators.js';
import { validate } from '../middleware/validate.js';
import { requireAuth, SESSION_COOKIE, CART_COOKIE, cookieOptions } from '../middleware/session.js';
import { authLimiter, checkoutLimiter, couponLimiter, formLimiter } from '../middleware/rateLimits.js';
import { badRequest, notFound, forbidden } from '../lib/errors.js';
import { imageUpload, savePrivatePhoto, saveReviewPhoto, deleteReviewPhotos, PRIVATE_DIR } from '../lib/uploads.js';
import { whatsappAvailable, whatsappOtpReady } from '../lib/whatsapp.js';
import { smsAvailable } from '../lib/sms.js';
import {
  requestOtp, loginWithOtp, createSession, revokeSession, revokeAllSessions, verifyAdminTotp, startAdminTotpSetup, verifyContact, checkOtp,
} from '../services/auth.js';
import { Address, Cart, Lead, Order, OrderItem, Product, ReturnRequest, Store, User, sequelize } from '../models/index.js';
import { listCategories, listProducts, getProductBySlug, suggest, productsBySlugs, SORTS } from '../services/catalogue.js';
import { eligibility, createReview, productReviews } from '../services/reviews.js';
import { listWishlist, wishlistProductIds, addToWishlist, removeFromWishlist } from '../services/wishlist.js';
import { publicFaqs } from '../services/faqs.js';
import { customerCode } from '../lib/customerCode.js';
import * as rewards from '../services/rewards.js';
import { subscribeStockAlert, unsubscribe } from '../services/reminders.js';
import * as cartSvc from '../services/cart.js';
import { validateCoupon } from '../services/pricing.js';
import * as orders from '../services/orders.js';
import { checkServiceability } from '../services/shipping.js';
import { publicSettings, getSettings } from '../services/settings.js';
import { renderInvoicePdf } from '../services/invoices.js';
import { createReturnRequest, RETURN_REASONS } from '../services/returns.js';
import { audit } from '../services/audit.js';
import { attributionFromRequest } from '../lib/metaCapi.js';
import { listStores } from '../services/stores.js';

const r = Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// ---- Identity ------------------------------------------------------------------------

const contactSchema = z.discriminatedUnion('channel', [
  z.object({ channel: z.literal('email'), destination: v.email }).strict(),
  z.object({ channel: z.literal('whatsapp'), destination: v.phone }).strict(),
]);

const ensureChannel = (channel) => {
  if (channel === 'whatsapp' && !whatsappAvailable()) throw badRequest('WhatsApp login is not available right now. Please use email.');
};

function serializeUser(u, session) {
  return {
    id: u.id,
    customerCode: customerCode(u.id),
    referralCode: rewards.referralCode(u.id),
    remindersOptIn: u.reminders_opt_in !== false,
    name: u.name,
    email: u.email,
    emailVerified: Boolean(u.email_verified_at),
    phone: u.phone,
    phoneVerified: Boolean(u.phone_verified_at),
    role: u.role,
    isStaff: ['admin', 'staff'].includes(u.role),
    mfaVerified: Boolean(session?.mfa_verified_at),
    mfaSetupNeeded: ['admin', 'staff'].includes(u.role) && !u.totp_enabled_at,
    marketingOptIn: Boolean(u.marketing_opt_in),
    createdAt: u.created_at,
  };
}

// "whatsapp" is the mobile-number channel; mobileVia says how the code arrives.
r.get('/auth/options', (_req, res) => {
  const via = [whatsappOtpReady() || !config.isProd ? 'whatsapp' : null, smsAvailable() ? 'sms' : null].filter(Boolean);
  res.json({ email: true, whatsapp: whatsappAvailable(), mobileVia: via });
});

r.post('/auth/otp/request', authLimiter, validate({ body: contactSchema }), wrap(async (req, res) => {
  ensureChannel(req.body.channel);
  await requestOtp({ ...req.body, purpose: 'login', ip: req.ip });
  res.json({ sent: true, channel: req.body.channel });
}));

r.post(
  '/auth/otp/verify',
  authLimiter,
  validate({ body: z.object({ channel: z.enum(['email', 'whatsapp']), destination: z.string().max(200), code: v.otp }).strict() }),
  wrap(async (req, res) => {
    const destination = (req.body.channel === 'email' ? v.email : v.phone).parse(req.body.destination);
    const { user, isNew } = await loginWithOtp({ channel: req.body.channel, destination, code: req.body.code });
    // The owner's email (ADMIN_OWNER_EMAIL, set in the hosting panel) becomes an admin on an email login;
    // the admin dashboard then asks them to set up an authenticator app before anything opens.
    if (req.body.channel === 'email' && config.ownerEmail && user.email?.toLowerCase() === config.ownerEmail && user.role !== 'admin') {
      await user.update({ role: 'admin', status: 'active' });
      await audit({ user, ip: req.ip }, 'auth.owner_promoted', { entityType: 'user', entityId: user.id });
    }
    if (req.session) await revokeSession(req.session.id); // rotate on login
    const { token, maxAgeMs } = await createSession(user, { ip: req.ip, userAgent: req.get('user-agent') });
    res.cookie(SESSION_COOKIE, token, cookieOptions(maxAgeMs));
    // A friend's referral link (?ref=CODE) counts only for a brand-new account.
    const ref = req.cookies?.parosa_ref;
    if (ref) {
      if (isNew) await rewards.attachReferral(user, ref);
      res.clearCookie('parosa_ref', cookieOptions());
    }
    const guestToken = req.cookies?.[CART_COOKIE];
    if (guestToken) {
      await cartSvc.mergeGuestCart(guestToken, user);
      res.clearCookie(CART_COOKIE, cookieOptions());
    }
    await audit({ user, ip: req.ip }, 'auth.login', { entityType: 'user', entityId: user.id, after: { channel: req.body.channel, isNew } });
    res.json({ user: serializeUser(user), isNew, needsMfa: ['admin', 'staff'].includes(user.role) });
  }),
);

r.post('/auth/admin/mfa/setup', authLimiter, requireAuth, wrap(async (req, res) => {
  const out = await startAdminTotpSetup(req.session);
  await audit(req, 'auth.mfa_setup_started', { entityType: 'user', entityId: req.user.id });
  res.json(out);
}));

r.post('/auth/admin/mfa', authLimiter, requireAuth, validate({ body: z.object({ code: z.string().max(10) }).strict() }), wrap(async (req, res) => {
  await verifyAdminTotp(req.session, req.body.code);
  await audit(req, 'auth.mfa', { entityType: 'user', entityId: req.user.id });
  res.json({ ok: true });
}));

r.post('/auth/logout', wrap(async (req, res) => {
  if (req.session) await revokeSession(req.session.id);
  res.clearCookie(SESSION_COOKIE, cookieOptions());
  res.json({ ok: true });
}));

r.post('/auth/logout-all', requireAuth, wrap(async (req, res) => {
  await revokeAllSessions(req.user.id);
  res.clearCookie(SESSION_COOKIE, cookieOptions());
  res.json({ ok: true });
}));

r.get('/me', (req, res) => res.json({ user: req.user ? serializeUser(req.user, req.session) : null }));

r.patch(
  '/me',
  requireAuth,
  validate({ body: z.object({ name: v.name.optional(), marketingOptIn: z.boolean().optional(), remindersOptIn: z.boolean().optional() }).strict() }),
  wrap(async (req, res) => {
    const patch = {};
    if (req.body.name !== undefined) patch.name = req.body.name;
    if (req.body.marketingOptIn !== undefined) patch.marketing_opt_in = req.body.marketingOptIn;
    if (req.body.remindersOptIn !== undefined) patch.reminders_opt_in = req.body.remindersOptIn;
    await req.user.update(patch);
    res.json({ user: serializeUser(req.user, req.session) });
  }),
);

// Add / change the second contact (email or WhatsApp number) with a code.
r.post('/me/contact/request', authLimiter, requireAuth, validate({ body: contactSchema }), wrap(async (req, res) => {
  ensureChannel(req.body.channel);
  await requestOtp({ ...req.body, purpose: 'verify_contact', ip: req.ip });
  res.json({ sent: true });
}));

r.post(
  '/me/contact/verify',
  authLimiter,
  requireAuth,
  validate({ body: z.object({ channel: z.enum(['email', 'whatsapp']), destination: z.string().max(200), code: v.otp }).strict() }),
  wrap(async (req, res) => {
    const destination = (req.body.channel === 'email' ? v.email : v.phone).parse(req.body.destination);
    await verifyContact(req.user, { channel: req.body.channel, destination, code: req.body.code });
    res.json({ user: serializeUser(req.user, req.session) });
  }),
);

// DPDP: data export and account deletion.
r.get('/me/export', requireAuth, wrap(async (req, res) => {
  const [addresses, userOrders] = await Promise.all([
    Address.findAll({ where: { user_id: req.user.id, deleted_at: null } }),
    Order.findAll({ where: { user_id: req.user.id }, include: [{ model: OrderItem, as: 'items' }] }),
  ]);
  res.setHeader('Content-Disposition', 'attachment; filename="parosa-my-data.json"');
  res.json({
    exportedAt: new Date(),
    profile: serializeUser(req.user),
    addresses: addresses.map(serializeAddress),
    orders: userOrders.map(orders.serializeOrderSummary),
  });
}));

r.post('/me/delete/request', authLimiter, requireAuth, wrap(async (req, res) => {
  const u = req.user;
  const channel = u.email_verified_at ? 'email' : 'whatsapp';
  await requestOtp({ channel, destination: channel === 'email' ? u.email : u.phone, purpose: 'delete_account', ip: req.ip });
  res.json({ sent: true, channel });
}));

r.post('/me/delete', authLimiter, requireAuth, validate({ body: z.object({ code: v.otp }).strict() }), wrap(async (req, res) => {
  const u = req.user;
  if (u.role !== 'customer') throw forbidden('Staff accounts are removed by the owner.');
  const channel = u.email_verified_at ? 'email' : 'whatsapp';
  await checkOtp({ channel, destination: channel === 'email' ? u.email : u.phone, purpose: 'delete_account', code: req.body.code });
  const open = await Order.count({ where: { user_id: u.id, status: ['placed', 'confirmed', 'packed', 'shipped', 'out_for_delivery'] } });
  if (open) throw badRequest('You have orders on the way. You can delete your account once they are delivered or cancelled.');
  await sequelize.transaction(async (transaction) => {
    await Address.update({ deleted_at: new Date(), full_name: 'Deleted', phone: '+910000000000', line1: 'Deleted', line2: null, landmark: null }, { where: { user_id: u.id }, transaction });
    await Cart.destroy({ where: { user_id: u.id }, transaction });
    // Order records are kept for tax law; the profile itself is anonymised.
    await u.update({ email: null, phone: null, name: null, status: 'deleted', deleted_at: new Date(), email_verified_at: null, phone_verified_at: null, marketing_opt_in: false }, { transaction });
  });
  await revokeAllSessions(u.id);
  res.clearCookie(SESSION_COOKIE, cookieOptions());
  res.json({ deleted: true });
}));

// ---- Addresses -----------------------------------------------------------------------

function serializeAddress(a) {
  return {
    id: a.id, fullName: a.full_name, phone: a.phone, line1: a.line1, line2: a.line2, landmark: a.landmark,
    city: a.city, state: a.state, pincode: a.pincode, type: a.type, isDefault: Boolean(a.is_default),
  };
}
const toAddressRow = (b) => ({
  full_name: b.fullName, phone: b.phone, line1: b.line1, line2: b.line2 || null, landmark: b.landmark || null,
  city: b.city, state: b.state, pincode: b.pincode, type: b.type,
});

r.get('/me/addresses', requireAuth, wrap(async (req, res) => {
  const rows = await Address.findAll({ where: { user_id: req.user.id, deleted_at: null }, order: [['is_default', 'DESC'], ['updated_at', 'DESC']] });
  res.json({ addresses: rows.map(serializeAddress), states: v.INDIAN_STATES });
}));

r.post('/me/addresses', requireAuth, validate({ body: v.address }), wrap(async (req, res) => {
  const count = await Address.count({ where: { user_id: req.user.id, deleted_at: null } });
  if (count >= 20) throw badRequest('You can save up to 20 addresses.');
  const makeDefault = req.body.isDefault || count === 0;
  const row = await sequelize.transaction(async (transaction) => {
    if (makeDefault) await Address.update({ is_default: false }, { where: { user_id: req.user.id }, transaction });
    return Address.create({ ...toAddressRow(req.body), user_id: req.user.id, is_default: makeDefault }, { transaction });
  });
  if (!req.user.name) await req.user.update({ name: req.body.fullName });
  res.status(201).json({ address: serializeAddress(row) });
}));

r.patch('/me/addresses/:id', requireAuth, validate({ params: z.object({ id: v.id }), body: v.address }), wrap(async (req, res) => {
  const row = await Address.findOne({ where: { id: req.params.id, user_id: req.user.id, deleted_at: null } });
  if (!row) throw notFound('Address not found.');
  await sequelize.transaction(async (transaction) => {
    if (req.body.isDefault) await Address.update({ is_default: false }, { where: { user_id: req.user.id }, transaction });
    await row.update({ ...toAddressRow(req.body), ...(req.body.isDefault ? { is_default: true } : {}) }, { transaction });
  });
  res.json({ address: serializeAddress(row) });
}));

r.post('/me/addresses/:id/default', requireAuth, validate({ params: z.object({ id: v.id }) }), wrap(async (req, res) => {
  const row = await Address.findOne({ where: { id: req.params.id, user_id: req.user.id, deleted_at: null } });
  if (!row) throw notFound('Address not found.');
  await sequelize.transaction(async (transaction) => {
    await Address.update({ is_default: false }, { where: { user_id: req.user.id }, transaction });
    await row.update({ is_default: true }, { transaction });
  });
  res.json({ ok: true });
}));

r.delete('/me/addresses/:id', requireAuth, validate({ params: z.object({ id: v.id }) }), wrap(async (req, res) => {
  const row = await Address.findOne({ where: { id: req.params.id, user_id: req.user.id, deleted_at: null } });
  if (!row) throw notFound('Address not found.');
  await row.update({ deleted_at: new Date(), is_default: false });
  if (row.is_default) {
    const next = await Address.findOne({ where: { user_id: req.user.id, deleted_at: null }, order: [['updated_at', 'DESC']] });
    if (next) await next.update({ is_default: true });
  }
  res.json({ ok: true });
}));

// ---- Catalogue & public info -------------------------------------------------------------

r.get('/settings/public', wrap(async (_req, res) => res.json(await publicSettings())));
r.get('/categories', wrap(async (_req, res) => res.json({ categories: await listCategories() })));

const rupees = z.coerce.number().int().min(0).max(1_000_000);
r.get(
  '/products',
  validate({
    query: z.object({
      category: z.string().max(80).optional(),
      q: z.string().max(60).optional(),
      sort: z.enum(SORTS).optional(),
      min: rupees.optional(),
      max: rupees.optional(),
      inStock: z.enum(['1', 'true']).optional(),
    }),
  }),
  wrap(async (req, res) => {
    const { min, max, inStock, ...rest } = req.validQuery;
    res.json({ products: await listProducts({ ...rest, minPrice: min != null ? min * 100 : undefined, maxPrice: max != null ? max * 100 : undefined, inStock: Boolean(inStock) }) });
  }),
);

r.get('/search/suggest', validate({ query: z.object({ q: z.string().max(60).default('') }) }), wrap(async (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=60');
  res.json(await suggest(req.validQuery.q));
}));

// Recently viewed: the browser keeps the slugs, the server returns current prices and stock.
r.get('/products/by-slugs', validate({ query: z.object({ slugs: z.string().max(1000).default('') }) }), wrap(async (req, res) => {
  const slugs = req.validQuery.slugs.split(',').map((s) => s.trim()).filter((s) => /^[a-z0-9-]{1,160}$/.test(s));
  res.json({ products: await productsBySlugs(slugs) });
}));

r.get('/products/:slug', wrap(async (req, res) => {
  const product = await getProductBySlug(String(req.params.slug).slice(0, 160));
  if (!product) throw notFound('Product not found.');
  res.json({ product });
}));

const productIdFor = async (slug) => {
  const p = await Product.findOne({ where: { slug: String(slug).slice(0, 160), is_active: true }, attributes: ['id'] });
  if (!p) throw notFound('Product not found.');
  return p.id;
};

r.get('/products/:slug/reviews', validate({ query: z.object({ page: z.coerce.number().int().min(1).max(500).default(1), photos: z.enum(['1']).optional() }) }), wrap(async (req, res) => {
  const id = await productIdFor(req.params.slug);
  res.json(await productReviews(id, { page: req.validQuery.page, withPhotos: Boolean(req.validQuery.photos) }));
}));

r.get('/products/:slug/review-eligibility', wrap(async (req, res) => {
  res.json(await eligibility(req.user, await productIdFor(req.params.slug)));
}));

r.post('/products/:slug/reviews', formLimiter, requireAuth, imageUpload(3).array('photos', 3), wrap(async (req, res) => {
  const body = z
    .object({
      rating: z.coerce.number().int().min(1, 'Choose a star rating').max(5),
      title: z.string().trim().max(120).optional(),
      body: z.string().trim().max(2000).optional(),
    })
    .strict()
    .parse(req.body);
  const productId = await productIdFor(req.params.slug);
  const check = await eligibility(req.user, productId);
  if (!check.canReview) throw badRequest(check.reason === 'reviewed' ? 'You have already reviewed this product.' : 'You can review a product once an order with it has been delivered.');
  const photos = [];
  try {
    for (const f of req.files || []) photos.push(await saveReviewPhoto(f.buffer));
    const review = await createReview(req.user, productId, body, photos);
    await audit(req, 'review.create', { entityType: 'review', entityId: review.id, after: { productId, rating: body.rating } });
    res.status(201).json({ id: review.id, status: review.status });
  } catch (err) {
    await deleteReviewPhotos(photos);
    throw err;
  }
}));

r.get('/products/:slug/faqs', wrap(async (req, res) => res.json({ faqs: await publicFaqs(await productIdFor(req.params.slug)) })));
r.get('/faqs', wrap(async (_req, res) => res.json({ faqs: await publicFaqs(null) })));

// ---- Rewards ------------------------------------------------------------------------------------

r.get('/me/rewards', requireAuth, wrap(async (req, res) => {
  const rules = (await getSettings()).rewards;
  if (!rules.enabled) return res.json({ enabled: false });
  res.json({
    enabled: true,
    balance: await rewards.balance(req.user.id),
    history: await rewards.history(req.user.id),
    referralCode: rewards.referralCode(req.user.id),
    rules: {
      pointsPer100Rupees: rules.pointsPer100Rupees, pointValuePaise: rules.pointValuePaise, minRedeemPoints: rules.minRedeemPoints,
      maxRedeemPercent: rules.maxRedeemPercent, expiryDays: rules.expiryDays,
      referralEnabled: rules.referralEnabled, referrerPoints: rules.referrerPoints, refereePoints: rules.refereePoints,
    },
  });
}));

// ---- Back in stock and reminder preferences ------------------------------------------------------

r.post('/stock-alerts', formLimiter, validate({ body: z.object({ variantId: v.id, email: v.email.optional() }).strict() }), wrap(async (req, res) => {
  if (!req.user && !req.body.email) throw badRequest('Enter your email so we can tell you.', { fields: { email: 'Required' } });
  const out = await subscribeStockAlert({ variantId: req.body.variantId, user: req.user, email: req.user ? null : req.body.email });
  if (!out.ok) throw badRequest(out.reason === 'in_stock' ? 'Good news: this pack is in stock now.' : 'Product not found.');
  res.status(201).json({ ok: true });
}));

r.post('/unsubscribe', formLimiter, validate({ body: z.object({ t: z.string().max(60) }).strict() }), wrap(async (req, res) => {
  if (!(await unsubscribe(req.body.t))) throw badRequest('This link is not valid. You can switch reminders off in your account.');
  res.json({ ok: true });
}));

// ---- Wishlist ----------------------------------------------------------------------------------

r.get('/me/wishlist', requireAuth, wrap(async (req, res) => res.json({ products: await listWishlist(req.user.id) })));
r.get('/me/wishlist/ids', wrap(async (req, res) => res.json({ ids: req.user ? await wishlistProductIds(req.user.id) : [] })));
r.post('/me/wishlist', requireAuth, validate({ body: z.object({ productId: v.id }).strict() }), wrap(async (req, res) => {
  await addToWishlist(req.user.id, req.body.productId);
  res.status(201).json({ ok: true });
}));
r.delete('/me/wishlist/:productId', requireAuth, validate({ params: z.object({ productId: v.id }) }), wrap(async (req, res) => {
  await removeFromWishlist(req.user.id, req.params.productId);
  res.json({ ok: true });
}));

r.get('/serviceability', validate({ query: z.object({ pincode: v.pincode }) }), wrap(async (req, res) => {
  const s = await checkServiceability(req.validQuery.pincode);
  const settings = await getSettings();
  const date = (d) => {
    const x = new Date();
    x.setDate(x.getDate() + d);
    return x.toISOString().slice(0, 10);
  };
  res.json({
    pincode: req.validQuery.pincode,
    serviceable: s.serviceable,
    codAvailable: s.serviceable && s.codAvailable && settings.cod.enabled,
    expectedDelivery: s.serviceable ? { from: date(s.minDays), to: date(s.maxDays) } : null,
    city: s.city,
    state: s.state,
  });
}));

r.get('/stores', wrap(async (_req, res) => res.json({ stores: await listStores() })));

const leadSchema = z
  .object({
    type: z.enum(['distributor', 'organic_waitlist', 'contact']),
    name: v.name,
    phone: v.phone,
    email: v.email.optional().or(z.literal('')),
    firmName: z.string().trim().max(160).optional(),
    city: z.string().trim().max(80).optional(),
    state: z.string().trim().max(80).optional(),
    gstin: z.string().trim().toUpperCase().regex(/^([0-9A-Z]{15})?$/, 'GSTIN must be 15 characters').optional(),
    message: z.string().trim().max(1000).optional(),
    consent: z.literal(true, { message: 'Please agree to be contacted.' }),
    website: z.string().max(0).optional(), // honeypot: real people leave it empty
  })
  .strict();

r.post('/leads', formLimiter, validate({ body: leadSchema }), wrap(async (req, res) => {
  const b = req.body;
  if (b.type === 'organic_waitlist') {
    const s = await getSettings();
    if (!s.organic.waitlistOpen) throw badRequest('The waitlist is closed right now.');
  }
  const dup = await Lead.findOne({ where: { type: b.type, phone: b.phone, status: 'new' } });
  if (!dup) {
    await Lead.create({
      type: b.type, name: b.name, phone: b.phone, email: b.email || null, firm_name: b.firmName || null, city: b.city || null,
      state: b.state || null, gstin: b.gstin || null, message: b.message || null,
    });
  }
  // Same response either way, so the form does not reveal who has already applied.
  res.status(201).json({ ok: true });
}));

r.get('/organic/status', wrap(async (_req, res) => {
  const s = await getSettings();
  const taken = await Lead.count({ where: { type: 'organic_waitlist', status: ['new', 'contacted', 'converted'] } });
  res.json({ open: s.organic.waitlistOpen, harvestLabel: s.organic.harvestLabel, totalSlots: s.organic.totalSlots, remaining: Math.max(0, s.organic.totalSlots - taken) });
}));

// ---- Cart -----------------------------------------------------------------------------

async function cartFor(req, res, { create = false } = {}) {
  const guestToken = req.user ? null : req.cookies?.[CART_COOKIE];
  if (!create) return cartSvc.findCart({ user: req.user, guestToken });
  const { cart, newGuestToken } = await cartSvc.getOrCreateCart({ user: req.user, guestToken });
  if (newGuestToken) res.cookie(CART_COOKIE, newGuestToken, cookieOptions(30 * 86400e3));
  return cart;
}

r.get('/cart', wrap(async (req, res) => res.json({ cart: await cartSvc.viewCart(await cartFor(req, res), { user: req.user }) })));

r.post('/cart/items', validate({ body: z.object({ variantId: v.id, quantity: z.number().int().min(1).max(20).default(1) }).strict() }), wrap(async (req, res) => {
  const cart = await cartFor(req, res, { create: true });
  const result = await cartSvc.addItem(cart, req.body.variantId, req.body.quantity);
  res.json({ result, cart: await cartSvc.viewCart(await cartSvc.reloadCart(cart), { user: req.user }) });
}));

r.patch('/cart/items/:itemId', validate({ params: z.object({ itemId: v.id }), body: z.object({ quantity: z.number().int().min(0).max(20) }).strict() }), wrap(async (req, res) => {
  const cart = await cartFor(req, res);
  if (!cart) throw notFound('Your cart is empty.');
  const result = await cartSvc.setItemQuantity(cart, req.params.itemId, req.body.quantity);
  res.json({ result, cart: await cartSvc.viewCart(await cartSvc.reloadCart(cart), { user: req.user }) });
}));

r.delete('/cart/items/:itemId', validate({ params: z.object({ itemId: v.id }) }), wrap(async (req, res) => {
  const cart = await cartFor(req, res);
  if (cart) await cartSvc.removeItem(cart, req.params.itemId);
  res.json({ cart: await cartSvc.viewCart(await cartFor(req, res), { user: req.user }) });
}));

r.post('/cart/coupon', couponLimiter, requireAuth, validate({ body: z.object({ code: z.string().trim().min(1).max(40) }).strict() }), wrap(async (req, res) => {
  const cart = await cartFor(req, res);
  if (!cart) throw badRequest('Your cart is empty.');
  const view = await cartSvc.viewCart(cart, { user: req.user });
  await validateCoupon(req.body.code, { user: req.user, itemsSubtotalPaise: view.totals.itemsSubtotalPaise });
  await cart.update({ coupon_code: req.body.code.toUpperCase() });
  res.json({ cart: await cartSvc.viewCart(await cartFor(req, res), { user: req.user }) });
}));

r.delete('/cart/coupon', requireAuth, wrap(async (req, res) => {
  const cart = await cartFor(req, res);
  if (cart) await cart.update({ coupon_code: null });
  res.json({ cart: await cartSvc.viewCart(await cartFor(req, res), { user: req.user }) });
}));

// ---- Checkout and payment ---------------------------------------------------------------

const checkoutBody = z
  .object({
    addressId: v.id,
    paymentMethod: z.enum(['prepaid', 'cod']),
    couponCode: z.string().trim().max(40).nullable().optional(),
    customerNote: z.string().trim().max(500).optional(),
    gstin: z.string().trim().toUpperCase().regex(/^([0-9A-Z]{15})?$/, 'GSTIN must be 15 characters').optional(),
    usePoints: z.boolean().optional(),
  })
  .strict();

r.post('/checkout/quote', checkoutLimiter, requireAuth, validate({ body: checkoutBody }), wrap(async (req, res) => {
  res.json(await orders.quote(req.user, req.body));
}));

r.post('/checkout/place-order', checkoutLimiter, requireAuth, validate({ body: checkoutBody }), wrap(async (req, res) => {
  const { order } = await orders.placeOrder(req.user, { ...req.body, idempotencyKey: req.get('idempotency-key'), adAttribution: attributionFromRequest(req) });
  const payload = { orderNumber: order.order_number, status: order.status, paymentMethod: order.payment_method };
  if (order.payment_method === 'prepaid' && order.status === 'pending_payment') payload.payment = await orders.startPayment(req.user, order.order_number);
  res.status(201).json(payload);
}));

r.post('/orders/:orderNumber/pay', checkoutLimiter, requireAuth, wrap(async (req, res) => {
  res.json({ payment: await orders.startPayment(req.user, String(req.params.orderNumber)) });
}));

r.post(
  '/payments/razorpay/verify',
  checkoutLimiter,
  requireAuth,
  validate({
    body: z
      .object({
        razorpayOrderId: z.string().regex(/^order_[A-Za-z0-9]{8,40}$/),
        razorpayPaymentId: z.string().regex(/^pay_[A-Za-z0-9]{8,40}$/),
        razorpaySignature: z.string().regex(/^[a-f0-9]{64}$/),
      })
      .strict(),
  }),
  wrap(async (req, res) => res.json(await orders.verifyPayment(req.user, req.body))),
);

// ---- My orders -------------------------------------------------------------------------------

r.get('/orders', requireAuth, validate({ query: z.object({ page: z.coerce.number().int().min(1).max(500).default(1) }) }), wrap(async (req, res) => {
  res.json(await orders.listUserOrders(req.user, { page: req.validQuery.page }));
}));

r.get('/orders/:orderNumber', requireAuth, wrap(async (req, res) => {
  const order = await orders.loadOrderForUser(req.user, String(req.params.orderNumber));
  res.json({ order: await orders.serializeOrderDetail(order), returnReasons: RETURN_REASONS });
}));

r.post('/orders/:orderNumber/cancel', requireAuth, validate({ body: z.object({ reason: z.string().trim().min(2).max(300) }).strict() }), wrap(async (req, res) => {
  const order = await orders.loadOrderForUser(req.user, String(req.params.orderNumber));
  await orders.cancelOrder(order, { actor: 'customer', actorUserId: req.user.id, reason: req.body.reason });
  const fresh = await orders.loadOrderForUser(req.user, order.order_number);
  res.json({ order: await orders.serializeOrderDetail(fresh) });
}));

r.post('/orders/:orderNumber/reorder', requireAuth, wrap(async (req, res) => {
  const order = await orders.loadOrderForUser(req.user, String(req.params.orderNumber));
  const { cart } = await cartSvc.getOrCreateCart({ user: req.user });
  let added = 0;
  for (const it of order.items) {
    if (!it.variant_id) continue;
    try {
      await cartSvc.addItem(cart, it.variant_id, it.quantity);
      added += 1;
    } catch {
      /* skipped: out of stock or discontinued */
    }
  }
  res.json({ added, skipped: order.items.length - added });
}));

r.get('/orders/:orderNumber/invoice', requireAuth, wrap(async (req, res) => {
  const order = await orders.loadOrderForUser(req.user, String(req.params.orderNumber));
  const pdf = await renderInvoicePdf(order.id);
  if (!pdf) throw notFound('The invoice is issued when your order ships.');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="Parosa-${order.invoice_number.replaceAll('/', '-')}.pdf"`);
  res.send(pdf);
}));

r.post('/orders/:orderNumber/returns', formLimiter, requireAuth, imageUpload(4).array('photos', 4), wrap(async (req, res) => {
  const body = z
    .object({
      reason: z.enum(Object.keys(RETURN_REASONS)),
      description: z.string().trim().max(1000).optional(),
      items: z.string().max(2000).transform((s, ctx) => {
        try {
          return z.array(z.object({ orderItemId: v.id, quantity: z.coerce.number().int().min(1).max(20) })).min(1).parse(JSON.parse(s));
        } catch {
          ctx.addIssue({ code: 'custom', message: 'Select at least one item.' });
          return z.NEVER;
        }
      }),
      customerUpi: z.string().trim().max(80).optional(),
    })
    .strict()
    .parse(req.body);
  const order = await orders.loadOrderForUser(req.user, String(req.params.orderNumber));
  const photos = [];
  for (const f of req.files || []) photos.push(await savePrivatePhoto(f.buffer, `returns/${order.id}`));
  const rr = await createReturnRequest(req.user, order.order_number, body, photos);
  res.status(201).json({ id: rr.id, status: rr.status });
}));

// Private photo access: the owner of the order, or staff.
r.get('/private/returns/:orderId/:file', requireAuth, wrap(async (req, res) => {
  const orderId = Number(req.params.orderId);
  const file = String(req.params.file);
  if (!/^[A-Za-z0-9_-]+\.webp$/.test(file)) throw notFound();
  const isStaff = ['admin', 'staff'].includes(req.user.role) && req.session?.mfa_verified_at;
  if (!isStaff) {
    const own = await Order.count({ where: { id: orderId, user_id: req.user.id } });
    if (!own) throw notFound();
  }
  const full = path.join(PRIVATE_DIR, 'returns', String(orderId), file);
  if (!fs.existsSync(full)) throw notFound();
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.sendFile(full);
}));

export default r;
export { serializeUser, serializeAddress };
