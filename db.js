const { Sequelize } = require('sequelize');

const sequelize = new Sequelize(
  process.env.DB_NAME,
  process.env.DB_USER,
  process.env.DB_PASSWORD,
  {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    dialect: process.env.DB_DIALECT || 'mysql',
    logging: false,
  }
);

// `sync({ alter: true })` re-created every `unique: true` index on each restart
// (slug, slug_2, slug_3 ...) until MySQL refused with "Too many keys specified; max 64".
// Startup now: remove those duplicate indexes, create missing tables, add missing
// columns, and fill the catalogue if it is empty. It never runs `alter` again.

const tableNameOf = (model) => {
  const t = model.getTableName();
  return typeof t === 'string' ? t : t.tableName;
};

async function dropDuplicateIndexes() {
  if (sequelize.getDialect() !== 'mysql') return;
  for (const model of Object.values(sequelize.models)) {
    const table = tableNameOf(model);
    let rows;
    try {
      [rows] = await sequelize.query(`SHOW INDEX FROM \`${table}\``);
    } catch {
      continue; // table does not exist yet
    }
    const indexes = new Map();
    for (const r of rows) {
      if (r.Key_name === 'PRIMARY') continue;
      if (!indexes.has(r.Key_name)) indexes.set(r.Key_name, { unique: !Number(r.Non_unique), cols: [] });
      indexes.get(r.Key_name).cols[Number(r.Seq_in_index) - 1] = r.Column_name;
    }
    const groups = new Map();
    for (const [name, idx] of indexes) {
      const sig = `${idx.unique ? 'U' : 'N'}:${idx.cols.join(',')}`;
      if (!groups.has(sig)) groups.set(sig, []);
      groups.get(sig).push(name);
    }
    let dropped = 0;
    for (const names of groups.values()) {
      if (names.length < 2) continue;
      // Keep the plainest name (e.g. "slug" over "slug_37").
      names.sort((a, b) => a.length - b.length || a.localeCompare(b));
      for (const name of names.slice(1)) {
        try {
          await sequelize.query(`ALTER TABLE \`${table}\` DROP INDEX \`${name}\``);
          dropped++;
        } catch (err) {
          console.error(`Could not drop index ${table}.${name}:`, err.message);
        }
      }
    }
    if (dropped) console.log(`Removed ${dropped} duplicate indexes from ${table}`);
  }
}

async function addMissingColumns() {
  const qi = sequelize.getQueryInterface();
  for (const model of Object.values(sequelize.models)) {
    const table = tableNameOf(model);
    let existing;
    try {
      existing = await qi.describeTable(table);
    } catch {
      continue;
    }
    for (const attr of Object.values(model.rawAttributes)) {
      const field = attr.field || attr.fieldName;
      if (existing[field] || attr.primaryKey) continue;
      try {
        await qi.addColumn(table, field, {
          type: attr.type,
          allowNull: true,
          ...(attr.defaultValue !== undefined && typeof attr.defaultValue !== 'object'
            ? { defaultValue: attr.defaultValue }
            : {}),
        });
        console.log(`Added missing column ${table}.${field}`);
      } catch (err) {
        console.error(`Could not add column ${table}.${field}:`, err.message);
      }
    }
  }
}

async function seedCatalogueIfEmpty() {
  const Product = require('./models/Product');
  const City = require('./models/City');
  const Store = require('./models/Store');

  if ((await Product.count()) === 0) {
    const products = require('./data/products');
    let n = 0;
    for (const p of products) {
      try {
        const [, created] = await Product.findOrCreate({
          where: { slug: p.slug },
          defaults: {
            name: p.name,
            title: p.name,
            slug: p.slug,
            category: p.category,
            tag: p.tag || null,
            image: p.image,
            benefits: p.benefits || null,
            description: p.description,
            price: p.price,
            originalPrice: p.originalPrice || null,
            countInStock: p.countInStock || 0,
            variants: p.variants || null,
            isFeatured: p.isFeatured || false,
          },
        });
        if (created) n++;
      } catch (err) {
        console.error(`Error seeding product ${p.slug}:`, err.message);
      }
    }
    console.log(`Seeded ${n} products`);
  }

  if ((await City.count()) === 0) {
    const cities = require('./data/cityData');
    for (const c of cities) {
      try {
        await City.findOrCreate({
          where: { name: c.name },
          defaults: {
            name: c.name,
            state: c.state || null,
            lat: c.lat || null,
            lng: c.lng || null,
            latitude: c.latitude || c.lat || null,
            longitude: c.longitude || c.lng || null,
            googleMapsUrl: c.googleMapsUrl || null,
            isActive: true,
          },
        });
      } catch (err) {
        console.error(`Error seeding city ${c.name}:`, err.message);
      }
    }
    console.log('Seeded cities');
  }

  if ((await Store.count()) === 0) {
    const stores = require('./data/storeData');
    for (const s of stores) {
      try {
        await Store.findOrCreate({
          where: { name: s.name },
          defaults: {
            name: s.name,
            address: s.address,
            city: s.city,
            state: s.state,
            pincode: s.zip || s.pincode || null,
            zip: s.zip || null,
            phone: s.phone || null,
            timings: s.timings || null,
            lat: s.lat || null,
            lng: s.lng || null,
            latitude: s.lat || null,
            longitude: s.lng || null,
            googleMapsUrl: s.googleMapsUrl || null,
          },
        });
      } catch (err) {
        console.error(`Error seeding store ${s.name}:`, err.message);
      }
    }
    console.log('Seeded stores');
  }
}

let ready;
const connectDB = () => {
  if (!ready) {
    ready = (async () => {
      try {
        await sequelize.authenticate();
        console.log('MySQL connected');
        // Make sure every model is registered before syncing.
        ['Product', 'City', 'Store', 'User', 'Order', 'Cart', 'Coupon', 'MembershipRequest'].forEach((m) => {
          try { require(`./models/${m}`); } catch (err) { console.error(`Model ${m} failed to load:`, err.message); }
        });
        await dropDuplicateIndexes();
        await sequelize.sync();
        await addMissingColumns();
        await seedCatalogueIfEmpty();
        console.log('Database ready');
        return sequelize;
      } catch (error) {
        console.error('MySQL connection failed:', error?.message || String(error));
        ready = undefined;
        return null;
      }
    })();
  }
  return ready;
};

module.exports = { sequelize, connectDB };
