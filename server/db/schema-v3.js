// SCHEMA v3 (Phases C–F): reminders, back-in-stock alerts, rewards and referrals.
// Frozen once deployed: migration 0004 creates exactly this. Later changes go in 0005+.
import { DataTypes as T } from 'sequelize';

const id = { type: T.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false };
const fk = (table, { nullable = false, onDelete = 'RESTRICT' } = {}) => ({
  type: T.INTEGER, allowNull: nullable, references: { model: table, key: 'id' }, onDelete, onUpdate: 'CASCADE',
});
const date = (allowNull = true) => ({ type: T.DATE, allowNull });

export const tables = [
  {
    // "Notify me" on an out-of-stock pack. Logged-in customers by user, guests by email.
    name: 'stock_alerts',
    attributes: {
      id,
      variant_id: fk('product_variants', { onDelete: 'CASCADE' }),
      user_id: fk('users', { nullable: true, onDelete: 'CASCADE' }),
      email: { type: T.STRING(190), allowNull: true },
      notified_at: date(),
      created_at: date(false),
    },
    indexes: [{ unique: true, fields: ['variant_id', 'user_id'] }, { unique: true, fields: ['variant_id', 'email'] }, { fields: ['notified_at'] }],
  },
  {
    // Every change to a customer's points, signed. Balance = sum of unexpired rows.
    name: 'points_ledger',
    attributes: {
      id,
      user_id: fk('users', { onDelete: 'CASCADE' }),
      order_id: fk('orders', { nullable: true, onDelete: 'SET NULL' }),
      kind: { type: T.STRING(20), allowNull: false }, // earn | redeem | reverse_redeem | reverse_earn | referral | adjust | expire
      points: { type: T.INTEGER, allowNull: false },
      note: { type: T.STRING(200), allowNull: true },
      expires_at: date(),
      created_at: date(false),
    },
    indexes: [{ fields: ['user_id', 'created_at'] }, { fields: ['order_id', 'kind'] }],
  },
];

// Columns added to existing tables.
export const columns = {
  users: {
    reminders_opt_in: { type: T.BOOLEAN, allowNull: false, defaultValue: true },
    referred_by_user_id: { type: T.INTEGER, allowNull: true },
  },
  carts: { reminded_at: date() },
  orders: {
    points_redeemed: { type: T.INTEGER, allowNull: false, defaultValue: 0 },
    points_discount_paise: { type: T.INTEGER, allowNull: false, defaultValue: 0 },
    review_requested_at: date(),
    reorder_reminded_at: date(),
  },
  products: { reorder_days: { type: T.INTEGER, allowNull: true } },
};
