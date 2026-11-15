// Errors thrown on purpose carry a status and a message that is safe to show.
export class HttpError extends Error {
  constructor(status, message, { code, details } = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
    this.expose = true;
  }
}
export const badRequest = (m, o) => new HttpError(400, m, o);
export const unauthorized = (m = 'Please log in to continue.') => new HttpError(401, m, { code: 'AUTH_REQUIRED' });
export const forbidden = (m = 'You do not have access to this.') => new HttpError(403, m, { code: 'FORBIDDEN' });
export const notFound = (m = 'Not found.') => new HttpError(404, m, { code: 'NOT_FOUND' });
export const conflict = (m, o) => new HttpError(409, m, o);
export const tooMany = (m = 'Too many attempts. Please wait a moment and try again.') =>
  new HttpError(429, m, { code: 'RATE_LIMITED' });
