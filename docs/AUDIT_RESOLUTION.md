# How each audit finding was resolved

The four audits (design, SEO, security, product) are in `docs/audits/`. This file maps every finding to what changed.
"Owner" means it needs an action only you can take (accounts, documents, photos); those are also in `docs/owner-checklist.md`.

## Security

| # | Finding | Resolution |
|---|---|---|
| C1 | `.env` with DB password, JWT secret, Razorpay secret committed; no `.gitignore` | Root `.gitignore` ignores `.env*`, `node_modules`, `build`, `storage`. Config only from environment, validated at start-up (`server/config.js`); production refuses to boot with missing secrets. **Owner:** rotate the Razorpay keys and DB password and revoke the Gmail app password (DEPLOY.md §0). |
| C2 | Gmail app password hard-coded | Removed. Mail uses `SMTP_*` env vars only; there are no fallback credentials anywhere in the code. |
| C3 | Register spreads `req.body` → anyone can become admin | No register route and no passwords. Every route validates its body with a strict zod schema (unknown keys rejected). Admins are created only by `scripts/create-admin.js` on the server. Test: "ignores role/admin fields". |
| C4 | Email OTP bypass with `null`, no expiry | OTPs are random (`crypto.randomInt`), stored as salted HMAC, expire after 10 minutes, are single-use, and lock after 5 wrong tries. A `null`/non-6-digit code is rejected by validation before any lookup. Tests cover null, wrong, reused and locked codes. |
| C5 | Payment not tied to order/amount | Order is created first with server-computed total; the Razorpay order is created for exactly that amount; verify checks the signature, then fetches the payment from Razorpay and checks order id, amount, currency and `captured`. Test: tampered amount is rejected. |
| H1 | `GET /orders/:userId` public | Removed. Orders are read only by the logged-in owner by public order number (non-sequential `PRS-YYMM-XXXXXX`); other users get 404. Test included. |
| H2 | Cart/order trust `userId` from request | Identity only from the server session. Guest carts use a random httpOnly cookie stored hashed. Cart lines are `{variantId, quantity}` only. |
| H3 | Account takeover via registration; verification not enforced | No registration or passwords: the only way into an account is a code sent to that email/number. Adding a second contact needs its own code and is refused if another account owns it. |
| H4 | Guessable OTP, no rate limits | Per-destination cooldown (30 s) and hourly cap, per-IP hourly cap (in the DB), plus `express-rate-limit` on auth, checkout, coupons and forms; `trust proxy` set for Hostinger. |
| H5 | Non-expiring JWT in localStorage | Opaque session token in an `HttpOnly; Secure; SameSite=Lax` `__Host-` cookie, stored hashed in `sessions`, revocable (logout, logout everywhere). Customers: 30-day sliding; admins: 12 h absolute / 30 min idle. Rotated at login. |
| H6 | No webhook; duplicate orders possible | Razorpay webhook with raw-body signature check and event de-duplication; unique indexes on Razorpay order/payment ids; idempotency key on order creation; a job reconciles unpaid orders with Razorpay before expiring them. |
| H7 | Client variant labels/prices trusted | Pack sizes are real rows (`product_variants`) with their own price and stock; unknown variants are rejected; names/prices/images are copied from the DB into an order snapshot. Integer quantities 1–20 only. |
| H8 | Docs show `admin@example.com` / `password` | Old docs removed. Admin login needs an emailed code **and** an authenticator (TOTP) code. **Owner:** check the old database for unknown admins before retiring it. |
| M1 | `paymentMethod` not allow-listed | Enum `prepaid`/`cod`; prepaid orders cannot be shipped unless paid (enforced in shipping service). |
| M2 | Coupons: expiry/limits ignored | Start/end dates, total and per-user limits, first-order-only, minimum order; redeemed in the order transaction and reversed on cancel/expiry. |
| M3 | Stock never reduced | Stock reserved atomically at order time (no overselling), consumed at shipping, released on cancel/expiry, restocked on RTO; every change in `inventory_movements`. |
| M4 | Account enumeration, weak passwords | Same response whether or not an account exists; no passwords. |
| M5 | `sync({ alter: true })` in production | Umzug migrations (`server/db/migrations`), applied at start-up; no `sync` anywhere. |
| M6 | Admin order update accepts any field; no audit | Admin actions are specific endpoints (transition, ship, refund, note) with strict schemas and a state machine; every admin change is written to `audit_log` (viewable in Admin → Audit log). |
| M7 | Internal errors returned | Central error handler: logs details with a request id, returns a generic message. |
| M8 | Guest order tracking can be probed | No guest lookup; tracking is in My Orders. |
| M9 | Membership form abuse, location stored | Leads form: rate-limited, honeypot, consent required, generic response, no GPS collected. |
| M10 | Storefront has no security headers | Helmet on every response: CSP with per-request nonce (Razorpay allowed), HSTS, frame-ancestors none, nosniff, Referrer-Policy, Permissions-Policy. Razorpay script loads only on checkout. |
| M11 | No input validation | zod on every route (strict objects, length limits, Indian phone/pincode/state formats). |
| M12 | Dockerfile/lockfile hygiene | Unused Dockerfile removed; lockfile committed; `npm ci`; Node 20.19+/22. |
| M13 | DPDP gaps | Privacy notice rewritten; data export and account deletion in My Account; essential cookies only; retention: OTPs 24 h, guest carts 30 days, expired sessions purged. **Owner:** name a grievance officer in Settings. |
| L1 | Debug route, config disclosure | Removed; `/healthz` returns only ok/not ok. |
| L2 | CORS allows localhost in production | No CORS at all: API and site are one origin. |
| L3 | Non-constant-time signature compare | `crypto.timingSafeEqual` everywhere. |
| L4 | JWT alg not pinned; two admin flags | No JWT; single `role` column. |
| L5 | `crypto`/`colors` packages, react-scripts | Removed; Vite + React Router; `npm audit --omit=dev` reports 0 vulnerabilities. |
| L6 | Dead Firebase/EmailJS code | Removed. **Owner:** disable the Firebase project and EmailJS keys. |
| L7 | Seeder wipes tables | Seed is idempotent and refuses to set stock in production. |
| L8 | Process continues after uncaught exception | Logs and exits so the host restarts it. |
| L9 | PII in logs | pino logger with redaction of phone, email, address, OTPs, tokens and cookies. |
| L10 | Client-side admin guard, `/api/api`, missing `userId` | Admin access decided by the server (role + TOTP per session); one API client; orders always belong to the session user. |

