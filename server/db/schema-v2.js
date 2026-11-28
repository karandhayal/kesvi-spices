// SCHEMA v2 (Phase B): reviews, FAQs, wishlist, product rating columns.
// Frozen once deployed: migration 0002 creates exactly this. Later changes go in 0003+.
import { DataTypes as T } from 'sequelize';

const id = { type: T.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false };
const fk = (table, { nullable = false, onDelete = 'RESTRICT' } = {}) => ({
  type: T.INTEGER,
  allowNull: nullable,
  references: { model: table, key: 'id' },
  onDelete,
  onUpdate: 'CASCADE',
});
const str = (len = 255, allowNull = true, extra = {}) => ({ type: T.STRING(len), allowNull, ...extra });
const date = (allowNull = true) => ({ type: T.DATE, allowNull });
const bool = (dflt = false) => ({ type: T.BOOLEAN, allowNull: false, defaultValue: dflt });
const int = (dflt = 0, allowNull = false) => ({ type: T.INTEGER, allowNull, defaultValue: dflt });
const text = (allowNull = true) => ({ type: T.TEXT, allowNull });
const json = (allowNull = true) => ({ type: T.JSON, allowNull });
const stamps = { created_at: date(false), updated_at: date(false) };

export const tables = [
  {
    // One review per customer per product, only from a delivered order. Shown only once approved.
    name: 'reviews',
    attributes: {
      id,
      product_id: fk('products', { onDelete: 'CASCADE' }),
      user_id: fk('users', { onDelete: 'CASCADE' }),
      order_item_id: fk('order_items', { nullable: true, onDelete: 'SET NULL' }),
      rating: int(5),
      title: str(120),
      body: text(),
      photos: json(),
      display_name: str(60, false),
      status: str(20, false, { defaultValue: 'pending' }), // pending | approved | rejected
      admin_note: str(300),
      decided_by: int(null, true),
      decided_at: date(),
      ...stamps,
    },
    indexes: [
      { unique: true, fields: ['user_id', 'product_id'] },
      { fields: ['product_id', 'status'] },
      { fields: ['status'] },
    ],
  },
  {
    // Questions and answers. product_id null = a site-wide question shown on /faq.
    name: 'faqs',
    attributes: {
      id,
      product_id: fk('products', { nullable: true, onDelete: 'CASCADE' }),
      question: str(300, false),
      answer: text(false),
      sort_order: int(0),
      is_active: bool(true),
      ...stamps,
    },
    indexes: [{ fields: ['product_id', 'is_active'] }],
  },
  {
    name: 'wishlist_items',
    attributes: {
      id,
      user_id: fk('users', { onDelete: 'CASCADE' }),
      product_id: fk('products', { onDelete: 'CASCADE' }),
      created_at: date(false),
    },
    indexes: [{ unique: true, fields: ['user_id', 'product_id'] }],
  },
];

// Added to `products`: approved-review aggregate, kept in step when a review is decided.
export const productColumns = {
  rating_avg: { type: T.DECIMAL(3, 2), allowNull: true },
  rating_count: int(0),
};
