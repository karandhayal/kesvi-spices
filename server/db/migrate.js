// Usage: node server/db/migrate.js up | down | status
import { createMigrator } from './migrator.js';
import sequelize from './sequelize.js';

const cmd = process.argv[2] || 'up';
const migrator = createMigrator();
try {
  if (cmd === 'up') {
    const done = await migrator.up();
    console.log(done.length ? `Applied: ${done.map((m) => m.name).join(', ')}` : 'Database is up to date.');
  } else if (cmd === 'down') {
    const done = await migrator.down();
    console.log(`Reverted: ${done.map((m) => m.name).join(', ') || 'nothing'}`);
  } else {
    const pending = await migrator.pending();
    console.log(`Pending: ${pending.map((m) => m.name).join(', ') || 'none'}`);
  }
} finally {
  await sequelize.close();
}
