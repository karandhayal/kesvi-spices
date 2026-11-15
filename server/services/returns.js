// "Report a problem" after delivery (damaged, leaking, wrong item, quality, expiry).
// The team reviews with photos and refunds or replaces.
import { Op } from 'sequelize';
import { Order, OrderItem, Payment, ReturnRequest, sequelize } from '../models/index.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { getSettings } from './settings.js';
import { refundPayment, recordManualRefund } from './orders.js';

export const RETURN_REASONS = {
  damaged: 'Arrived damaged or leaking',
  wrong_item: 'Wrong item or pack size',
  missing_item: 'Item missing from the parcel',
  quality: 'Quality problem',
  expired: 'Expired or close to expiry',
  other: 'Something else',
};

export async function createReturnRequest(user, orderNumber, { items, reason, description, customerUpi }, photoPaths) {
  const settings = await getSettings();
  const order = await Order.findOne({
    where: { order_number: orderNumber, user_id: user.id },
    include: [{ model: OrderItem, as: 'items' }, { model: ReturnRequest, as: 'returns' }],
  });
  if (!order) throw notFound('Order not found.');
  if (order.status !== 'delivered') throw conflict('You can report a problem once the order is delivered.');
  const windowEnd = new Date(new Date(order.delivered_at).getTime() + settings.orders.returnWindowDays * 86400e3);
  if (windowEnd < new Date()) throw conflict(`Problems must be reported within ${settings.orders.returnWindowDays} days of delivery. Contact support for help.`);
  if (order.returns.some((r) => !['rejected', 'closed'].includes(r.status))) throw conflict('You already have an open request for this order.');
  if (!RETURN_REASONS[reason]) throw badRequest('Choose a reason.');
  if (['damaged', 'wrong_item', 'quality', 'expired'].includes(reason) && !photoPaths.length) {
    throw badRequest('Please add at least one photo so we can resolve this quickly.');
  }
  const byId = new Map(order.items.map((i) => [i.id, i]));
  const clean = [];
  for (const line of items) {
    const it = byId.get(Number(line.orderItemId));
    const qty = Number(line.quantity);
    if (!it || !Number.isInteger(qty) || qty < 1 || qty > it.quantity - it.returned_quantity) throw badRequest('Check the items and quantities selected.');
    clean.push({ orderItemId: it.id, quantity: qty, name: it.product_name, variantLabel: it.variant_label, unitPaise: Math.round(it.line_total_paise / it.quantity) });
  }
  if (!clean.length) throw badRequest('Select at least one item.');
  if (order.payment_method === 'cod' && customerUpi && !/^[\w.\-]{2,64}@[A-Za-z]{2,32}$/.test(customerUpi)) {
    throw badRequest('Enter a valid UPI ID, for example name@okbank.');
  }
  return ReturnRequest.create({
    order_id: order.id,
    user_id: user.id,
    reason,
    description: description?.slice(0, 1000) || null,
    items: clean,
    photos: photoPaths,
    customer_upi: order.payment_method === 'cod' ? customerUpi || null : null,
  });
}

/** Admin decision: approve with refund (gateway for prepaid, manual for COD) or reject. */
export async function decideReturn(id, { decision, refundPaise, note, manualReference }, actorUserId) {
  const rr = await ReturnRequest.findByPk(id, { include: [{ model: Order, as: 'order' }] });
  if (!rr) throw notFound();
  if (!['requested'].includes(rr.status)) throw conflict('This request has already been decided.');
  if (decision === 'reject') {
    await rr.update({ status: 'rejected', admin_note: note?.slice(0, 500) || null, decided_by: actorUserId, decided_at: new Date() });
    return rr;
  }
  const maxRefund = rr.items.reduce((s, i) => s + i.unitPaise * i.quantity, 0);
  const amount = Number(refundPaise);
  if (!Number.isInteger(amount) || amount <= 0 || amount > rr.order.grand_total_paise) throw badRequest('Enter a valid refund amount.');
  if (amount > maxRefund + rr.order.shipping_fee_paise) throw badRequest('Refund is more than the value of the selected items.');

  if (rr.order.payment_method === 'prepaid') {
    const payment = await Payment.findOne({ where: { order_id: rr.order_id, status: { [Op.in]: ['captured', 'partially_refunded'] } } });
    if (!payment) throw conflict('No captured payment found for this order.');
    await refundPayment(rr.order_id, payment.id, amount, `Return #${rr.id}: ${rr.reason}`, actorUserId, rr.id);
  } else {
    if (!manualReference) throw badRequest('Pay the customer by UPI/bank first, then enter the transaction reference.');
    await recordManualRefund(rr.order_id, { amountPaise: amount, method: 'upi', reference: manualReference.slice(0, 120), reason: `Return #${rr.id}`, actorUserId, returnRequestId: rr.id });
  }
  await sequelize.transaction(async (transaction) => {
    for (const line of rr.items) {
      await OrderItem.increment('returned_quantity', { by: line.quantity, where: { id: line.orderItemId }, transaction });
    }
    await rr.update({ status: 'closed', resolution: 'refund', refund_paise: amount, admin_note: note?.slice(0, 500) || null, decided_by: actorUserId, decided_at: new Date() }, { transaction });
  });
  return rr;
}
