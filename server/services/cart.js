// Server-side cart. Guests are identified by an httpOnly random cookie (stored hashed);
// logged-in users have one cart, and a guest cart is merged in at login.
import { Cart, CartItem, Category, Product, ProductImage, Variant, sequelize } from '../models/index.js';
import { hmac, randomToken } from '../lib/crypto.js';
import { badRequest, notFound } from '../lib/errors.js';
import { available, serializeVariant } from './catalogue.js';
import { priceLines, validateCoupon } from './pricing.js';
import { getSettings } from './settings.js';

export const MAX_LINE_QTY = 20;
export const MAX_LINES = 30;
const GUEST_CART_DAYS = 30;

const itemInclude = [
  {
    model: CartItem,
    as: 'items',
    include: [
      {
        model: Variant,
        as: 'variant',
        include: [
          {
            model: Product,
            as: 'product',
            include: [
              { model: Category, as: 'category' },
              { model: ProductImage, as: 'images' },
            ],
          },
        ],
      },
    ],
  },
];

export async function findCart({ user, guestToken }) {
  if (user) return Cart.findOne({ where: { user_id: user.id }, include: itemInclude });
  if (guestToken) return Cart.findOne({ where: { guest_token_hash: hmac(`cart:${guestToken}`) }, include: itemInclude });
  return null;
}

export const reloadCart = (cart) => Cart.findByPk(cart.id, { include: itemInclude });

/** Returns { cart, newGuestToken? } — creates the cart lazily on first add. */
export async function getOrCreateCart({ user, guestToken }) {
  const existing = await findCart({ user, guestToken });
  if (existing) return { cart: existing };
  if (user) {
    if (!(await Cart.findOne({ where: { user_id: user.id } }))) await Cart.create({ user_id: user.id }).catch(() => null);
    return { cart: await findCart({ user }) };
  }
  const token = randomToken(24);
  await Cart.create({
    guest_token_hash: hmac(`cart:${token}`),
    expires_at: new Date(Date.now() + GUEST_CART_DAYS * 86400e3),
  });
  return { cart: await findCart({ guestToken: token }), newGuestToken: token };
}

async function loadVariant(variantId, transaction) {
  const variant = await Variant.findByPk(variantId, {
    include: [{ model: Product, as: 'product', include: [{ model: Category, as: 'category' }] }],
    transaction,
  });
  if (!variant || !variant.is_active || !variant.product?.is_active || !variant.product.category?.is_active) {
    throw notFound('This product is no longer available.');
  }
  return variant;
}

// The cart's updated_at is "last touched": abandoned-cart reminders wait from this moment.
const touch = (cart) => Cart.update({ updated_at: new Date() }, { where: { id: cart.id } });

export async function addItem(cart, variantId, quantity) {
  const variant = await loadVariant(variantId);
  const stock = available(variant);
  if (stock <= 0) throw badRequest('This pack size is out of stock.', { code: 'OUT_OF_STOCK' });
  const existing = await CartItem.findOne({ where: { cart_id: cart.id, variant_id: variant.id } });
  if (!existing && (await CartItem.count({ where: { cart_id: cart.id } })) >= MAX_LINES) {
    throw badRequest('Your cart is full. Remove something to add more.');
  }
  const wanted = (existing?.quantity ?? 0) + quantity;
  const qty = Math.min(wanted, stock, MAX_LINE_QTY);
  if (existing) await existing.update({ quantity: qty });
  else await CartItem.create({ cart_id: cart.id, variant_id: variant.id, quantity: qty });
  await touch(cart);
  return { capped: qty < wanted, quantity: qty };
}

export async function setItemQuantity(cart, itemId, quantity) {
  const item = await CartItem.findOne({ where: { id: itemId, cart_id: cart.id } });
  if (!item) throw notFound('That item is not in your cart.');
  if (quantity <= 0) {
    await item.destroy();
    return { removed: true };
  }
  const variant = await loadVariant(item.variant_id);
  const qty = Math.min(quantity, available(variant), MAX_LINE_QTY);
  if (qty <= 0) {
    await item.destroy();
    return { removed: true };
  }
  await item.update({ quantity: qty });
  await touch(cart);
  return { capped: qty < quantity, quantity: qty };
}

