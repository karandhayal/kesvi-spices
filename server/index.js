// Production entry: node server/index.js (after `npm run build`).
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import config from './config.js';
import logger from './lib/logger.js';
import { createApp } from './app.js';
import { createMigrator } from './db/migrator.js';
import { startJobs } from './jobs/index.js';

process.on('unhandledRejection', (reason) => logger.error({ reason }, 'unhandled rejection'));
process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'uncaught exception — exiting so the host restarts the app');
  process.exit(1);
});

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Pending migrations are applied at start-up unless disabled (MIGRATE_ON_START=false).
if (process.env.MIGRATE_ON_START !== 'false') {
  const done = await createMigrator().up();
  if (done.length) logger.info({ migrations: done.map((m) => m.name) }, 'migrations applied');
}

// Fill an empty catalogue on start-up (SEED_CATALOGUE_ON_START=true). Existing
// products are never touched; stock starts at 0 and is set in Admin → Inventory.
if (process.env.SEED_CATALOGUE_ON_START === 'true') {
  const { seedCatalogue } = await import('./db/seed-catalogue.js');
  const n = await seedCatalogue({ stock: 0 });
  if (n) logger.info(`seeded ${n} products`);
}

const build = await import(pathToFileURL(path.join(root, 'build/server/index.js')).href);
const app = await createApp({ build });
app.listen(config.port, () => logger.info(`Parosa running on port ${config.port} (${config.env})`));
if (config.jobsEnabled) startJobs();
