import { ZodError } from 'zod';
import { badRequest } from '../lib/errors.js';

// validate({ body, query, params }) replaces req.* with the parsed (typed, trimmed) value.
export const validate = (schemas) => (req, _res, next) => {
  try {
    if (schemas.params) req.params = schemas.params.parse(req.params);
    if (schemas.query) req.validQuery = schemas.query.parse(req.query);
    if (schemas.body) req.body = schemas.body.parse(req.body ?? {});
    next();
  } catch (err) {
    next(err instanceof ZodError ? zodToHttp(err) : err);
  }
};

export function zodToHttp(err) {
  const fields = {};
  for (const issue of err.issues) {
    const key = issue.path.join('.') || '_';
    if (!fields[key]) fields[key] = issue.message;
  }
  const first = Object.values(fields)[0] || 'Please check the details and try again.';
  return badRequest(first, { code: 'VALIDATION', details: fields });
}
