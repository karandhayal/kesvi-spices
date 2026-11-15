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

const build = await import(pathToFileURL(path.join(root, 'build/server/index.js')).href);
const app = await createApp({ build });
app.listen(config.port, () => logger.info(`Parosa running on port ${config.port} (${config.env})`));
if (config.jobsEnabled) startJobs();
