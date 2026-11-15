import sequelize from '../db/sequelize.js';
import { tables } from '../db/schema-v1.js';

const byName = Object.fromEntries(tables.map((t) => [t.name, t]));

function define(modelName, tableName, options = {}) {
  const t = byName[tableName];
  const { created_at: _c, updated_at: _u, ...attributes } = t.attributes;
  const hasUpdated = 'updated_at' in t.attributes;
  const hasCreated = 'created_at' in t.attributes;
  return sequelize.define(modelName, attributes, {
    tableName,
    timestamps: hasCreated,
    updatedAt: hasUpdated ? 'updated_at' : false,
    createdAt: hasCreated ? 'created_at' : false,
    ...options,
  });
}

export const User = define('User', 'users');
export const OtpChallenge = define('OtpChallenge', 'otp_challenges');
export const Session = define('Session', 'sessions');
export const Address = define('Address', 'addresses');
export const Category = define('Category', 'categories');
export const Product = define('Product', 'products');
export const ProductImage = define('ProductImage', 'product_images');
export const Variant = define('Variant', 'product_variants');
export const InventoryMovement = define('InventoryMovement', 'inventory_movements');
export const Cart = define('Cart', 'carts');
export const CartItem = define('CartItem', 'cart_items');
export const Coupon = define('Coupon', 'coupons');
export const Order = define('Order', 'orders');
export const OrderItem = define('OrderItem', 'order_items');
export const OrderStatusHistory = define('OrderStatusHistory', 'order_status_history', { freezeTableName: true });
export const CouponRedemption = define('CouponRedemption', 'coupon_redemptions');
export const Payment = define('Payment', 'payments');
export const PaymentWebhookEvent = define('PaymentWebhookEvent', 'payment_webhook_events');
export const ReturnRequest = define('ReturnRequest', 'return_requests');
export const Refund = define('Refund', 'refunds');
export const Shipment = define('Shipment', 'shipments');
export const ShipmentEvent = define('ShipmentEvent', 'shipment_events');
export const PincodeCache = define('PincodeCache', 'pincode_cache');
export const Notification = define('Notification', 'notifications');
export const AuditLog = define('AuditLog', 'audit_log', { freezeTableName: true });
export const Setting = define('Setting', 'settings');
export const Counter = define('Counter', 'counters');
export const Store = define('Store', 'stores');
export const Lead = define('Lead', 'leads');

// Associations
User.hasMany(Address, { foreignKey: 'user_id', as: 'addresses' });
User.hasMany(Order, { foreignKey: 'user_id', as: 'orders' });
User.hasMany(Session, { foreignKey: 'user_id' });
Session.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

Category.hasMany(Product, { foreignKey: 'category_id', as: 'products' });
Product.belongsTo(Category, { foreignKey: 'category_id', as: 'category' });
Product.hasMany(ProductImage, { foreignKey: 'product_id', as: 'images' });
Product.hasMany(Variant, { foreignKey: 'product_id', as: 'variants' });
Variant.belongsTo(Product, { foreignKey: 'product_id', as: 'product' });

Cart.hasMany(CartItem, { foreignKey: 'cart_id', as: 'items' });
CartItem.belongsTo(Cart, { foreignKey: 'cart_id' });
CartItem.belongsTo(Variant, { foreignKey: 'variant_id', as: 'variant' });

Order.belongsTo(User, { foreignKey: 'user_id', as: 'user' });
Order.hasMany(OrderItem, { foreignKey: 'order_id', as: 'items' });
Order.hasMany(OrderStatusHistory, { foreignKey: 'order_id', as: 'history' });
Order.hasMany(Payment, { foreignKey: 'order_id', as: 'payments' });
Order.hasMany(Refund, { foreignKey: 'order_id', as: 'refunds' });
Order.hasMany(Shipment, { foreignKey: 'order_id', as: 'shipments' });
Order.hasMany(ReturnRequest, { foreignKey: 'order_id', as: 'returns' });
Payment.belongsTo(Order, { foreignKey: 'order_id', as: 'order' });
Shipment.belongsTo(Order, { foreignKey: 'order_id', as: 'order' });
Shipment.hasMany(ShipmentEvent, { foreignKey: 'shipment_id', as: 'events' });
ReturnRequest.belongsTo(Order, { foreignKey: 'order_id', as: 'order' });
Coupon.hasMany(CouponRedemption, { foreignKey: 'coupon_id', as: 'redemptions' });

export { sequelize };
