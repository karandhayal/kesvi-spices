// SCHEMA v5: cost-based pricing and auto-made combos.
// Frozen once deployed: migration 0006 creates exactly this. Later changes go in 0007+.
import { DataTypes as T } from 'sequelize';

const id = { type: T.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false };
const fk = (table, { onDelete = 'RESTRICT' } = {}) => ({
  type: T.INTEGER, allowNull: false, references: { model: table, key: 'id' }, onDelete, onUpdate: 'CASCADE',
});

export const tables = [
  {
    // What is inside a combo pack. Stock of a combo = what its contents allow;
    // selling a combo takes stock from each item inside it.
    name: 'bundle_items',
    attributes: {
      id,
      bundle_variant_id: fk('product_variants', { onDelete: 'CASCADE' }),
      component_variant_id: fk('product_variants', { onDelete: 'RESTRICT' }),
      quantity: { type: T.INTEGER, allowNull: false, defaultValue: 1 },
      created_at: { type: T.DATE, allowNull: false },
    },
    indexes: [{ unique: true, fields: ['bundle_variant_id', 'component_variant_id'] }, { fields: ['component_variant_id'] }],
  },
];

// Columns added to existing tables.
export const columns = {
  product_variants: {
    // Owner's cost to make one pack (product + pack material), in paise. Empty = not priced automatically.
    cost_paise: { type: T.INTEGER, allowNull: true },
    // When true and automatic pricing is on, the selling price is set from cost + delivery + margin.
    auto_price: { type: T.BOOLEAN, allowNull: false, defaultValue: true },
    // Last automatic calculation, shown in admin: { shipPaise, profitPaise, at, source }.
    pricing_note: { type: T.TEXT, allowNull: true },
  },
  products: {
    // Made by the combo generator. Regenerating only touches these.
    is_auto_bundle: { type: T.BOOLEAN, allowNull: false, defaultValue: false },
  },
};
