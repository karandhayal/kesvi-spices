# Parosa frontend brief (for the build team)

Read this first, then `/home/claude/audit/design.md` (art direction, sections 2–3) and the relevant audit
(`seo.md`, `product.md`). Brand name is **Parosa** everywhere. Never write "Kesvi".

## Stack
- React Router 7 **framework mode with SSR** inside Express (`server/app.js`). Route table: `app/routes.js` (already final;
  do not rename files). Root layout: `app/root.jsx` (header/footer, providers). Add `handle = { bare: true }` to hide site chrome.
- Tailwind v4, tokens in `app/styles/app.css`. Tailwind's default palette is **removed**: only `neel, neel-soft, chuna, dhundh,
  rule, slate, haldi, mirch, aasmani, dhania, sarson, focus, white, black, transparent` exist. Radii: `rounded-none`,
  `rounded-control` (6px), `rounded-full`. One shadow: `shadow-float` (only for floating things).
- Type roles: `.t-display .t-h1 .t-h2 .t-h3 .t-meta .t-price .tnum`; container `.page`; legal `.prose-legal`; motif `.leheriya`;
  product colour fields `.field-{haldi|mirch|aasmani|dhania|sarson|haze}`; inputs `.input .label .hint .field-error`; `.skeleton`.
- framer-motion 12 (`MotionConfig reducedMotion="user"` is global), lucide-react icons (stroke 1.75, 20px, 44px hit areas).
- Shared components (`app/components`): `ui.jsx` (Button, Price, ProductImage, VegMark, Field, Skeleton, Spinner),
  `cart.jsx` (`useCart()` → `{cart, add(variantId, qty, {name, fromEl, openSheet}), setQty, remove, refresh, setOpen, count}`,
  `QtyStepper`, `FreeDeliveryMeter`), `toast.jsx` (`useToast()` → `{toast(text,{tone}), announce(text)}`), `ProductTile.jsx`,
  `Header.jsx`, `Footer.jsx`. `app/lib/api.js` (`api(path, {method, body})` — always use it from the browser; it sends the CSRF
  header), `format.js` (`rupees(paise)`, `deliveryRange`, `date`, `dateTime`), `seo.js` (`seo({...})`, `noindex(title)`, `jsonLd`).
- Root loader data: `useRouteLoaderData('root')` → `{ user, settings (public settings incl. store, shipping, cod, orders, organic), appUrl, razorpayKeyId }`.

## Data
- Public pages load data on the server: in a `loader({ context, params, request })` use `context.services.catalogue`
  (`listCategories()`, `listProducts({category,q,sort})`, `getProductBySlug(slug)`, `relatedProducts(product)`) and
  `context.services.publicSettings()`. Throw `data(null, { status: 404 })` for missing things so the status code is real.
- Private pages (login, cart, checkout, account, admin) fetch the JSON API from the browser with `api()` (use `clientLoader`
  or effects), and export `meta = () => noindex('…')`. The server API is documented by the code in `server/routes/api.js`
  and `server/routes/admin.js` — read them; every response shape is there. Money is always integer paise.
- Product images: `image.path` is a base path; files exist at `${path}-{480,800,1200}.{avif,webp}`. Use `<ProductImage>`.

## Rules (from the design audit — these are what make it look designed, not generated)
1. No eyebrow labels, no all-caps, no letter-spacing utilities, no italic accent words, no emoji, no gradients, no icon-in-circle rows,
   no centred label/heading/paragraph/button stacks, no box-shadows or borders around cards. Products sit on colour fields.
2. Sentence case. Copy in a shopkeeper's voice: short, concrete, a little proud. Never invent facts (certifications, awards, years,
   numbers, testimonials, reviews, lab results). Where a fact is needed and unknown, leave it out or read it from settings.
3. Motion only per design.md §3 (one orchestrated entrance on Home; otherwise motion answers a user action). Respect reduced motion.
4. Accessibility: semantic landmarks, labelled controls, visible focus, 44px targets, colour contrast per the palette table,
   `lang="hi"` on Devanagari, errors announced, focus management on route/step changes.
5. Mobile first (360px wide upward). Test at 360, 768, 1280.

## Running it (each agent uses its OWN port, HMR port and database)
```
cd /home/claude/parosa
export APP_SECRET=dev-secret-dev-secret-dev-secret-123456 DB_DIALECT=sqlite JOBS_ENABLED=false
export PORT=31X0 HMR_PORT=2471X DB_STORAGE=./storage/<agent>.sqlite APP_URL=http://localhost:31X0
node server/db/seed-catalogue.js --stock=40          # once
node server/dev.js > /tmp/<agent>-dev.log 2>&1 &     # dev server with HMR; login codes are printed to this log
npm run create-admin -- --email admin@example.com     # prints a TOTP setup key; generate codes with the otpauth package
```
Headless Chrome is at `/usr/bin/google-chrome` and Python Playwright is installed — use it to screenshot pages at 360 and 1280
widths and look at them (Read the PNG) before you call a page done. Do NOT run `npm run build` (other agents share `build/`); you
may run `npx vite build --ssr false --mode development --outDir /tmp/<agent>-check` only if you need a compile check, or simply
load every page in the dev server and check the log for errors.

## Ownership (to avoid edit conflicts)
- Storefront agent owns: `app/components/*` (shared), `app/styles/*`, `app/root.jsx`, and public routes: home, products, product,
  about, atta, organic-atta, stores, distributors, contact, legal, not-found.
- Customer agent owns: login, cart, checkout, order-placed, `routes/account/*`, new files under `app/components/account/`.
- Admin agent owns: `routes/admin/*`, new files under `app/components/admin/`.
- Do not edit `server/**` or files owned by another agent. If you need a server/API change or a shared-component change, write it
  in `docs/requests-<agent>.md` with the exact reason; the lead will apply it.

## Image assets available now
- Products: `/media/products/<name>-{480,800,1200}.{avif,webp}` (names: turmeric, chilli, jodhpuri-chilli, teja-chilli, coriander,
  chakki-fresh-atta, brown-atta, panchrattan-atta, mustard, mustard5, mustard15). Transparent backgrounds; these are interim
  cut-outs from the old site's images and will be replaced by the owner's re-shoot (same file names).
- Brand: `/brand/logo-mark.webp` (pagdi, 176×116), `/brand/logo-word.webp` (PAROSA wordmark, 415×80), icons, `/media/og-default.jpg`.
- Story photos from the old site: `/media/story/{oil-mill,packing-line,lab}-{480,800[,1200]}.{avif,webp}` and director portraits
  `/media/story/{vikas,sunil}-480.{avif,webp}` (small originals). Their provenance is unconfirmed (they may be stock or AI-made):
  if you use them, caption them plainly and list them in `docs/owner-checklist.md` under "Confirm these photos are your own".
  Do not use the old site's farmer/wheat-field hero photos. Do not hot-link anything.
