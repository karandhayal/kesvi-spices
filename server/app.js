import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import { createRequestHandler } from '@react-router/express';
import config from './config.js';
import { cspNonce, securityHeaders, permissionsPolicy, csrfGuard } from './middleware/security.js';
import { loadSession } from './middleware/session.js';
import { apiLimiter } from './middleware/rateLimits.js';
import { errorHandler, notFoundApi } from './middleware/errors.js';
import apiRoutes from './routes/api.js';
import adminRoutes from './routes/admin.js';
import webhookRoutes from './routes/webhooks.js';
import { MEDIA_DIR } from './lib/uploads.js';
import * as catalogue from './services/catalogue.js';
import { publicSettings } from './services/settings.js';
import { listStores } from './services/stores.js';
import * as reviews from './services/reviews.js';
import * as faqs from './services/faqs.js';
import { sequelize } from './models/index.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Old site URLs → new URLs (301), so existing links and search results keep working.
export const LEGACY_PRODUCT_SLUGS = {
  'turmeric-powder': 'turmeric-powder',
  'kashmiri-chilli-powder': 'red-chilli-powder',
  'coriander-powder': 'coriander-powder',
  'jodhpuri-chilli-powder': 'jodhpuri-chilli-powder',
  'teja-chilli-powder': 'teja-chilli-powder',
  'mp-sharbati-atta': 'chakki-fresh-atta',
  'parosa-brown-atta': 'brown-atta',
  'mustard-oil-bottle': 'kachi-ghani-mustard-oil',
  'mustard-oil-5000': 'kachi-ghani-mustard-oil-5l',
  'mustard-oil-15l': 'kachi-ghani-mustard-oil-15l',
  'multigrain-atta': 'panchrattan-atta',
};
const LEGACY_PATHS = {
  '/shop': '/products',
  '/orders': '/account/orders',
  '/order-history': '/account/orders',
  '/myorders': '/account/orders',
  '/store-finder': '/stores',
  '/storefinder': '/stores',
  '/wheat-ingredients': '/atta',
  '/wheat': '/atta',
  '/organic': '/organic-atta',
  '/distributor': '/distributors',
  '/privacy-policy': '/privacy',
  '/refund-policy': '/refunds',
  '/shipping-policy': '/shipping',
  '/terms-and-conditions': '/terms',
};

