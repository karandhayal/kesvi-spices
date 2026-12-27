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
  // A person opening a page (not the app's own API calls) gets a branded page, not raw JSON.
  if (!req.path.startsWith('/api/') && req.accepts(['html', 'json']) === 'html') {
    res.status(status).type('html').send(errorPage(status, body.error, body.requestId));
    return;
  }
  res.status(status).json(body);
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function errorPage(status, message, requestId) {
  const notFound = status === 404;
  const title = notFound ? 'We could not find that page' : status === 403 ? 'This request was blocked' : status >= 500 ? 'Something went wrong' : 'That did not work';
  const text = notFound
    ? 'The link may be old or mistyped. Everything we sell is on the shop page.'
    : status >= 500
      ? 'Please try again in a moment. If it keeps happening, write to us and we will sort it out.'
      : message;
  return `<!DOCTYPE html><html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(title)} | Parosa</title>
<style>body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#1d2b4f;background:#fff;min-height:100dvh;display:flex;flex-direction:column}
header{padding:20px 24px;border-bottom:1px solid #dfe4ec;font-weight:800;font-size:22px}header span{color:#5b6478;font-weight:600;font-size:16px;margin-left:8px}
main{flex:1;display:flex;align-items:center;padding:48px 24px}.w{max-width:640px;margin:0 auto;width:100%}
.k{color:#5b6478;font-size:14px}h1{font-size:clamp(28px,6vw,44px);line-height:1.1;margin:8px 0 16px}p{color:#5b6478;font-size:17px;line-height:1.55;margin:0}
.a{margin-top:28px;display:flex;flex-wrap:wrap;gap:12px}.a a{display:inline-flex;align-items:center;min-height:48px;padding:0 20px;border-radius:8px;font-weight:600;text-decoration:none}
.p{background:#1d2b4f;color:#fff}.s{color:#1d2b4f;background:#eef1f6}.bar{height:6px;background:linear-gradient(90deg,#f2b705,#e08a00,#c4231c,#2f7d4f,#3fa4de)}
.id{margin-top:24px;font-size:13px;color:#5b6478}</style></head>
<body><div class="bar"></div><header>Parosa<span lang="hi">परोसा</span></header><main><div class="w">
<p class="k">Error ${status}</p><h1>${esc(title)}</h1><p>${esc(text)}</p>
<div class="a"><a class="p" href="/products">Go to the shop</a><a class="s" href="${notFound ? '/' : '/contact'}">${notFound ? 'Home page' : 'Contact us'}</a></div>
${requestId ? `<p class="id">Reference: ${esc(requestId)}</p>` : ''}</div></main></body></html>`;
}
