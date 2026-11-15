import { Umzug, SequelizeStorage } from 'umzug';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readdirSync } from 'node:fs';
import sequelize from './sequelize.js';
import logger from '../lib/logger.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

export function createMigrator(db = sequelize) {
  const files = readdirSync(dir).filter((f) => /^\d{4}-.*\.js$/.test(f)).sort();
  return new Umzug({
    migrations: files.map((f) => ({
      name: f,
      up: async (p) => (await import(pathToFileURL(path.join(dir, f)).href)).up(p),
      down: async (p) => (await import(pathToFileURL(path.join(dir, f)).href)).down(p),
    })),
    context: db.getQueryInterface(),
    storage: new SequelizeStorage({ sequelize: db, tableName: 'schema_migrations' }),
    logger: { info: (m) => logger.info(m), warn: (m) => logger.warn(m), error: (m) => logger.error(m), debug: () => {} },
  });
}
