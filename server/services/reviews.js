// Product reviews. Only a customer with a delivered order for the product can review it,
// one review per customer per product, and nothing is shown until an admin approves it.
import { Op } from 'sequelize';
import { Order, OrderItem, Product, Review, User, sequelize } from '../models/index.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { deleteReviewPhotos } from '../lib/uploads.js';

export const REVIEW_STATUSES = ['pending', 'approved', 'rejected'];

/** "Asha Verma" → "Asha V."; no name → "Parosa customer". */
export function displayName(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Parosa customer';
  const first = parts[0].slice(0, 40);
  return parts.length > 1 ? `${first} ${parts.at(-1)[0].toUpperCase()}.` : first;
}

const photosOf = (r) => (Array.isArray(r.photos) ? r.photos : r.photos ? JSON.parse(r.photos) : []);

export function serializeReview(r, { forOwner = false } = {}) {
  return {
    id: r.id,
    rating: r.rating,
    title: r.title,
    body: r.body,
    photos: photosOf(r),
    name: r.display_name,
    verified: Boolean(r.order_item_id),
    createdAt: r.created_at,
    ...(forOwner ? { status: r.status } : {}),
  };
}

/** The delivered order item that makes this customer eligible, or null. */
async function deliveredItem(userId, productId) {
  return OrderItem.findOne({
    where: { product_id: productId },
    include: [{ model: Order, as: 'order', where: { user_id: userId, status: 'delivered' }, attributes: [] }],
    order: [['id', 'DESC']],
  });
}

export async function eligibility(user, productId) {
  if (!user) return { canReview: false, reason: 'login' };
  const existing = await Review.findOne({ where: { user_id: user.id, product_id: productId } });
  if (existing && existing.status !== 'rejected') return { canReview: false, reason: 'reviewed', review: serializeReview(existing, { forOwner: true }) };
  const item = await deliveredItem(user.id, productId);
  if (!item) return { canReview: false, reason: 'not_delivered' };
  return { canReview: true };
}

export async function createReview(user, productId, { rating, title, body }, photoPaths = []) {
  const product = await Product.findOne({ where: { id: productId, is_active: true } });
  if (!product) throw notFound('Product not found.');
  const item = await deliveredItem(user.id, productId);
  if (!item) throw badRequest('You can review a product once an order with it has been delivered.');
  const values = {
    rating, title: title || null, body: body || null, photos: photoPaths.length ? photoPaths : null,
    display_name: displayName(user.name), order_item_id: item.id, status: 'pending', admin_note: null, decided_by: null, decided_at: null,
  };
  const existing = await Review.findOne({ where: { user_id: user.id, product_id: productId } });
  if (existing) {
    if (existing.status !== 'rejected') throw conflict('You have already reviewed this product.');
    await deleteReviewPhotos(photosOf(existing));
    return existing.update(values); // a rejected review may be rewritten and goes back to the queue
  }
  return Review.create({ ...values, product_id: productId, user_id: user.id });
}

/** Approved reviews for a product page, newest first, plus the star distribution. */
export async function productReviews(productId, { page = 1, pageSize = 10, withPhotos = false } = {}) {
  const where = { product_id: productId, status: 'approved', ...(withPhotos ? { photos: { [Op.ne]: null } } : {}) };
  const [rows, total, dist] = await Promise.all([
    Review.findAll({ where, order: [['created_at', 'DESC'], ['id', 'DESC']], limit: pageSize, offset: (page - 1) * pageSize }),
    Review.count({ where }),
    Review.findAll({ where: { product_id: productId, status: 'approved' }, attributes: ['rating', [sequelize.fn('COUNT', sequelize.col('id')), 'n']], group: ['rating'], raw: true }),
  ]);
  const distribution = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  for (const d of dist) distribution[d.rating] = Number(d.n);
  return { reviews: rows.map((r) => serializeReview(r)), total, page, pageSize, distribution };
}

/** Recompute the product's approved-review average and count. */
export async function refreshProductRating(productId, transaction) {
  const [row] = await Review.findAll({
    where: { product_id: productId, status: 'approved' },
    attributes: [[sequelize.fn('AVG', sequelize.col('rating')), 'avg'], [sequelize.fn('COUNT', sequelize.col('id')), 'n']],
    raw: true,
    transaction,
  });
  const n = Number(row?.n || 0);
  await Product.update({ rating_count: n, rating_avg: n ? Math.round(Number(row.avg) * 100) / 100 : null }, { where: { id: productId }, transaction });
}

export async function adminListReviews({ status = 'pending', page = 1, pageSize = 30 } = {}) {
  const { rows, count } = await Review.findAndCountAll({
    where: { status },
    include: [
      { model: Product, as: 'product', attributes: ['id', 'name', 'slug'] },
      { model: User, as: 'user', attributes: ['id', 'name', 'email', 'phone'] },
    ],
    order: [['created_at', status === 'pending' ? 'ASC' : 'DESC']],
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });
  return {
    total: count,
    reviews: rows.map((r) => ({
      ...serializeReview(r, { forOwner: true }),
      adminNote: r.admin_note,
      decidedAt: r.decided_at,
      product: r.product ? { id: r.product.id, name: r.product.name, slug: r.product.slug } : null,
      customer: r.user ? { id: r.user.id, name: r.user.name, email: r.user.email, phone: r.user.phone } : null,
    })),
  };
}

/** Approve or reject; keeps the product's rating in step. Rejected photos are deleted. */
export async function decideReview(id, { decision, note }, adminId) {
  const review = await Review.findByPk(id);
  if (!review) throw notFound('Review not found.');
  const before = review.status;
  await sequelize.transaction(async (transaction) => {
    await review.update(
      { status: decision === 'approve' ? 'approved' : 'rejected', admin_note: note || null, decided_by: adminId, decided_at: new Date() },
      { transaction },
    );
    await refreshProductRating(review.product_id, transaction);
  });
  if (decision === 'reject') {
    await deleteReviewPhotos(photosOf(review));
    await review.update({ photos: null });
  }
  return { review, before };
}

export const pendingReviewCount = () => Review.count({ where: { status: 'pending' } });
