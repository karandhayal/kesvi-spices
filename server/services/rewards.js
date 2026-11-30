// Parosa points. A signed ledger: earning, redeeming, reversals, referral bonuses and expiry
// are rows; the balance is their sum. Rules come from Admin > Settings > Rewards and the
// whole feature is off until the owner switches it on.
import { Op } from 'sequelize';
import { Order, PointsEntry, User, sequelize } from '../models/index.js';
import { getSettings } from './settings.js';

// ---- Referral codes: readable, unique, derived from the account id (P + base36) -------------
const REF_OFFSET = 46656; // 36^3, so every code has at least 4 characters after the P
export const referralCode = (userId) => `P${(Number(userId) + REF_OFFSET).toString(36).toUpperCase()}`;
export function parseReferralCode(code) {
  const m = /^P([0-9A-Z]{4,8})$/.exec(String(code || '').trim().toUpperCase());
  if (!m) return null;
  const id = parseInt(m[1], 36) - REF_OFFSET;
  return id > 0 ? id : null;
}

export async function balance(userId, { transaction } = {}) {
  const sum = await PointsEntry.sum('points', { where: { user_id: userId }, transaction });
  return Math.max(0, Number(sum || 0));
}

export async function history(userId, { limit = 50 } = {}) {
  const rows = await PointsEntry.findAll({ where: { user_id: userId }, order: [['created_at', 'DESC'], ['id', 'DESC']], limit });
  const orderIds = rows.map((r) => r.order_id).filter(Boolean);
  const orders = orderIds.length ? await Order.findAll({ where: { id: orderIds }, attributes: ['id', 'order_number'] }) : [];
  const num = new Map(orders.map((o) => [o.id, o.order_number]));
  return rows.map((r) => ({ id: r.id, kind: r.kind, points: r.points, note: r.note, orderNumber: num.get(r.order_id) || null, expiresAt: r.expires_at, createdAt: r.created_at }));
}

/** How many points this cart may use, and what they are worth. */
export function redeemable({ balance: bal, eligiblePaise, rules }) {
  if (!rules.enabled || bal < rules.minRedeemPoints || eligiblePaise <= 0) return { points: 0, valuePaise: 0 };
  const capPaise = Math.floor((eligiblePaise * rules.maxRedeemPercent) / 100);
  const points = Math.min(bal, Math.floor(capPaise / rules.pointValuePaise));
  return { points, valuePaise: points * rules.pointValuePaise };
}

/**
 * Inside the order transaction: locks the customer row so two checkouts cannot spend the same
 * points, then records the redemption. Returns { points, valuePaise } actually used.
 */
export async function spendForOrder(user, { eligiblePaise, transaction }) {
  const rules = (await getSettings()).rewards;
  if (!rules.enabled) return { points: 0, valuePaise: 0 };
  await User.findByPk(user.id, { transaction, lock: transaction.LOCK?.UPDATE });
  const bal = await balance(user.id, { transaction });
  return redeemable({ balance: bal, eligiblePaise, rules });
}

export async function recordRedemption(user, order, points, transaction) {
  if (points > 0) await PointsEntry.create({ user_id: user.id, order_id: order.id, kind: 'redeem', points: -points, note: `Used on order ${order.order_number}` }, { transaction });
}

const has = (orderId, kind, transaction) => PointsEntry.count({ where: { order_id: orderId, kind }, transaction }).then((n) => n > 0);

