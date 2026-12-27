// Background jobs run inside the web process (Hostinger runs one Node process).
// Each job is guarded so two runs never overlap.
import { Op } from 'sequelize';
import logger from '../lib/logger.js';
import { Cart, OtpChallenge, Session } from '../models/index.js';
import { expireUnpaidOrders } from '../services/orders.js';
import { pollActiveShipments } from '../services/shipping.js';
import { runReminders } from '../services/reminders.js';
import { expirePoints } from '../services/rewards.js';
import { refreshAutoPricing } from '../services/autoPricing.js';

const running = new Set();
function every(name, ms, fn) {
  const tick = async () => {
    if (running.has(name)) return;
    running.add(name);
    try {
      await fn();
    } catch (err) {
      logger.error({ err: err.message, job: name }, 'job failed');
    } finally {
      running.delete(name);
    }
  };
  setTimeout(tick, 15_000).unref();
  return setInterval(tick, ms).unref();
}

export async function cleanup() {
  const day = new Date(Date.now() - 86400e3);
  await OtpChallenge.destroy({ where: { created_at: { [Op.lt]: day } } });
  await Session.destroy({ where: { [Op.or]: [{ expires_at: { [Op.lt]: new Date() } }, { revoked_at: { [Op.lt]: day } }] } });
  await Cart.destroy({ where: { user_id: null, expires_at: { [Op.lt]: new Date() } } });
}

export function startJobs() {
  every('expire-unpaid-orders', 5 * 60e3, expireUnpaidOrders);
  every('poll-shipments', 60 * 60e3, pollActiveShipments);
  every('cleanup', 6 * 3600e3, cleanup);
  every('reminders', 15 * 60e3, runReminders);
  every('expire-points', 12 * 3600e3, expirePoints);
  // Re-quotes delivery and refreshes prices and combos; does nothing while automatic pricing is off.
  every('auto-pricing', 24 * 3600e3, refreshAutoPricing);
  logger.info('background jobs started');
}
