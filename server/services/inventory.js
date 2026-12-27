// Stock is tracked per pack size: on_hand (physically in the warehouse) and reserved
// (promised to orders not yet shipped). Available to sell = on_hand - reserved.
// Every change is written to inventory_movements.
import { Op } from 'sequelize';
import { BundleItem, InventoryMovement, Variant, sequelize } from '../models/index.js';
import { badRequest } from '../lib/errors.js';

// ---- Combos ------------------------------------------------------------------------
// A combo made by the generator has bundle_items. It holds no stock of its own: every
// reserve, ship, release and restock goes to the packs inside it, and its stock figure is
// kept equal to how many combos the packs on hand can make.

async function componentsOf(variantId, transaction) {
  return BundleItem.findAll({ where: { bundle_variant_id: variantId }, transaction });
}

/** Recompute the stock figure of every combo that contains any of these packs. */
export async function syncBundleStock(componentIds, transaction) {
  if (!componentIds.length) return;
  const links = await BundleItem.findAll({ where: { component_variant_id: { [Op.in]: componentIds } }, attributes: ['bundle_variant_id'], transaction });
  const bundleIds = [...new Set(links.map((l) => l.bundle_variant_id))];
  for (const bundleId of bundleIds) {
    const items = await BundleItem.findAll({ where: { bundle_variant_id: bundleId }, include: [{ model: Variant, as: 'component' }], transaction });
    const can = items.length
      ? Math.min(...items.map((it) => Math.floor(Math.max(0, it.component.stock_on_hand - it.component.stock_reserved) / it.quantity)))
      : 0;
    await Variant.update({ stock_on_hand: can, stock_reserved: 0 }, { where: { id: bundleId }, transaction, silent: true });
  }
}

export async function isBundle(variantId, transaction) {
  return (await BundleItem.count({ where: { bundle_variant_id: variantId }, transaction })) > 0;
}

async function move(variantId, delta, meta, transaction) {
  const parts = await componentsOf(variantId, transaction);
  if (parts.length) {
    const note = `combo ${variantId}${meta.note ? `: ${meta.note}` : ''}`;
    for (const p of parts) {
      await moveOne(p.component_variant_id, { dOnHand: (delta.dOnHand || 0) * p.quantity, dReserved: (delta.dReserved || 0) * p.quantity }, { ...meta, note }, transaction);
    }
    await syncBundleStock(parts.map((p) => p.component_variant_id), transaction);
    return;
  }
  await moveOne(variantId, delta, meta, transaction);
  await syncBundleStock([variantId], transaction);
}

async function moveOne(variantId, { dOnHand = 0, dReserved = 0 }, meta, transaction) {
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
  const parts = await componentsOf(variantId, transaction);
  if (parts.length) {
    for (const p of parts) await reserveOne(p.component_variant_id, qty * p.quantity, { ...meta, note: `combo ${variantId}` }, transaction);
    await syncBundleStock(parts.map((p) => p.component_variant_id), transaction);
    return;
  }
  await reserveOne(variantId, qty, meta, transaction);
  await syncBundleStock([variantId], transaction);
}

async function reserveOne(variantId, qty, meta, transaction) {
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
    { variant_id: variantId, delta_on_hand: 0, delta_reserved: qty, reason: meta.reason || 'order', ref_type: meta.refType, ref_id: meta.refId, note: meta.note ?? null },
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
