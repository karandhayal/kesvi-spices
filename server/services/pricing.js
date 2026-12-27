// The one place where money is calculated. Cart display, checkout quote, order
// creation and payment creation all call priceLines(), so they can never disagree.
import { Op } from 'sequelize';
import { Coupon, CouponRedemption, Order } from '../models/index.js';
import { includedTax } from '../lib/money.js';
import { badRequest } from '../lib/errors.js';

/**
 * @param lines [{ variant (with .product), quantity }]
 * @param opts  { coupon, paymentMethod: 'prepaid'|'cod'|null, settings }
 */
export function priceLines(lines, { coupon = null, paymentMethod = null, settings, pointsValuePaise = 0 }) {
  const items = lines.map(({ variant, quantity }) => ({
    variantId: variant.id,
    productId: variant.product_id,
    quantity,
    unitMrpPaise: variant.mrp_paise,
    unitPricePaise: variant.price_paise,
    gstRateBp: variant.product?.gst_rate_bp ?? 0,
    lineMrpPaise: variant.mrp_paise * quantity,
    lineSubtotalPaise: variant.price_paise * quantity,
    weightGrams: (variant.weight_grams ?? 0) * quantity,
  }));

  const itemsSubtotal = items.reduce((s, i) => s + i.lineSubtotalPaise, 0);
  const mrpTotal = items.reduce((s, i) => s + i.lineMrpPaise, 0);

  // Coupon discount on the items subtotal.
  let discount = 0;
  let freeShipping = false;
  if (coupon) {
    if (coupon.type === 'percent') {
      discount = Math.floor((itemsSubtotal * coupon.value) / 100);
      if (coupon.max_discount_paise) discount = Math.min(discount, coupon.max_discount_paise);
    } else if (coupon.type === 'flat') {
      discount = Math.min(coupon.value, itemsSubtotal);
    } else if (coupon.type === 'free_shipping') {
      freeShipping = true;
    }
  }

  // Points are worth money off the goods after the coupon (the caller has already capped them).
  const pointsDiscount = Math.max(0, Math.min(pointsValuePaise, itemsSubtotal - discount));
  const allDiscount = discount + pointsDiscount;

  // Spread the discount across lines in proportion to their value (needed for GST).
  let remaining = allDiscount;
  items.forEach((it, idx) => {
    const share = idx === items.length - 1 ? remaining : Math.floor((allDiscount * it.lineSubtotalPaise) / (itemsSubtotal || 1));
    it.lineDiscountPaise = Math.min(share, it.lineSubtotalPaise);
    remaining -= it.lineDiscountPaise;
    it.lineTotalPaise = it.lineSubtotalPaise - it.lineDiscountPaise;
    it.lineTaxPaise = includedTax(it.lineTotalPaise, it.gstRateBp);
  });

  const afterDiscount = itemsSubtotal - allDiscount;
  // Free delivery is judged before points, so spending points never costs the customer free delivery.
  const forThreshold = itemsSubtotal - discount;
  // With automatic pricing, delivery is already inside every price, so it is never charged again.
  const deliveryIncluded = Boolean(settings.pricing?.enabled && settings.pricing?.deliveryIncluded);
  const { flatFeePaise } = settings.shipping;
  const freeShippingThresholdPaise = deliveryIncluded ? 0 : settings.shipping.freeShippingThresholdPaise;
  const shippingFee =
    items.length === 0 || freeShipping || deliveryIncluded || (freeShippingThresholdPaise > 0 && forThreshold >= freeShippingThresholdPaise)
      ? 0
      : flatFeePaise;
  const codFee = paymentMethod === 'cod' ? settings.cod.feePaise : 0;

  // Delivery and COD charges follow the GST rate of the principal supply (highest item rate).
  const principalRate = items.reduce((m, i) => Math.max(m, i.gstRateBp), 0);
  const chargesTax = includedTax(shippingFee + codFee, principalRate);
  const taxTotal = items.reduce((s, i) => s + i.lineTaxPaise, 0) + chargesTax;
  const grandTotal = afterDiscount + shippingFee + codFee;

  return {
    items,
    mrpTotalPaise: mrpTotal,
    itemsSubtotalPaise: itemsSubtotal,
    productSavingsPaise: mrpTotal - itemsSubtotal,
    discountPaise: discount,
    pointsDiscountPaise: pointsDiscount,
    shippingFeePaise: shippingFee,
    codFeePaise: codFee,
    taxTotalPaise: taxTotal,
    grandTotalPaise: grandTotal,
    freeShippingRemainingPaise:
      freeShippingThresholdPaise > 0 && forThreshold < freeShippingThresholdPaise && !freeShipping
        ? freeShippingThresholdPaise - forThreshold
        : 0,
    totalWeightGrams: items.reduce((s, i) => s + i.weightGrams, 0),
    couponCode: coupon?.code ?? null,
  };
}

/** Throws a customer-readable error if the coupon cannot be used. */
export async function validateCoupon(code, { user, itemsSubtotalPaise, transaction }) {
  if (!code) return null;
  const normalized = String(code).trim().toUpperCase();
  if (!/^[A-Z0-9_-]{3,40}$/.test(normalized)) throw badRequest('This coupon code is not valid.');
  const coupon = await Coupon.findOne({ where: { code: normalized }, transaction });
  const now = new Date();
  const invalid = badRequest('This coupon code is not valid or has expired.', { code: 'COUPON_INVALID' });
  if (!coupon || !coupon.is_active) throw invalid;
  if (coupon.starts_at && new Date(coupon.starts_at) > now) throw invalid;
  if (coupon.expires_at && new Date(coupon.expires_at) < now) throw invalid;
  if (coupon.usage_limit_total != null && coupon.used_count >= coupon.usage_limit_total) throw invalid;
  if (itemsSubtotalPaise < coupon.min_order_paise) {
    throw badRequest(`Add items worth ₹${Math.ceil((coupon.min_order_paise - itemsSubtotalPaise) / 100)} more to use this coupon.`, {
      code: 'COUPON_MIN',
    });
  }
  if (!user) throw badRequest('Log in to apply a coupon.', { code: 'AUTH_REQUIRED' });
  if (coupon.usage_limit_per_user != null) {
    const used = await CouponRedemption.count({
      where: { coupon_id: coupon.id, user_id: user.id, status: 'applied' },
      transaction,
    });
    if (used >= coupon.usage_limit_per_user) throw badRequest('You have already used this coupon.', { code: 'COUPON_USED' });
  }
  if (coupon.first_order_only) {
    const prior = await Order.count({
      where: { user_id: user.id, status: { [Op.notIn]: ['pending_payment', 'payment_failed', 'cancelled'] } },
      transaction,
    });
    if (prior > 0) throw badRequest('This coupon is for your first order only.', { code: 'COUPON_FIRST' });
  }
  return coupon;
}
