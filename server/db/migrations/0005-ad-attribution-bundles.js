import { columns } from '../schema-v4.js';
import { seedBundles } from '../seed-bundles.js';

export async function up({ context: qi }) {
  for (const [table, cols] of Object.entries(columns)) {
    for (const [name, def] of Object.entries(cols)) await qi.addColumn(table, name, def);
  }
  await seedBundles(qi.sequelize);
}

export async function down({ context: qi }) {
  for (const [table, cols] of Object.entries(columns)) {
    for (const name of Object.keys(cols)) await qi.removeColumn(table, name);
  }
}