/** Called by the order state machine after every status change, inside its transaction. */
export async function onOrderTransition(order, to, transaction) {
  // Order did not go through: give back the points it used (once).
  if (['cancelled', 'payment_failed', 'rto', 'rto_received'].includes(to) && order.points_redeemed > 0 && !(await has(order.id, 'reverse_redeem', transaction))) {
    await PointsEntry.create({ user_id: order.user_id, order_id: order.id, kind: 'reverse_redeem', points: order.points_redeemed, note: `Returned from order ${order.order_number}` }, { transaction });
  }
  if (to !== 'delivered' || !order.user_id) return;
  const rules = (await getSettings()).rewards;
  if (!rules.enabled) return;
  const expires = rules.expiryDays ? new Date(Date.now() + rules.expiryDays * 86400e3) : null;

  // Earn on the value of the goods after discounts (not delivery or COD fees), once per order.
  if (!(await has(order.id, 'earn', transaction))) {
    const goodsPaise = Math.max(0, order.grand_total_paise - order.shipping_fee_paise - order.cod_fee_paise);
    const points = Math.floor((goodsPaise / 10000) * rules.pointsPer100Rupees);
    if (points > 0) await PointsEntry.create({ user_id: order.user_id, order_id: order.id, kind: 'earn', points, note: `Earned on order ${order.order_number}`, expires_at: expires }, { transaction });
  }

  // Referral: on the referred customer's first delivered order, both sides get their bonus.
  if (!rules.referralEnabled || (await has(order.id, 'referral', transaction))) return;
  const customer = await User.findByPk(order.user_id, { transaction });
  if (!customer?.referred_by_user_id) return;
  const earlier = await Order.count({ where: { user_id: customer.id, status: 'delivered', id: { [Op.ne]: order.id } }, transaction });
  if (earlier > 0) return;
  const referrer = await User.findByPk(customer.referred_by_user_id, { transaction });
  if (referrer && referrer.status !== 'blocked' && rules.referrerPoints > 0) {
    await PointsEntry.create({ user_id: referrer.id, order_id: order.id, kind: 'referral', points: rules.referrerPoints, note: `${customer.name?.split(' ')[0] || 'A friend'} made their first order`, expires_at: expires }, { transaction });
  }
  if (rules.refereePoints > 0) {
    await PointsEntry.create({ user_id: customer.id, order_id: order.id, kind: 'referral', points: rules.refereePoints, note: 'Welcome bonus for joining through a friend', expires_at: expires }, { transaction });
  }
}

/** Records who referred a brand-new account. Ignores bad codes and self-referral. */
export async function attachReferral(user, code) {
  const referrerId = parseReferralCode(code);
  if (!referrerId || referrerId === user.id || user.referred_by_user_id) return false;
  if (!(await User.count({ where: { id: referrerId, role: 'customer' } }))) return false;
  await user.update({ referred_by_user_id: referrerId });
  return true;
}

/**
 * Expire points oldest first: points earned before their expiry date that were not spent by then
 * are written off with one 'expire' row per customer. Spending counts against the oldest points.
 */
export async function expirePoints(now = new Date()) {
  const users = await PointsEntry.findAll({ attributes: ['user_id'], where: { expires_at: { [Op.lt]: now }, points: { [Op.gt]: 0 } }, group: ['user_id'], raw: true });
  let written = 0;
  for (const { user_id: userId } of users) {
    await sequelize.transaction(async (transaction) => {
      const rows = await PointsEntry.findAll({ where: { user_id: userId }, transaction });
      const expiredEarned = rows.filter((r) => r.points > 0 && r.expires_at && new Date(r.expires_at) < now).reduce((s, r) => s + r.points, 0);
      const spent = -rows.filter((r) => ['redeem', 'adjust'].includes(r.kind) && r.points < 0).reduce((s, r) => s + r.points, 0)
        - rows.filter((r) => r.kind === 'reverse_redeem').reduce((s, r) => s + r.points, 0);
      const alreadyExpired = -rows.filter((r) => r.kind === 'expire').reduce((s, r) => s + r.points, 0);
      const due = Math.min(expiredEarned - Math.max(0, spent) - alreadyExpired, rows.reduce((s, r) => s + r.points, 0));
      if (due > 0) {
        await PointsEntry.create({ user_id: userId, kind: 'expire', points: -due, note: 'Points expired' }, { transaction });
        written += 1;
      }
    });
  }
  return written;
}

/** Owner correction from Admin > Customers. */
export async function adjustPoints(userId, points, note) {
  return PointsEntry.create({ user_id: userId, kind: 'adjust', points, note: note?.slice(0, 200) || 'Adjusted by Parosa' });
}
