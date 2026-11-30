import { tables, columns } from '../schema-v3.js';

export async function up({ context: qi }) {
  const opts = qi.sequelize.getDialect() === 'mysql' ? { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci', engine: 'InnoDB' } : {};
  for (const t of tables) {
    await qi.createTable(t.name, t.attributes, opts);
    for (const [i, idx] of t.indexes.entries()) {
      await qi.addIndex(t.name, idx.fields, { unique: Boolean(idx.unique), name: `${t.name}_${idx.fields.join('_')}_${i}` });
    }
  }
  for (const [table, cols] of Object.entries(columns)) {
    for (const [name, def] of Object.entries(cols)) await qi.addColumn(table, name, def);
  }
}

export async function down({ context: qi }) {
  for (const [table, cols] of Object.entries(columns)) {
    for (const name of Object.keys(cols)) await qi.removeColumn(table, name);
  }
  for (const t of [...tables].reverse()) await qi.dropTable(t.name);
}
