import { ZodError } from 'zod';
import crypto from 'node:crypto';
import logger from '../lib/logger.js';
import { zodToHttp } from './validate.js';

export function notFoundApi(_req, res) {
  res.status(404).json({ error: 'Not found.' });
}

// Internal details are logged with a request id; the client only sees a safe message.
export function errorHandler(err, req, res, _next) {
  if (err instanceof ZodError) err = zodToHttp(err);
  if (err?.type === 'entity.too.large') err = { status: 413, expose: true, message: 'Request is too large.' };
  if (err?.type === 'entity.parse.failed') err = { status: 400, expose: true, message: 'Malformed request.' };
  const status = Number(err?.status) || 500;
  const requestId = crypto.randomUUID();
  if (status >= 500) logger.error({ err, requestId, path: req.path }, 'request failed');
  if (status >= 500 && process.env.DEBUG_ERRORS) console.error(err);
  const body = {
    error: err?.expose && (status < 500 || status === 502 || status === 503) ? err.message : 'Something went wrong on our side. Please try again.',
    ...(err?.code ? { code: err.code } : {}),
    ...(err?.details ? { fields: err.details } : {}),
    ...(status >= 500 ? { requestId } : {}),
  };
  if (res.headersSent) return;
  res.status(status).json(body);
}
