import { Sequelize } from 'sequelize';
import config from '../config.js';
import logger from '../lib/logger.js';

const common = {
  logging: process.env.SQL_LOG === '1' ? (sql) => console.log(sql.slice(0, 160)) : false,
  define: { underscored: true, timestamps: true, createdAt: 'created_at', updatedAt: 'updated_at' },
};

export const sequelize =
  config.db.dialect === 'sqlite'
    ? new Sequelize({ dialect: 'sqlite', storage: config.db.storage, ...common })
    : new Sequelize(config.db.name, config.db.user, config.db.password, {
        dialect: 'mysql',
        host: config.db.host,
        port: config.db.port,
        timezone: '+00:00',
        pool: { max: 10, min: 0, idle: 10_000 },
        dialectOptions: {
          charset: 'utf8mb4',
          ...(config.db.ssl ? { ssl: { rejectUnauthorized: true } } : {}),
        },
        ...common,
      });

export default sequelize;
