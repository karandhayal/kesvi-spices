import { tables } from '../schema-v1.js';

export async function up({ context: qi }) {
  for (const t of tables) {
    const opts = qi.sequelize.getDialect() === 'mysql' ? { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci', engine: 'InnoDB' } : {};
    await qi.createTable(t.name, t.attributes, opts);
    for (const [i, idx] of t.indexes.entries()) {
      await qi.addIndex(t.name, idx.fields, { unique: Boolean(idx.unique), name: `${t.name}_${idx.fields.join('_')}_${i}` });
    }
  }
}

export async function down({ context: qi }) {
  for (const t of [...tables].reverse()) await qi.dropTable(t.name);
}
