// Saved products per customer. Adding twice is a no-op (unique user + product).
import { Product, WishlistItem } from '../models/index.js';
import { notFound } from '../lib/errors.js';
import { listProducts } from './catalogue.js';

export async function wishlistProductIds(userId) {
  const rows = await WishlistItem.findAll({ where: { user_id: userId }, attributes: ['product_id'], order: [['created_at', 'DESC']] });
  return rows.map((r) => r.product_id);
}

export async function listWishlist(userId) {
  const rows = await WishlistItem.findAll({ where: { user_id: userId }, include: [{ model: Product, as: 'product', attributes: ['slug'] }], order: [['created_at', 'DESC'], ['id', 'DESC']] });
  const slugs = rows.map((r) => r.product?.slug).filter(Boolean);
  const cards = await listProducts({ slugs });
  const bySlug = new Map(cards.map((c) => [c.slug, c]));
  return slugs.map((s) => bySlug.get(s)).filter(Boolean); // newest saved first; inactive products drop out
}

export async function addToWishlist(userId, productId) {
  const product = await Product.findOne({ where: { id: productId, is_active: true }, attributes: ['id'] });
  if (!product) throw notFound('Product not found.');
  await WishlistItem.findOrCreate({ where: { user_id: userId, product_id: productId }, defaults: { user_id: userId, product_id: productId } });
}

export async function removeFromWishlist(userId, productId) {
  await WishlistItem.destroy({ where: { user_id: userId, product_id: productId } });
}
