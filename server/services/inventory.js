// Stock is tracked per pack size: on_hand (physically in the warehouse) and reserved
// (promised to orders not yet shipped). Available to sell = on_hand - reserved.
// Every change is written to inventory_movements.
import { Op } from 'sequelize';
import { InventoryMovement, Variant, sequelize } from '../models/index.js';
import { badRequest } from '../lib/errors.js';

async function move(variantId, { dOnHand = 0, dReserved = 0 }, meta, transaction) {
  const set = {};
  if (dOnHand) set.stock_on_hand = sequelize.literal(`stock_on_hand + ${Number(dOnHand)}`);
  if (dReserved) set.stock_reserved = sequelize.literal(`stock_reserved + ${Number(dReserved)}`);
  if (!Object.keys(set).length) return;
  await Variant.update(set, { where: { id: variantId }, transaction, silent: true });
  await InventoryMovement.create(
    {
      variant_id: variantId,
      delta_on_hand: dOnHand,
      delta_reserved: dReserved,
      reason: meta.reason,
      ref_type: meta.refType ?? null,
      ref_id: meta.refId ?? null,
      actor_user_id: meta.actorUserId ?? null,
      note: meta.note ?? null,
    },
    { transaction },
  );
}

/** Atomically reserve stock; fails if not enough is available (no overselling). */
export async function reserve(variantId, qty, meta, transaction) {
  const [count] = await Variant.update(
    { stock_reserved: sequelize.literal(`stock_reserved + ${Number(qty)}`) },
    {
      where: { id: variantId, [Op.and]: sequelize.literal(`stock_on_hand - stock_reserved >= ${Number(qty)}`) },
      transaction,
      silent: true,
    },
  );
  if (count !== 1) throw badRequest('Some items just went out of stock. Please review your cart.', { code: 'OUT_OF_STOCK' });
  await InventoryMovement.create(
    { variant_id: variantId, delta_on_hand: 0, delta_reserved: qty, reason: meta.reason || 'order', ref_type: meta.refType, ref_id: meta.refId },
    { transaction },
  );
}

export const release = (variantId, qty, meta, t) => move(variantId, { dReserved: -qty }, { reason: 'release', ...meta }, t);
export const consume = (variantId, qty, meta, t) => move(variantId, { dOnHand: -qty, dReserved: -qty }, { reason: 'ship', ...meta }, t);
export const restock = (variantId, qty, meta, t) => move(variantId, { dOnHand: qty }, { reason: 'restock', ...meta }, t);
export const adjust = (variantId, delta, meta, t) => move(variantId, { dOnHand: delta }, { reason: 'adjustment', ...meta }, t);

/** Release every line's reservation for an order that will not ship. */
export async function releaseOrder(order, items, meta, transaction) {
  for (const it of items) if (it.variant_id) await release(it.variant_id, it.quantity, { refType: 'order', refId: order.id, ...meta }, transaction);
}
