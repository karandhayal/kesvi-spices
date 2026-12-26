// Checkout, order creation, payment and cancellation.
import { Op } from 'sequelize';
import config from '../config.js';
import {
  Address, Cart, CartItem, Coupon, CouponRedemption, Order, OrderItem, OrderStatusHistory, Payment, ProductImage, Refund,
  ReturnRequest, Shipment, ShipmentEvent, User, Variant, Product, sequelize,
} from '../models/index.js';
import { orderNumber as newOrderNumber } from '../lib/crypto.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { razorpay, verifyCheckoutSignature } from '../lib/razorpay.js';
import logger from '../lib/logger.js';
import { findCart, clearCart } from './cart.js';
import { available } from './catalogue.js';
import { priceLines, validateCoupon } from './pricing.js';
import { getSettings } from './settings.js';
import { balance as pointsBalance, redeemable, spendForOrder, recordRedemption } from './rewards.js';
import { transition, CUSTOMER_CANCELLABLE, STATUS_LABELS, ACTIVE_STATUSES } from './orderState.js';
import { reserve, releaseOrder } from './inventory.js';
import { checkServiceability } from './shipping.js';
import { notifyOrder } from './notifications.js';
import { trackPurchase } from '../lib/metaCapi.js';

// ---- Checkout --------------------------------------------------------------

async function checkoutContext(user, { addressId, paymentMethod, transaction }) {
  const cart = await findCart({ user });
  const lines = (cart?.items || []).filter(
    (i) => i.variant?.is_active && i.variant.product?.is_active && i.variant.product.category?.is_active,
  );
  if (!lines.length) throw badRequest('Your cart is empty.', { code: 'CART_EMPTY' });
  const address = await Address.findOne({ where: { id: addressId, user_id: user.id, deleted_at: null }, transaction });
  if (!address) throw badRequest('Choose a delivery address.', { code: 'ADDRESS_REQUIRED' });
  if (!['prepaid', 'cod'].includes(paymentMethod)) throw badRequest('Choose a payment method.');
  return { cart, lines, address };
}

/** COD rules live in Admin → Settings → Cash on delivery. */
export async function codEligibility({ user, grandTotalPaise, serviceability, settings }) {
  const cod = settings.cod;
  if (!cod.enabled) return { eligible: false, reason: 'Cash on delivery is currently unavailable.' };
  if (!user.phone_verified_at) return { eligible: false, reason: 'Verify your mobile number on WhatsApp to use cash on delivery.' };
  if (user.cod_blocked) return { eligible: false, reason: 'Cash on delivery is not available on this account. Please pay online.' };
  if (serviceability && !serviceability.codAvailable) return { eligible: false, reason: 'Cash on delivery is not available for this pincode.' };
  if (grandTotalPaise < cod.minOrderPaise) return { eligible: false, reason: `Cash on delivery is available on orders above ₹${cod.minOrderPaise / 100}.` };
  if (cod.maxOrderPaise && grandTotalPaise > cod.maxOrderPaise) return { eligible: false, reason: `Cash on delivery is available up to ₹${cod.maxOrderPaise / 100}. Please pay online.` };
  const open = await Order.count({
    where: { user_id: user.id, payment_method: 'cod', status: { [Op.in]: ['placed', 'confirmed', 'packed', 'shipped', 'out_for_delivery'] } },
  });
  if (open >= cod.maxOpenOrdersPerCustomer) return { eligible: false, reason: 'You have reached the limit of open cash-on-delivery orders. Please pay online.' };
  return { eligible: true, reason: null };
}

