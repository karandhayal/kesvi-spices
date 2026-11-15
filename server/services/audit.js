import { AuditLog } from '../models/index.js';
import { hmac } from '../lib/crypto.js';
import logger from '../lib/logger.js';

// Records who changed what. Never throws: an audit failure must not break the action,
// but it is logged loudly.
export async function audit(req, action, { entityType, entityId, before, after } = {}, transaction) {
  try {
    await AuditLog.create(
      {
        actor_user_id: req?.user?.id ?? null,
        actor_role: req?.user?.role ?? 'system',
        action,
        entity_type: entityType ?? null,
        entity_id: entityId != null ? String(entityId) : null,
        before: before ?? null,
        after: after ?? null,
        ip_hash: req?.ip ? hmac(req.ip) : null,
      },
      { transaction },
    );
  } catch (err) {
    logger.error({ err, action }, 'audit log write failed');
  }
}