export async function removeItem(cart, itemId) {
  await CartItem.destroy({ where: { id: itemId, cart_id: cart.id } });
}

export async function clearCart(cartId, transaction) {
  await CartItem.destroy({ where: { cart_id: cartId }, transaction });
  await Cart.update({ coupon_code: null }, { where: { id: cartId }, transaction });
}

/** Move a guest cart's lines into the user's cart (called right after login). */
export async function mergeGuestCart(guestToken, user) {
  if (!guestToken) return;
  const guest = await Cart.findOne({ where: { guest_token_hash: hmac(`cart:${guestToken}`) }, include: itemInclude });
  if (!guest) return;
  await sequelize.transaction(async (transaction) => {
    const userCart = (await Cart.findOne({ where: { user_id: user.id }, transaction })) || (await Cart.create({ user_id: user.id }, { transaction }));
    for (const line of guest.items || []) {
      const stock = line.variant ? available(line.variant) : 0;
      if (stock <= 0) continue;
      const existing = await CartItem.findOne({ where: { cart_id: userCart.id, variant_id: line.variant_id }, transaction });
      const qty = Math.min((existing?.quantity ?? 0) + line.quantity, stock, MAX_LINE_QTY);
      if (existing) await existing.update({ quantity: qty }, { transaction });
      else await CartItem.create({ cart_id: userCart.id, variant_id: line.variant_id, quantity: qty }, { transaction });
    }
    await guest.destroy({ transaction });
  });
}

/** Cart as the client sees it: live prices, stock warnings and totals. */
export async function viewCart(cart, { user } = {}) {
  const settings = await getSettings();
  if (!cart) return emptyView(settings);
  const lines = [];
  const notices = [];
  for (const item of (cart.items || []).sort((a, b) => a.id - b.id)) {
    const v = item.variant;
    const sellable = v && v.is_active && v.product?.is_active && v.product?.category?.is_active;
    const stock = sellable ? available(v) : 0;
    const images = (v?.product?.images || []).sort((a, b) => a.sort_order - b.sort_order);
    const line = {
      id: item.id,
      quantity: item.quantity,
      product: v?.product
        ? { slug: v.product.slug, name: v.product.name, color: v.product.color || v.product.category?.color, image: images[0] ? { path: images[0].path, alt: images[0].alt } : null }
        : null,
      variant: v ? serializeVariant(v) : null,
      problem: null,
    };
    if (!sellable) line.problem = 'No longer available';
    else if (stock <= 0) line.problem = 'Out of stock';
    else if (item.quantity > stock) line.problem = `Only ${stock} left`;
    if (line.problem) notices.push(`${line.product?.name ?? 'An item'} (${v?.label ?? ''}): ${line.problem}`);
    lines.push(line);
  }

  const purchasable = (cart.items || [])
    .filter((i) => i.variant?.is_active && i.variant.product?.is_active && available(i.variant) > 0)
    .map((i) => ({ variant: i.variant, quantity: Math.min(i.quantity, available(i.variant)) }));

  let coupon = null;
  let couponError = null;
  if (cart.coupon_code) {
    const subtotal = purchasable.reduce((s, l) => s + l.variant.price_paise * l.quantity, 0);
    try {
      coupon = await validateCoupon(cart.coupon_code, { user, itemsSubtotalPaise: subtotal });
    } catch (err) {
      couponError = err.message;
    }
  }
  const totals = priceLines(purchasable, { coupon, settings });
  return {
    id: cart.id,
    lines,
    notices,
    itemCount: lines.reduce((s, l) => s + (l.problem === 'No longer available' ? 0 : l.quantity), 0),
    couponCode: cart.coupon_code,
    couponError,
    totals: stripItems(totals),
    canCheckout: purchasable.length > 0,
  };
}

const stripItems = ({ items: _i, ...rest }) => rest;

function emptyView(settings) {
  return {
    id: null,
    lines: [],
    notices: [],
    itemCount: 0,
    couponCode: null,
    couponError: null,
    totals: stripItems(priceLines([], { settings })),
    canCheckout: false,
  };
}