function addDays(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Authoritative price breakdown for the checkout summary step. */
export async function quote(user, { addressId, paymentMethod = 'prepaid', couponCode, usePoints = false }) {
  const settings = await getSettings();
  const { cart, lines, address } = await checkoutContext(user, { addressId, paymentMethod });
  const notices = [];
  const purchasable = [];
  for (const l of lines) {
    const stock = available(l.variant);
    if (stock <= 0) notices.push(`${l.variant.product.name} (${l.variant.label}) is out of stock and was left out.`);
    else {
      if (l.quantity > stock) notices.push(`Only ${stock} of ${l.variant.product.name} (${l.variant.label}) available.`);
      purchasable.push({ variant: l.variant, quantity: Math.min(l.quantity, stock) });
    }
  }
  if (!purchasable.length) throw badRequest('Everything in your cart is out of stock.', { code: 'OUT_OF_STOCK' });

  const code = couponCode !== undefined ? couponCode : cart.coupon_code;
  const preSubtotal = purchasable.reduce((s, l) => s + l.variant.price_paise * l.quantity, 0);
  let coupon = null;
  let couponError = null;
  if (code) {
    try {
      coupon = await validateCoupon(code, { user, itemsSubtotalPaise: preSubtotal });
    } catch (err) {
      couponError = err.message;
    }
  }
  const weight = purchasable.reduce((s, l) => s + (l.variant.weight_grams || 0) * l.quantity, 0) + settings.shipping.packagingWeightGrams;
  const serviceability = await checkServiceability(address.pincode, { weightGrams: weight });
  // Points: what this cart could use, and whether the customer chose to use them.
  const base = priceLines(purchasable, { coupon, paymentMethod: 'prepaid', settings });
  const rules = settings.rewards;
  const bal = rules.enabled ? await pointsBalance(user.id) : 0;
  const usable = redeemable({ balance: bal, eligiblePaise: base.itemsSubtotalPaise - base.discountPaise, rules });
  const pointsValuePaise = usePoints ? usable.valuePaise : 0;
  const prepaid = priceLines(purchasable, { coupon, paymentMethod: 'prepaid', settings, pointsValuePaise });
  const cod = await codEligibility({ user, grandTotalPaise: prepaid.grandTotalPaise, serviceability, settings });
  const method = paymentMethod === 'cod' && cod.eligible ? 'cod' : 'prepaid';
  const totals = method === 'cod' ? priceLines(purchasable, { coupon, paymentMethod: 'cod', settings, pointsValuePaise }) : prepaid;
  const { items: _items, ...rest } = totals;
  return {
    totals: rest,
    rewards: rules.enabled
      ? { enabled: true, balance: bal, usablePoints: usable.points, usableValuePaise: usable.valuePaise, minRedeemPoints: rules.minRedeemPoints, applied: Boolean(usePoints && usable.points) }
      : { enabled: false },
    paymentMethod: method,
    onlinePaymentsEnabled: config.razorpay.enabled,
    cod: { ...cod, feePaise: settings.cod.feePaise },
    couponCode: coupon?.code ?? null,
    couponError,
    serviceable: serviceability.serviceable,
    expectedDelivery: serviceability.serviceable
      ? { from: addDays(serviceability.minDays), to: addDays(serviceability.maxDays) }
      : null,
    notices,
  };
}

/**
 * Creates the order in one transaction: re-prices from the database, reserves stock,
 * records the coupon redemption. Safe to retry with the same idempotency key.
 */
export async function placeOrder(user, { addressId, paymentMethod, couponCode, idempotencyKey, customerNote, gstin, usePoints = false, adAttribution = null }) {
  if (!idempotencyKey || !/^[A-Za-z0-9-]{16,80}$/.test(idempotencyKey)) throw badRequest('Missing idempotency key.');
  const previous = await Order.findOne({ where: { user_id: user.id, idempotency_key: idempotencyKey } });
  if (previous) return { order: previous, replay: true };

  const settings = await getSettings({ fresh: true });
  const { cart, lines, address } = await checkoutContext(user, { addressId, paymentMethod });
  const serviceability = await checkServiceability(address.pincode, {
    weightGrams: lines.reduce((s, l) => s + (l.variant.weight_grams || 0) * l.quantity, 0) + settings.shipping.packagingWeightGrams,
  });
  if (!serviceability.serviceable) throw badRequest('Sorry, we do not deliver to this pincode yet.', { code: 'NOT_SERVICEABLE' });
  if (paymentMethod === 'prepaid' && !config.razorpay.enabled) throw badRequest('Online payment is unavailable right now. Please choose cash on delivery.');

  const order = await sequelize.transaction(async (transaction) => {
    // Re-read variants inside the transaction for current price and stock.
    const variants = await Variant.findAll({
      where: { id: lines.map((l) => l.variant_id) },
      include: [{ model: Product, as: 'product', include: [{ model: ProductImage, as: 'images' }] }],
      transaction,
      lock: transaction.LOCK?.UPDATE,
    });
    const byId = new Map(variants.map((v) => [v.id, v]));
    const priced = lines.map((l) => {
      const v = byId.get(l.variant_id);
      if (!v || !v.is_active || available(v) < l.quantity) {
        throw badRequest(`${l.variant.product.name} (${l.variant.label}) is no longer available in that quantity. Please review your cart.`, {
          code: 'OUT_OF_STOCK',
        });
      }
      return { variant: v, quantity: l.quantity };
    });

    const preSubtotal = priced.reduce((s, l) => s + l.variant.price_paise * l.quantity, 0);
    const code = couponCode !== undefined ? couponCode : cart.coupon_code;
    const coupon = code ? await validateCoupon(code, { user, itemsSubtotalPaise: preSubtotal, transaction }) : null;
    let points = { points: 0, valuePaise: 0 };
    if (usePoints) {
      const base = priceLines(priced, { coupon, paymentMethod, settings });
      points = await spendForOrder(user, { eligiblePaise: base.itemsSubtotalPaise - base.discountPaise, transaction });
    }
    const totals = priceLines(priced, { coupon, paymentMethod, settings, pointsValuePaise: points.valuePaise });

    if (paymentMethod === 'cod') {
      const cod = await codEligibility({ user, grandTotalPaise: totals.grandTotalPaise - totals.codFeePaise, serviceability, settings });
      if (!cod.eligible) throw badRequest(cod.reason, { code: 'COD_NOT_ALLOWED' });
    }

    const now = new Date();
    const created = await Order.create(
      {
        order_number: newOrderNumber(now),
        user_id: user.id,
        status: paymentMethod === 'cod' ? 'placed' : 'pending_payment',
        payment_method: paymentMethod,
        payment_status: paymentMethod === 'cod' ? 'cod_due' : 'pending',
        items_subtotal_paise: totals.itemsSubtotalPaise,
        mrp_total_paise: totals.mrpTotalPaise,
        discount_paise: totals.discountPaise,
        points_redeemed: points.points,
        points_discount_paise: totals.pointsDiscountPaise,
        shipping_fee_paise: totals.shippingFeePaise,
        cod_fee_paise: totals.codFeePaise,
        tax_total_paise: totals.taxTotalPaise,
        grand_total_paise: totals.grandTotalPaise,
        coupon_id: coupon?.id ?? null,
        coupon_code: coupon?.code ?? null,
        address_id: address.id,
        ship_name: address.full_name,
        ship_phone: address.phone,
        ship_line1: address.line1,
        ship_line2: address.line2,
        ship_landmark: address.landmark,
        ship_city: address.city,
        ship_state: address.state,
        ship_pincode: address.pincode,
        contact_email: user.email,
        billing_gstin: gstin || null,
        idempotency_key: idempotencyKey,
        customer_note: customerNote || null,
        ad_attribution: adAttribution ? JSON.stringify(adAttribution) : null,
        expected_delivery_date: addDays(serviceability.maxDays),
        payment_expires_at: paymentMethod === 'prepaid' ? new Date(now.getTime() + settings.orders.paymentTimeoutMinutes * 60e3) : null,
        placed_at: paymentMethod === 'cod' ? now : null,
      },
      { transaction },
    );

    for (const it of totals.items) {
      const v = byId.get(it.variantId);
      const img = (v.product.images || []).sort((a, b) => a.sort_order - b.sort_order)[0];
      await OrderItem.create(
        {
          order_id: created.id,
          product_id: v.product_id,
          variant_id: v.id,
          product_name: v.product.name,
          variant_label: v.label,
          sku: v.sku,
          image_path: img?.path ?? null,
          color: v.product.color || null,
          hsn_code: v.product.hsn_code,
          gst_rate_bp: it.gstRateBp,
          quantity: it.quantity,
          unit_mrp_paise: it.unitMrpPaise,
          unit_price_paise: it.unitPricePaise,
          line_discount_paise: it.lineDiscountPaise,
          line_total_paise: it.lineTotalPaise,
          line_tax_paise: it.lineTaxPaise,
          weight_grams: v.weight_grams,
        },
        { transaction },
      );
      await reserve(v.id, it.quantity, { refType: 'order', refId: created.id }, transaction);
    }

    await recordRedemption(user, created, points.points, transaction);
    if (coupon) {
      await CouponRedemption.create(
        { coupon_id: coupon.id, user_id: user.id, order_id: created.id, discount_paise: totals.discountPaise },
        { transaction },
      );
      await Coupon.increment('used_count', { where: { id: coupon.id }, transaction });
    }

    await OrderStatusHistory.create(
      { order_id: created.id, from_status: null, to_status: created.status, actor_type: 'customer', actor_user_id: user.id },
      { transaction },
    );
    if (paymentMethod === 'cod') {
      await Payment.create(
        { order_id: created.id, provider: 'cod', amount_paise: totals.grandTotalPaise, status: 'pending', method: 'cod' },
        { transaction },
      );
      if (!settings.cod.requireAdminConfirmation) {
        await transition(created, 'confirmed', { actor: 'system', note: 'COD auto-confirmed', transaction });
      }
    }
    await clearCart(cart.id, transaction);
    return created;
  });

  if (order.payment_method === 'cod') {
    notifyOrder(order.id, 'placed');
    trackPurchase(order.id);
  }
  return { order, replay: false };
}

/** Creates (or reuses) a Razorpay order for a pending online-payment order. */
export async function startPayment(user, orderNumber) {
  const order = await Order.findOne({ where: { order_number: orderNumber, user_id: user.id } });
  if (!order) throw notFound('Order not found.');
  if (order.payment_method !== 'prepaid' || order.status !== 'pending_payment') {
    throw conflict('This order does not need a payment.', { code: 'NO_PAYMENT_NEEDED' });
  }
  if (order.payment_expires_at && new Date(order.payment_expires_at) < new Date()) {
    throw conflict('The time to pay for this order has run out. Please place the order again.', { code: 'PAYMENT_EXPIRED' });
  }
  // Reuse a recent unpaid Razorpay order with the same amount, otherwise create a new one.
  let payment = await Payment.findOne({
    where: { order_id: order.id, provider: 'razorpay', status: 'created', amount_paise: order.grand_total_paise },
    order: [['created_at', 'DESC']],
  });
  if (!payment || Date.now() - new Date(payment.created_at).getTime() > 20 * 60e3) {
    const rp = await razorpay.createOrder({
      amountPaise: order.grand_total_paise,
      receipt: order.order_number,
      notes: { order_number: order.order_number },
    });
    if (rp.amount !== order.grand_total_paise) throw new Error('Razorpay returned a different amount');
    payment = await Payment.create({
      order_id: order.id,
      provider: 'razorpay',
      provider_order_id: rp.id,
      amount_paise: order.grand_total_paise,
      status: 'created',
    });
  }
  return {
    orderNumber: order.order_number,
    razorpayOrderId: payment.provider_order_id,
    amountPaise: payment.amount_paise,
    currency: 'INR',
    keyId: config.razorpay.keyId,
    prefill: { name: order.ship_name, email: user.email || '', contact: order.ship_phone },
    expiresAt: order.payment_expires_at,
  };
}

/**
 * Called after Razorpay Checkout succeeds in the browser. Trusts nothing from the
 * client except ids: checks the signature, then asks Razorpay for the payment and
 * confirms its order id, amount, currency and status.
 */
export async function verifyPayment(user, { razorpayOrderId, razorpayPaymentId, razorpaySignature }) {
  const payment = await Payment.findOne({
    where: { provider: 'razorpay', provider_order_id: razorpayOrderId },
    include: [{ model: Order, as: 'order' }],
  });
  if (!payment || payment.order.user_id !== user.id) throw notFound('Payment not found.');
  if (!verifyCheckoutSignature(razorpayOrderId, razorpayPaymentId, razorpaySignature)) {
    throw badRequest('Payment could not be verified.', { code: 'BAD_SIGNATURE' });
  }
  let remote = await razorpay.fetchPayment(razorpayPaymentId);
  if (remote.status === 'authorized') remote = await razorpay.capturePayment(razorpayPaymentId, payment.amount_paise);
  await settleRazorpayPayment(payment, remote, 'gateway');
  const order = await Order.findByPk(payment.order_id);
  return { orderNumber: order.order_number, status: order.status, paymentStatus: order.payment_status };
}

/**
 * Shared by browser verification, the webhook and the reconciliation job. Idempotent.
 * `remote` is the payment entity as returned by Razorpay.
 */
export async function settleRazorpayPayment(payment, remote, actor = 'gateway') {
  if (remote.order_id !== payment.provider_order_id) throw badRequest('Payment does not belong to this order.');
  if (remote.currency !== 'INR' || Number(remote.amount) !== payment.amount_paise) {
    logger.error({ orderId: payment.order_id, expected: payment.amount_paise, got: remote.amount }, 'payment amount mismatch');
    await payment.update({ status: 'failed', error_code: 'AMOUNT_MISMATCH', error_description: 'Paid amount does not match order total' });
    throw badRequest('Payment amount does not match the order. Our team has been alerted.');
  }
  if (remote.status === 'failed') {
    await payment.update({
      provider_payment_id: payment.provider_payment_id || remote.id,
      status: 'failed',
      method: remote.method,
      error_code: remote.error_code?.slice(0, 80),
      error_description: remote.error_description?.slice(0, 300),
    });
    return { paid: false };
  }
  if (remote.status !== 'captured') return { paid: false, pending: true };

  let notify = null;
  await sequelize.transaction(async (transaction) => {
    const order = await Order.findByPk(payment.order_id, { transaction, lock: transaction.LOCK?.UPDATE });
    await payment.reload({ transaction });
    if (payment.status === 'captured') return; // already settled
    await payment.update(
      { provider_payment_id: remote.id, status: 'captured', method: remote.method, captured_at: new Date() },
      { transaction },
    );
    if (order.status === 'pending_payment') {
      order.payment_status = 'paid';
      order.placed_at = new Date();
      await transition(order, 'placed', { actor, note: `Paid via ${remote.method}`, transaction });
      const settings = await getSettings();
      if (settings.orders.autoConfirmPrepaid) await transition(order, 'confirmed', { actor: 'system', transaction });
      notify = 'placed';
    } else if (order.status === 'payment_failed') {
      // Late payment after the order expired: revive if stock allows, otherwise refund.
      const items = await OrderItem.findAll({ where: { order_id: order.id }, transaction });
      try {
        for (const it of items) if (it.variant_id) await reserve(it.variant_id, it.quantity, { refType: 'order', refId: order.id }, transaction);
        order.payment_status = 'paid';
        order.placed_at = new Date();
        await transition(order, 'placed', { actor: 'system', note: 'Payment received after expiry; order revived', transaction });
        notify = 'placed';
      } catch {
        order.payment_status = 'paid';
        await order.save({ transaction });
        notify = 'late_refund';
      }
    } else {
      // Paid twice or paid for a cancelled order: keep the money traceable and refund it.
      order.payment_status = order.payment_status === 'paid' ? order.payment_status : 'paid';
      await order.save({ transaction });
      notify = order.status === 'cancelled' ? 'late_refund' : 'duplicate_payment';
    }
  });
  if (notify === 'placed') {
    notifyOrder(payment.order_id, 'placed');
    trackPurchase(payment.order_id);
  }
  if (notify === 'late_refund' || notify === 'duplicate_payment') {
    await refundPayment(payment.order_id, payment.id, payment.amount_paise, notify === 'late_refund' ? 'Order could not be fulfilled' : 'Duplicate payment', null).catch((err) =>
      logger.error({ err: err.message, orderId: payment.order_id }, 'automatic refund failed'),
    );
  }
  return { paid: true };
}

// ---- Expiry / reconciliation (scheduled job) ---------------------------------

export async function expireUnpaidOrders() {
  const due = await Order.findAll({
    where: { status: 'pending_payment', payment_expires_at: { [Op.lt]: new Date() } },
    limit: 100,
  });
  for (const order of due) {
    try {
      // Ask Razorpay first: a captured payment we missed must win over expiry.
      if (config.razorpay.enabled) {
        const payments = await Payment.findAll({ where: { order_id: order.id, provider: 'razorpay' } });
        let settled = false;
        for (const p of payments) {
          if (!p.provider_order_id) continue;
          const remote = await razorpay.fetchOrderPayments(p.provider_order_id).catch(() => null);
          const captured = remote?.items?.find((x) => x.status === 'captured');
          if (captured) {
            await settleRazorpayPayment(p, captured, 'system');
            settled = true;
            break;
          }
        }
        if (settled) continue;
      }
      await sequelize.transaction(async (transaction) => {
        const fresh = await Order.findByPk(order.id, { transaction, lock: transaction.LOCK?.UPDATE });
        if (fresh.status !== 'pending_payment') return;
        const items = await OrderItem.findAll({ where: { order_id: fresh.id }, transaction });
        await releaseOrder(fresh, items, { reason: 'payment_expired' }, transaction);
        await reverseCoupon(fresh, transaction);
        fresh.payment_status = 'failed';
        await transition(fresh, 'payment_failed', { actor: 'system', note: 'Payment not completed in time', transaction });
        await restoreToCart(fresh, items, transaction);
      });
    } catch (err) {
      logger.error({ err: err.message, orderId: order.id }, 'expire unpaid order failed');
    }
  }
  return due.length;
}

async function restoreToCart(order, items, transaction) {
  const cart = (await Cart.findOne({ where: { user_id: order.user_id }, transaction })) || (await Cart.create({ user_id: order.user_id }, { transaction }));
  for (const it of items) {
    if (!it.variant_id) continue;
    const existing = await CartItem.findOne({ where: { cart_id: cart.id, variant_id: it.variant_id }, transaction });
    if (!existing) await CartItem.create({ cart_id: cart.id, variant_id: it.variant_id, quantity: it.quantity }, { transaction });
  }
}

async function reverseCoupon(order, transaction) {
  if (!order.coupon_id) return;
  const [n] = await CouponRedemption.update(
    { status: 'reversed' },
    { where: { order_id: order.id, status: 'applied' }, transaction },
  );
  if (n) await Coupon.decrement('used_count', { where: { id: order.coupon_id }, transaction });
}

// ---- Cancellation and refunds -------------------------------------------------

export async function cancelOrder(order, { actor, actorUserId = null, reason }) {
  let refundDue = null;
  await sequelize.transaction(async (transaction) => {
    const fresh = await Order.findByPk(order.id, { transaction, lock: transaction.LOCK?.UPDATE });
    if (actor === 'customer' && !CUSTOMER_CANCELLABLE.includes(fresh.status)) {
      throw conflict('This order has already been packed and can no longer be cancelled here. Contact support for help.');
    }
    const shipment = await Shipment.findOne({ where: { order_id: fresh.id, status: { [Op.notIn]: ['cancelled'] } }, transaction });
    if (shipment && shipment.awb && actor !== 'admin') throw conflict('This order has been handed to the courier and cannot be cancelled.');
    const items = await OrderItem.findAll({ where: { order_id: fresh.id }, transaction });
    if (!['payment_failed'].includes(fresh.status)) await releaseOrder(fresh, items, { reason: 'cancel', actorUserId }, transaction);
    await reverseCoupon(fresh, transaction);
    fresh.cancel_reason = reason?.slice(0, 300) || null;
    await transition(fresh, 'cancelled', { actor, actorUserId, note: reason, transaction });
    if (fresh.payment_method === 'cod') {
      fresh.payment_status = 'cancelled';
      await fresh.save({ transaction });
      await Payment.update({ status: 'cancelled' }, { where: { order_id: fresh.id, provider: 'cod' }, transaction });
    } else if (fresh.payment_status === 'paid') {
      const captured = await Payment.findOne({ where: { order_id: fresh.id, status: 'captured' }, transaction });
      if (captured) refundDue = { paymentId: captured.id, amount: captured.amount_paise };
    } else if (fresh.payment_status === 'pending') {
      fresh.payment_status = 'cancelled';
      await fresh.save({ transaction });
    }
  });
  if (refundDue) await refundPayment(order.id, refundDue.paymentId, refundDue.amount, `Order cancelled: ${reason || ''}`.trim(), actorUserId);
  notifyOrder(order.id, 'cancelled');
}

/** Refund through Razorpay to the original payment method. */
export async function refundPayment(orderId, paymentId, amountPaise, reason, actorUserId, returnRequestId = null) {
  const payment = await Payment.findByPk(paymentId);
  if (!payment || payment.status !== 'captured' && payment.status !== 'partially_refunded') throw badRequest('There is no captured payment to refund.');
  const already = await Refund.sum('amount_paise', { where: { payment_id: payment.id, status: { [Op.ne]: 'failed' } } });
  if ((already || 0) + amountPaise > payment.amount_paise) throw badRequest('Refund would exceed the amount paid.');
  const refund = await Refund.create({
    order_id: orderId,
    payment_id: payment.id,
    return_request_id: returnRequestId,
    amount_paise: amountPaise,
    reason: reason?.slice(0, 300),
    method: 'gateway',
    status: 'initiated',
    initiated_by: actorUserId,
  });
  try {
    const rp = await razorpay.refund(payment.provider_payment_id, amountPaise, { order_id: String(orderId), refund_id: String(refund.id) });
    await refund.update({ provider_refund_id: rp.id, status: rp.status === 'processed' ? 'processed' : 'initiated', processed_at: rp.status === 'processed' ? new Date() : null });
  } catch (err) {
    await refund.update({ status: 'failed', reference: String(err.message).slice(0, 120) });
    throw Object.assign(new Error('The refund could not be started with Razorpay. It has been logged for the team.'), { status: 502, expose: true });
  }
  await updateRefundStatus(orderId);
  notifyOrder(orderId, 'refund_initiated');
  return refund;
}

/** Record a manual refund (COD orders: UPI / bank transfer done by the team). */
export async function recordManualRefund(orderId, { amountPaise, method, reference, reason, actorUserId, returnRequestId = null }) {
  const order = await Order.findByPk(orderId);
  if (!order) throw notFound();
  const refund = await Refund.create({
    order_id: orderId,
    return_request_id: returnRequestId,
    amount_paise: amountPaise,
    reason,
    method,
    reference,
    status: 'processed',
    processed_at: new Date(),
    initiated_by: actorUserId,
  });
  await updateRefundStatus(orderId);
  notifyOrder(orderId, 'refund_processed');
  return refund;
}

export async function updateRefundStatus(orderId) {
  const order = await Order.findByPk(orderId);
  const refunded = (await Refund.sum('amount_paise', { where: { order_id: orderId, status: { [Op.ne]: 'failed' } } })) || 0;
  if (!refunded) return;
  const status = refunded >= order.grand_total_paise ? 'refunded' : 'partially_refunded';
  if (order.payment_status !== status) await order.update({ payment_status: status });
}

// ---- Reading orders -----------------------------------------------------------

export const PAYMENT_STATUS_LABELS = {
  pending: 'Awaiting payment',
  paid: 'Paid',
  failed: 'Payment failed',
  cod_due: 'Pay on delivery',
  cod_collected: 'Paid on delivery',
  refunded: 'Refunded',
  partially_refunded: 'Partly refunded',
  cancelled: 'Not charged',
};

export function serializeOrderSummary(o) {
  return {
    orderNumber: o.order_number,
    status: o.status,
    statusLabel: STATUS_LABELS[o.status] || o.status,
    paymentMethod: o.payment_method,
    paymentStatus: o.payment_status,
    paymentStatusLabel: PAYMENT_STATUS_LABELS[o.payment_status] || o.payment_status,
    grandTotalPaise: o.grand_total_paise,
    createdAt: o.created_at,
    expectedDeliveryDate: o.expected_delivery_date,
    deliveredAt: o.delivered_at,
    items: (o.items || []).map((i) => ({ name: i.product_name, variantLabel: i.variant_label, quantity: i.quantity, imagePath: i.image_path, color: i.color || 'haze' })),
  };
}

export async function listUserOrders(user, { page = 1, pageSize = 10 } = {}) {
  const { rows, count } = await Order.findAndCountAll({
    where: { user_id: user.id },
    include: [{ model: OrderItem, as: 'items' }],
    order: [['created_at', 'DESC']],
    limit: pageSize,
    offset: (page - 1) * pageSize,
    distinct: true,
  });
  return { orders: rows.map(serializeOrderSummary), total: count, page, pageSize };
}

export async function loadOrderForUser(user, orderNumber) {
  const order = await Order.findOne({
    where: { order_number: orderNumber, user_id: user.id },
    include: [
      { model: OrderItem, as: 'items' },
      { model: OrderStatusHistory, as: 'history' },
      { model: Payment, as: 'payments' },
      { model: Refund, as: 'refunds' },
      { model: Shipment, as: 'shipments', include: [{ model: ShipmentEvent, as: 'events' }] },
      { model: ReturnRequest, as: 'returns' },
    ],
  });
  if (!order) throw notFound('Order not found.');
  return order;
}

/** The customer's view of one order, including the tracking timeline. */
export async function serializeOrderDetail(order) {
  const settings = await getSettings();
  const shipment = (order.shipments || []).filter((s) => s.status !== 'cancelled').sort((a, b) => b.id - a.id)[0];
  const history = (order.history || []).sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  const when = (status) => history.find((h) => h.to_status === status)?.created_at || null;
  const cancelled = order.status === 'cancelled';
  const returnWindowEnds = order.delivered_at
    ? new Date(new Date(order.delivered_at).getTime() + settings.orders.returnWindowDays * 86400e3)
    : null;

  // Customer-facing milestones (Amazon-style progress bar).
  const milestones = [
    { key: 'placed', label: 'Ordered', at: order.placed_at || when('placed') },
    { key: 'confirmed', label: 'Confirmed', at: order.confirmed_at || when('confirmed') },
    { key: 'packed', label: 'Packed', at: order.packed_at || when('packed') },
    { key: 'shipped', label: 'Shipped', at: order.shipped_at || when('shipped') },
    { key: 'out_for_delivery', label: 'Out for delivery', at: when('out_for_delivery') },
    { key: 'delivered', label: 'Delivered', at: order.delivered_at || when('delivered') },
  ];

  const events = (shipment?.events || [])
    .sort((a, b) => new Date(b.occurred_at) - new Date(a.occurred_at))
    .map((e) => ({ status: e.status, description: e.description || e.raw_status, location: e.location, at: e.occurred_at }));

  return {
    ...serializeOrderSummary(order),
    items: (order.items || []).map((i) => ({
      id: i.id,
      name: i.product_name,
      variantLabel: i.variant_label,
      sku: i.sku,
      quantity: i.quantity,
      imagePath: i.image_path,
      color: i.color || 'haze',
      unitPricePaise: i.unit_price_paise,
      unitMrpPaise: i.unit_mrp_paise,
      lineTotalPaise: i.line_total_paise,
      productId: i.product_id,
      variantId: i.variant_id,
    })),
    totals: {
      mrpTotalPaise: order.mrp_total_paise,
      itemsSubtotalPaise: order.items_subtotal_paise,
      discountPaise: order.discount_paise,
      pointsDiscountPaise: order.points_discount_paise || 0,
      pointsRedeemed: order.points_redeemed || 0,
      shippingFeePaise: order.shipping_fee_paise,
      codFeePaise: order.cod_fee_paise,
      taxTotalPaise: order.tax_total_paise,
      grandTotalPaise: order.grand_total_paise,
    },
    couponCode: order.coupon_code,
    address: {
      name: order.ship_name, phone: order.ship_phone, line1: order.ship_line1, line2: order.ship_line2,
      landmark: order.ship_landmark, city: order.ship_city, state: order.ship_state, pincode: order.ship_pincode,
    },
    cancelled,
    cancelReason: order.cancel_reason,
    milestones: cancelled ? [] : milestones,
    shipment: shipment
      ? {
          courier: shipment.courier_name,
          awb: shipment.awb,
          status: shipment.status,
          trackingUrl: shipment.tracking_url,
          expectedDeliveryAt: shipment.expected_delivery_at,
          events,
        }
      : null,
    refunds: (order.refunds || []).map((r) => ({ amountPaise: r.amount_paise, status: r.status, method: r.method, reference: r.provider_refund_id || r.reference, createdAt: r.created_at })),
    returns: (order.returns || []).map((r) => ({ id: r.id, status: r.status, reason: r.reason, resolution: r.resolution, createdAt: r.created_at, adminNote: r.admin_note })),
    actions: {
      canPay: order.status === 'pending_payment' && order.payment_method === 'prepaid' && (!order.payment_expires_at || new Date(order.payment_expires_at) > new Date()),
      canCancel: CUSTOMER_CANCELLABLE.includes(order.status),
      canReturn:
        order.status === 'delivered' && returnWindowEnds && returnWindowEnds > new Date() &&
        !(order.returns || []).some((r) => !['rejected', 'closed'].includes(r.status)),
      canDownloadInvoice: Boolean(order.invoice_number),
      canReorder: !['pending_payment'].includes(order.status),
    },
    returnWindowEnds,
    paymentExpiresAt: order.status === 'pending_payment' ? order.payment_expires_at : null,
    isActive: ACTIVE_STATUSES.includes(order.status),
  };
}

export { User };
