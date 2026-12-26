// SCHEMA v4: ad attribution for the Meta Conversions API.
// Frozen once deployed: migration 0005 creates exactly this. Later changes go in 0006+.
import { DataTypes as T } from 'sequelize';

// Columns added to existing tables.
export const columns = {
  orders: {
    // JSON text, only for customers who allowed ad-measurement cookies:
    // { fbp, fbc, ip, ua, url } captured when the order is placed.
    ad_attribution: { type: T.TEXT, allowNull: true },
  },
};
