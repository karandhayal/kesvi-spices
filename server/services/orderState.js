// Order state machine. Every status change goes through transition(), which checks
// the move is allowed for that actor and records it in order_status_history.
import { OrderStatusHistory } from '../models/index.js';
import { conflict } from '../lib/errors.js';
import { onOrderTransition } from './rewards.js';

export const STATUS_LABELS = {
  pending_payment: 'Payment pending',
  payment_failed: 'Payment not completed',
  placed: 'Order placed',
  confirmed: 'Confirmed',
  packed: 'Packed',
  shipped: 'Shipped',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  rto: 'Returning to seller',
  rto_received: 'Returned to seller',
};

// to -> which actors may move an order there, from which statuses.
const RULES = {
  placed: { from: ['pending_payment', 'payment_failed'], actors: ['gateway', 'system'] },
  payment_failed: { from: ['pending_payment'], actors: ['system', 'gateway'] },
  confirmed: { from: ['placed'], actors: ['admin', 'system', 'gateway'] },
  packed: { from: ['confirmed'], actors: ['admin', 'system'] },
  shipped: { from: ['packed', 'out_for_delivery'], actors: ['admin', 'courier'] },
  out_for_delivery: { from: ['shipped'], actors: ['courier', 'admin'] },
  delivered: { from: ['shipped', 'out_for_delivery'], actors: ['courier', 'admin'] },
  rto: { from: ['shipped', 'out_for_delivery'], actors: ['courier', 'admin'] },
  rto_received: { from: ['rto'], actors: ['courier', 'admin'] },
  cancelled: {
    from: ['pending_payment', 'payment_failed', 'placed', 'confirmed', 'packed'],
    actors: ['customer', 'admin', 'system'],
  },
};

export const CUSTOMER_CANCELLABLE = ['pending_payment', 'placed', 'confirmed'];
export const ACTIVE_STATUSES = ['placed', 'confirmed', 'packed', 'shipped', 'out_for_delivery'];

const TIMESTAMP = {
  placed: 'placed_at', confirmed: 'confirmed_at', packed: 'packed_at', shipped: 'shipped_at',
  delivered: 'delivered_at', cancelled: 'cancelled_at',
};

export function canTransition(from, to, actor) {
  const rule = RULES[to];
  if (!rule) return false;
  if (actor === 'customer' && to === 'cancelled') return CUSTOMER_CANCELLABLE.includes(from);
  return rule.from.includes(from) && rule.actors.includes(actor);
}

/** Mutates and saves the order inside the given transaction. */
export async function transition(order, to, { actor, actorUserId = null, note = null, transaction, force = false }) {
  const from = order.status;
  if (from === to) return order;
  if (!force && !canTransition(from, to, actor)) {
    throw conflict(`This order cannot move from "${STATUS_LABELS[from] || from}" to "${STATUS_LABELS[to] || to}".`, {
      code: 'BAD_TRANSITION',
    });
  }
  order.status = to;
  if (TIMESTAMP[to] && !order[TIMESTAMP[to]]) order[TIMESTAMP[to]] = new Date();
  await order.save({ transaction });
  await OrderStatusHistory.create(
    { order_id: order.id, from_status: from, to_status: to, actor_type: force ? `${actor}:override` : actor, actor_user_id: actorUserId, note },
    { transaction },
  );
  await onOrderTransition(order, to, transaction); // points: earn on delivery, give back on cancel
  return order;
}