export async function createApp({ build, viteDevServer, ssr = true } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.use(compression());
  app.use(cspNonce, securityHeaders, permissionsPolicy);

  // Health check for the host (no details).
  app.get('/healthz', async (_req, res) => {
    try {
      await sequelize.authenticate();
      res.json({ ok: true });
    } catch {
      res.status(503).json({ ok: false });
    }
  });

  // Webhooks need the raw body and no CSRF/session.
  app.use('/api/webhooks', webhookRoutes);

  app.use(cookieParser());
  app.use('/api', express.json({ limit: '50kb' }), apiLimiter, loadSession, csrfGuard, (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use('/api/admin', adminRoutes);
  app.use('/api', apiRoutes);
  app.use('/api', notFoundApi);
  app.use('/api', errorHandler);

  // Static files.
  app.use('/media/u', express.static(MEDIA_DIR, { maxAge: '365d', immutable: true, index: false }));
  if (viteDevServer) {
    app.use(viteDevServer.middlewares);
  } else {
    app.use('/assets', express.static(path.join(root, 'build/client/assets'), { immutable: true, maxAge: '1y', index: false }));
    app.use(express.static(path.join(root, 'build/client'), { maxAge: '7d', index: false }));
  }

  // robots.txt and sitemap.xml are generated from live data.
  app.get('/robots.txt', (_req, res) => {
    res.type('text/plain').send(
      config.isProd && new URL(config.appUrl).hostname.endsWith('parosa.co.in')
        ? `User-agent: *\nDisallow: /account\nDisallow: /checkout\nDisallow: /cart\nDisallow: /admin\nDisallow: /login\nDisallow: /api/\n\nSitemap: ${config.appUrl}/sitemap.xml\n`
        : 'User-agent: *\nDisallow: /\n', // staging and preview hosts are never indexed
    );
  });

  app.get('/sitemap.xml', async (_req, res, next) => {
    try {
      const [{ categories, products }, siteFaqs] = await Promise.all([catalogue.sitemapEntries(), faqs.publicFaqs(null)]);
      const iso = (d) => new Date(d).toISOString().slice(0, 10);
      const urls = [
        { loc: '/', priority: null },
        { loc: '/products' },
        ...categories.map((c) => ({ loc: `/category/${c.slug}`, lastmod: iso(c.updatedAt) })),
        ...products.map((p) => ({ loc: `/products/${p.slug}`, lastmod: iso(p.updatedAt) })),
        { loc: '/about' }, { loc: '/atta' }, { loc: '/organic-atta' }, { loc: '/stores' }, { loc: '/distributors' },
        ...(siteFaqs.length ? [{ loc: '/faq' }] : []),
        { loc: '/contact' }, { loc: '/shipping' }, { loc: '/refunds' }, { loc: '/privacy' }, { loc: '/terms' },
      ];
      const body = urls
        .map((u) => `  <url><loc>${config.appUrl}${u.loc}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}</url>`)
        .join('\n');
      res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`);
    } catch (err) {
      next(err);
    }
  });

  // Referral links: remember ?ref=CODE for 30 days; it is applied when that visitor first signs up.
  app.use((req, res, next) => {
    const ref = typeof req.query?.ref === 'string' ? req.query.ref.trim().toUpperCase() : '';
    if (/^P[0-9A-Z]{4,8}$/.test(ref) && req.method === 'GET' && !req.path.startsWith('/api')) {
      res.cookie('parosa_ref', ref, { httpOnly: true, sameSite: 'lax', secure: config.isProd, maxAge: 30 * 86400e3, path: '/' });
    }
    next();
  });

  // Canonical host + legacy redirects.
  app.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    const canonicalHost = new URL(config.appUrl).host;
    if (config.isProd && req.hostname === `www.${canonicalHost}`) return res.redirect(301, `${config.appUrl}${req.originalUrl}`);
    const legacyProduct = req.path.match(/^\/product\/([^/]+)\/?$/);
    if (legacyProduct) {
      const slug = LEGACY_PRODUCT_SLUGS[legacyProduct[1]] || legacyProduct[1];
      return res.redirect(301, `/products/${slug}`);
    }
    if (LEGACY_PATHS[req.path] && LEGACY_PATHS[req.path] !== req.path) return res.redirect(301, LEGACY_PATHS[req.path]);
    if (req.path.length > 1 && req.path.endsWith('/')) return res.redirect(301, req.path.slice(0, -1) + (req.url.slice(req.path.length) || ''));
    next();
  });

  // Server-rendered storefront (React Router). Loaders receive the session and the
  // service layer directly, so pages render with real data and real status codes.
  app.use(loadSession);
  if (ssr) app.all(
    '*splat',
    createRequestHandler({
      build: viteDevServer ? () => viteDevServer.ssrLoadModule('virtual:react-router/server-build') : build,
      mode: config.env,
      getLoadContext: async (req, res) => ({
        user: req.user ? { id: req.user.id, name: req.user.name, email: req.user.email, phone: req.user.phone, role: req.user.role, mfaVerified: Boolean(req.session?.mfa_verified_at) } : null,
        nonce: res.locals.cspNonce,
        appUrl: config.appUrl,
        razorpayKeyId: config.razorpay.keyId,
        metaPixelId: config.meta.pixelId,
        services: { catalogue, publicSettings, stores: { listStores }, reviews, faqs },
      }),
    }),
  );

  app.use(errorHandler);
  return app;
}