## Product flow (Amazon/Flipkart baseline)

| Finding | Resolution |
|---|---|
| Orders saved without a user (`localStorage.userId` never written) → My Orders empty, customers type IDs | Login required at checkout; every order belongs to the session user; My Orders lists them; order detail shows a tracker and courier timeline. No ID entry anywhere. |
| No real accounts / auto profile | First successful email or WhatsApp code creates the profile; optional name step; profile page with verified email + WhatsApp, marketing opt-in, sign out everywhere, data export, delete account. |
| `/api/api` URL bug broke products, coupons, orders | One API client (`app/lib/api.js`); the storefront reads data on the server directly, so there are no client URL mismatches. |
| Cart as JSON blob, guessable key, pack sizes collapse | Relational cart (`carts`, `cart_items` per pack size), httpOnly guest cookie, merge at login, live price/stock warnings, mini-cart sheet. |
| No saved addresses / serviceability | Multiple addresses with default; pincode check (Shiprocket, cached) shows delivery dates and COD availability on the product page and at checkout. |
| Pack sizes not real; no stock | `product_variants` with SKU, MRP, price, weight, dimensions and stock; reservations at order time. |
| One-page checkout, COD default, prices from client | Stepped checkout (address → summary → payment); server quote; COD only when eligible (verified mobile, limits, fee, open-order cap, RTO block — all in Admin → Settings). |
| Paid-but-no-order, double orders | Order first, idempotency key, webhook + reconciliation job. |
| Order states unclear; "Out for delivery" treated as delivered | State machine (`server/services/orderState.js`) with history; courier status mapped exactly; COD marked collected only on delivery. |
| No cancellation / refunds / returns | Customer cancels before packing (auto refund for prepaid); "Report a problem" with photos within the return window; admin approves with Razorpay refund or records a UPI refund for COD. |
| No invoices | GST tax invoice numbered per financial year (`PRS/2026-27/00001`), issued at shipping, PDF download for customer and admin. |
| No notifications | Email + WhatsApp templates for placed, shipped, out for delivery, delivered, cancelled, refunds; owner alert email; log per order. |
| Shiprocket: 0.5 kg everywhere, no AWB, status bugs | Real weights per pack size + packaging; one click creates the Shiprocket order, assigns AWB, requests pickup and gets the label; webhook + polling; manual courier/AWB mode when Shiprocket is not used. |
| Admin: no catalogue/stock/coupon/customer tools | Admin dashboard: queues, orders, fulfilment, products and pack sizes with images, inventory with history, coupons, customers (block / block COD), returns, leads, stores, settings, audit log; staff role for order processing only. |
| Firebase dead code, Mongo leftovers, placeholder stores | Removed. Stores are managed in Admin → Stores (no fake seed data). |
| Not built yet | Reviews/ratings, wishlist, switching a pending online order to COD, analytics events. |

## SEO

| Finding | Resolution |
|---|---|
| Empty HTML shell on every URL | Server-side rendering: every page's content is in the first HTML response. |
| Same CRA title/description everywhere; no canonical/OG/JSON-LD | Per-route title, description, canonical, Open Graph; JSON-LD: Organization + WebSite search (home), Product + Offers + Breadcrumbs (product pages), Breadcrumbs (categories), Store (shops). |
| Soft 404s | Unknown pages, products and categories return HTTP 404. |
| Broken links, orphans, buttons as filters | Real links everywhere; category pages `/category/<slug>` are crawlable with their own intro; footer links every policy and section. |
| No sitemap, staging duplicates, host redirects | `sitemap.xml` from the live catalogue; `robots.txt` blocks everything except on parosa.co.in; `www` → bare domain 301; HSTS. **Owner:** retire the hostingersite.com copies. |
| Old URLs | 301 redirects from every old product slug and page path. |
| Thin product pages, unsupported claims | Descriptions, highlights and back-of-pack facts per product; unsupported health claims removed. |
| `[cite_start]` debris in policies | Policies rewritten from scratch. |
| 10 MB images, no lazy-load/srcset, Razorpay on every page, fonts twice | AVIF/WebP at 480/800/1200 with `srcset`, width/height and lazy loading; Razorpay loads only on checkout; one self-hosted font family. |
| Placeholder store data | Removed; LocalBusiness markup only for real shops added by the owner. |

## Design

| Finding | Resolution |
|---|---|
| Generic "AI" look (cream + green, Playfair/Inter, eyebrows, emoji, gradients, shadowed rounded cards) | New system "Pagdi ke Rang": white + indigo ink, each product on a flat field of its pack colour, Anek Latin/Devanagari, one leheriya stripe motif, no gradients/emoji/eyebrows; Tailwind's default palette removed so off-system colours cannot creep in. |
| Hot-linked iStock founder photo, stock farmer heroes, second "BRAND." navbar, pasted chat text | All removed. Old story photos used only with plain captions and listed for the owner to confirm; the possibly AI-made packing-line photo is withheld. |
| Inconsistent phone numbers/emails/addresses | Every business fact comes from Admin → Settings and is hidden until filled. |
| Product images 1563 px PNG, inconsistent backgrounds | Cut-outs (ISNet background removal, interior kept opaque so packs are not altered), standing on a common baseline. Re-shoot planned. |
| Motion: gratuitous or missing | Purposeful effects only: hero arrival once per session, tile lift, PDP pack tilt/gallery/zoom, size switch, add-to-cart fly, sticky buy bar, view-transition from tile to product, scroll-linked grain anatomy on /atta, order-placed stamp. All respect reduced motion. |
| Accessibility | Landmarks, skip link, labelled controls, visible focus, 44 px targets, focus-trapped dialogs and cart sheet, live-region announcements, `lang="hi"` on Devanagari. |
