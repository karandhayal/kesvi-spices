# Parosa / Kesvi Spices — Security Audit

Scope: read-only static review of the snapshot at `/mnt/user-data/uploads/kesvi-spices/`. No requests were sent to the live site or any API, and no project files were changed.

Limits of this review:
- The root `.env` is not in the snapshot, so the strength of `JWT_SECRET` and the DB password could not be assessed. Its presence in git is taken from `AUDIT_CONTEXT.md`.
- Git history was not available, so I could not check how long secrets have been exposed or whether the repo was ever pushed to a public remote.
- Nothing was executed. Findings marked "verify" depend on runtime behaviour I reasoned about but did not test.
- `OrderHistory.jsx`, `AdminDashboard.jsx` and `StoreFinder.jsx` were reviewed by targeted search for security-relevant code, not line by line. All backend files were read in full.

Secret values are redacted throughout.

## Summary

| Severity | Count |
|---|---|
| Critical | 5 |
| High | 8 |
| Medium | 13 |
| Low | 10 |

The three worst problems are independent of each other, and each one alone gives an attacker control of the shop:

1. Anyone can register as an admin by adding two fields to the sign-up request (C3).
2. Anyone can log in as any existing email account, including the admin, without a password or OTP (C4).
3. A customer can pay for a cheap basket and get an expensive order marked as paid (C5).

Leaked secrets (C1, C2) come on top: whoever has the repository can forge logins and payment signatures.

What is done correctly: admin routes (`/orders/all`, `PUT /orders/:id`, `PUT /products/:id`, shipping, membership admin, seed) are all behind `protect` + `adminOnly`; the middleware re-reads the role from the DB on every request; prices are taken from the DB rather than the request; the Razorpay signature is checked; passwords use bcrypt; there is no raw SQL and no `dangerouslySetInnerHTML`; outbound calls go to fixed hosts, so no SSRF was found.

---

## 1. Findings

### Critical

#### C1. Production secrets committed to git; no root `.gitignore`
- **Evidence:** `AUDIT_CONTEXT.md` — root `.env` is tracked and contains `DB_PASSWORD`, `JWT_SECRET`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`. There is no root `.gitignore`, and root `node_modules` is tracked too. `server/Dockerfile:14` (`COPY . .`) would also bake `.env` into any image.
- **Impact:** Anyone with a copy of the repo (collaborator, freelancer, a leaked zip, a public remote) can:
  - sign their own admin login token with the JWT secret;
  - forge Razorpay payment signatures, so any order is accepted as paid, and call the Razorpay API as the merchant (refunds, payment data);
  - connect to the MySQL database if Hostinger remote access is enabled.
- **Fix:** Rotate all four secrets (deleting the file does not help; it stays in history). Add a root `.gitignore` (`.env*`, `node_modules/`, `build/`). Remove `.env` and `node_modules` from the index, then purge history with `git filter-repo` and force-push. Set secrets in the Hostinger environment panel instead of a file.

#### C2. Gmail app password hardcoded as a fallback in source
- **Evidence:** `routes/auth.js:28-34`
  ```js
  auth: {
    user: process.env.EMAIL_USER || 'paro…@gmail.com',
    pass: process.env.EMAIL_PASS || '[REDACTED 16-char Gmail app password]'
  }
  ```
- **Impact:** Anyone with the repo can send mail as the company mailbox (phishing customers with "your order" emails) and, depending on account settings, read it over IMAP. `EMAIL_USER`/`EMAIL_PASS` are not in `.env`, so this fallback is what production uses.
- **Fix:** Revoke that app password in the Google account today. Remove the fallback; fail at startup if the variable is missing. Move to a transactional mail provider with an API key in the rebuild.

#### C3. Anyone can register as an admin (mass assignment)
- **Evidence:** `routes/auth.js:147`
  ```js
  if (!user) user = User.build({ ...req.body, phone: req.body.phone, password: hashedPassword });
  ```
  `models/User.js:10-13` defines `isAdmin`, `role`, `isEmailVerified`, `isPhoneVerified` on the same model.
- **Impact:** A sign-up request that includes `isAdmin` or `role` creates an admin account. `adminOnly` (`middleware/authMiddleware.js:41`) then grants access to every order with name, phone and address, order status changes, stock, and Shiprocket shipment creation. `login-email` does not require email verification (see H3), so the OTP step is not even needed.
- **Fix:** Build the user from an explicit list: `{ name, email, phone, password }`. Validate the body with a schema that rejects unknown keys. Afterwards, check the `User` table for admins you did not create.

#### C4. Email OTP check can be bypassed, giving login to any email account
- **Evidence:** `routes/auth.js:175-177`
  ```js
  const { email, otp } = req.body;
  const user = await User.findOne({ where: { email } });
  if (!user || user.otp !== otp) return res.status(400)...
  ```
  There is no type check and no expiry check. An account with no OTP pending has `otp = NULL` in the DB; a JSON `null` in the request equals it, the check passes, and the route returns a token (`auth.js:183-186`).
- **Impact:** Passwordless login to any account whose `otp` column is NULL, knowing only the email. That includes an admin inserted by SQL as `ADMIN_SEED_GUIDE.md:32-42` instructs. Result: full admin takeover and access to all customer data.
- **Related, same route:** `otpExpires` is never checked for email OTPs, so a code stays valid indefinitely. OTPs are cleared with `user.otp = undefined` (`auth.js:105-106, 180`); verify that this writes NULL — if not, old codes stay valid forever.
- **Fix:** Require `otp` to be a 6-digit string; reject when the stored OTP is null or expired; compare hashes in constant time; clear with `null`; count attempts and lock after 5. Until the rebuild, the simplest safe step is to disable `/verify-email` and `/register`.

#### C5. A payment is not tied to the order it pays for
- **Evidence:** `routes/payment.js:97-112` creates a Razorpay order for the amount computed from the items sent to *that* request, and stores nothing. `routes/order.js:150` then recomputes from the items sent to `/orders/create`, and `order.js:206-221` only checks that the signature matches the `order_id|payment_id` pair before setting `isPaid = true`. Nothing compares the amount actually paid with `finalAmount`.
- **Impact:** A customer pays for the cheapest item, then submits the order request with a full basket and the genuine signature from the small payment. The order is saved as Paid for the large amount and appears shippable in the admin dashboard.
- **Fix:** Create the DB order first (status `pending_payment`) with server-computed totals and the Razorpay order id. On verify, look up the order by `razorpay_order_id`, check the signature, fetch the payment from Razorpay and confirm `status === 'captured'` and `amount === order.amount_paise`. Never accept items in the verify step. Add the webhook (H6).

### High

#### H1. Any customer's orders can be read without logging in
- **Evidence:** `routes/order.js:316-319`
  ```js
  router.get('/:userId', async (req, res) => {
    const orders = await Order.findAll({ where: { userId: req.params.userId }, ...
    res.status(200).json(orders.map(withMongoId));
  ```
  No `protect`. User ids are sequential integers. The full record is returned.
- **Impact:** Walking ids 1, 2, 3… returns each customer's name, phone, email, address, items, and payment references. This is a reportable personal-data breach under the DPDP Act.
- **Mitigating detail:** `Checkout.jsx:87` reads a `userId` key from localStorage that nothing sets, so many orders are stored with `userId = null` and are not reachable this way. Do not rely on that.
- **Fix:** Delete this route; `/myorders` already covers the need.

#### H2. Cart API has no authentication; order creation trusts a `userId` from the request
- **Evidence:** `routes/cart.js:17, 53, 67, 82` — none use `protect`; `userId` comes from the body or URL. `routes/order.js:127, 175` stores the supplied `userId`, and `order.js:226-228` runs `Cart.destroy({ where: { userId } })`.
- **Impact:** Anyone can read, change or empty another user's cart, place orders that appear in another customer's history, and fill the Cart table with unbounded rows (items are free-form JSON).
- **Fix:** Take identity from the session only. Guests get a server-issued signed cart cookie. Validate cart lines against real products; store only `productId`, `variantId`, `qty`.

#### H3. Email accounts can be taken over through registration; verification is not enforced
- **Evidence:** `auth.js:135-151` — registering an email that exists but is unverified overwrites its `name` and `password`. `auth.js:192-203` — `login-email` never checks `isEmailVerified`. `auth.js:110` — after phone OTP, any `email` in the request is attached to the account unverified.
- **Impact:** A customer who signed up by WhatsApp and gave an email at checkout has an unverified email on file. An attacker registers with that email and their own password, then logs in as that customer. Separately, anyone can use an account without proving they own the email.
- **Fix:** Never modify an existing user from the register route. Require `isEmailVerified` at login. Changing or attaching an email needs its own verification.

#### H4. OTPs are guessable and unlimited; no rate limiting anywhere
- **Evidence:** `auth.js:49, 140` — `Math.floor(100000 + Math.random() * 900000)`; stored in plain text (`auth.js:58`); no attempt counter in `auth.js:99`; `index.js` registers no rate limiter.
- **Impact:**
  - A 6-digit code with a 10-minute window and unlimited guesses can be brute-forced, giving login to any phone number's account.
  - `/send-mobile-otp` can be looped to flood a victim's WhatsApp and run up Meta charges, and it creates a User row for every number sent.
  - Passwords, coupons and order tracking can be guessed at full speed; `/payment/create-order` can be spammed to create Razorpay orders.
- **Fix:** `crypto.randomInt`, store a hash, 5 attempts then invalidate, 5-minute expiry, resend cooldown. Add `express-rate-limit` per IP and per phone/email on auth, coupon, tracking, payment and membership routes; set `trust proxy` correctly for Hostinger.

#### H5. Login tokens never expire and are stored in localStorage
- **Evidence:** `auth.js:21-24` — `jwt.sign({...}, JWT_SECRET)` with no `expiresIn`. `AuthContext.js:44-45`, `Login.jsx:52-53` store token and user in localStorage. `AuthContext.js:74-79` — logout only clears the browser.
- **Impact:** A token stolen once (XSS, shared computer, malicious extension) works forever, including for admins. There is no way to log a user out server-side short of rotating the JWT secret. `ADMIN_SEED_GUIDE.md:310` wrongly says tokens expire.
- **Fix:** See section 3: httpOnly cookie sessions with server-side revocation. Interim: add `expiresIn: '7d'` and pin `algorithms: ['HS256']` in `jwt.verify`.

#### H6. No Razorpay webhook; the order exists only if the browser reports back
- **Evidence:** `Checkout.jsx:148-159` creates the DB order inside the Razorpay success handler. There is no webhook route in `routes/payment.js`. `models/Order.js:21` has no unique index on `razorpayPaymentId`; the duplicate check at `order.js:196` is a read-then-write.
- **Impact:** If the customer closes the tab or loses signal after paying, money is captured and no order exists. Two simultaneous submissions with the same payment can both pass the duplicate check and create two paid orders.
- **Fix:** Order row before payment, webhook (`payment.captured`, `order.paid`, `payment.failed`) with signature verification over the raw body, unique indexes on `razorpayOrderId` and `razorpayPaymentId`, idempotent state transitions in a transaction.

#### H7. Order lines trust client labels; unknown variants are charged the base price; fractional quantities are accepted
- **Evidence:** `order.js:43-50` and `payment.js:60-67` — if `item.variant` matches no variant, the base `product.price` is used silently, yet `order.js:68` stores the client's variant text. `order.js:57-58` prefers the client's `name`/`title` over the DB name. `order.js:32` accepts any positive number as quantity.
- **Impact:** For atta, the base price is ₹350 while the 10 kg variant is ₹810 (`data/products.js:111-116`); a variant string that differs only in case is charged ₹350 and shows as the 10 kg pack to the admin and to Shiprocket. Item names can be replaced with a costlier product's name. A quantity of 0.01 is charged at 1%.
- **Fix:** Reject unknown variants. Take name, variant label, image and price only from the DB. Require integer quantity between 1 and a sensible maximum.

#### H8. Documentation shows a default admin login
- **Evidence:** `ADMIN_SEED_GUIDE.md:241, 271` — commands using `admin@example.com` with the password `password` against the Hostinger backend URL.
- **Impact:** If the real admin was created by following the guide literally, the admin panel has a guessable login. I cannot tell from the code whether it was.
- **Fix (owner):** Check the `User` table. Give the admin a unique email and a long random password. Remove the credentials and backend hostnames from the docs.

### Medium

| # | Title | Evidence | Impact | Fix |
|---|---|---|---|---|
| M1 | `paymentMethod` is not allow-listed; shipping only blocks unpaid `ONLINE` | `order.js:154, 169-189`; `shipping.js:43` (`paymentMethod === 'ONLINE' && !order.isPaid`), `shipping.js:95` (anything not COD is "Prepaid") | An order sent with another method (e.g. `UPI_MANUAL`) skips payment and the ₹50 COD fee, lands as Processing/Pending Verification, and the server would ship it as prepaid. Only the dashboard's `canShip` check (`AdminDashboard.jsx:326`) stands in the way. | Enum `COD` / `ONLINE` only; the server ships only when `isPaid` or COD. |
| M2 | Coupons: expiry ignored, no usage limits, guessable | `models/Coupon.js:11` has `expiresAt`, never read in `order.js:96, 158` or `payment.js:83`; `order.js:95` trusts `cartTotal` from the client | Expired coupons keep working; one code can be reused without limit; codes can be guessed without throttling. | Check expiry, global and per-user limits, and redeem inside the order transaction. |
| M3 | Stock is checked but never reduced | `order.js:53`, `payment.js:70`; nothing decrements `countInStock` | Overselling; two buyers can both get the last unit. | Decrement in the order transaction with a row lock; release on failure or timeout. |
| M4 | Account enumeration; no password rules; no password reset | `auth.js:137` ("Email already exists"), `195` ("User not found"), `198` ("Wrong password"); `auth.js:143` hashes any password | Attackers learn which emails are customers; one-character passwords are accepted; users who forget a password have no safe recovery. | Generic messages, minimum 10 characters plus breached-password check, a proper reset flow. |
| M5 | `sequelize.sync({ alter: true })` on every production start | `db.js:19` | Schema changes are applied automatically at boot; a model edit can drop or alter columns with data. On MySQL, repeated `alter` is known to add duplicate unique indexes until the 64-index limit breaks startup. | Migrations (`sequelize-cli`/umzug or Prisma Migrate); never sync in production. |
| M6 | Admin order update accepts any field; no audit trail | `order.js:243, 269` — `updates = { ...req.body }` then `update(updates)` | A compromised or careless admin session can set `isPaid`, `amount`, `userId`, `trackingUrl` with no record of who changed what. | Allow-list `status` (and tracking fields); write an audit row per change. |
| M7 | Internal errors returned to clients | `order.js:86, 118, 272, 321`, `cart.js:62, 77, 99`, `store.js:12, 22` (`res.status(500).json(err)`); `order.js:233`, `index.js:117, 183, 264`, `shipping.js:152-155`, `adminSeed.js:131` (`err.message`) | Sequelize errors expose table/column names and SQL; Shiprocket error bodies are passed through. | Central error handler: log the detail with a request id, return a generic message. |
| M8 | Guest order tracking can be probed | `order.js:328-344` — sequential ids, different messages for "not found" and "phone does not match", no throttle | Reveals how many orders exist and, for a known phone number, what that person ordered and when. | Random public order reference, one generic error, rate limit. |
| M9 | Membership form is open to abuse and stores precise location | `index.js:139-185` — no auth, captcha or throttle; saves phone, address, GPS coordinates; `162-166` reveals whether a phone has a pending request | Spam fills the table and the admin view; phone lookup oracle; location data kept with no stated retention. | Rate limit plus captcha (e.g. Turnstile), generic response, collect location only with explicit consent. |
| M10 | The storefront has no security headers | `client/public/.htaccess` only has rewrite rules; `helmet` (`index.js:69-73`) covers the API host only. `index.html:22` loads Razorpay on every page and `Checkout.jsx:34-41` loads it again. | No CSP, clickjacking protection or HSTS on the site that holds the token in localStorage, so any injected script can steal sessions. | Send headers from the app server or `.htaccess`; CSP in section 3; load Razorpay only on checkout. |
| M11 | No input validation layer | `auth.js:46, 93` (`phone.replace` on any type), `order.js:96` (`code.toUpperCase()`), `order.js:176` (address stored as arbitrary JSON, later dereferenced at `shipping.js:73`) | Malformed input causes 500s; arrays or objects reach Sequelize `where` clauses; bad addresses break shipment creation for the admin. | zod schemas on every route, `.strict()`, with length limits. |
| M12 | Build and deploy hygiene | `server/Dockerfile:2` (`node:20-alpine`, past end-of-life), `:11` (`npm install`), `:14` (`COPY . .`), no `USER`; no `package-lock.json` in root or client; Dockerfile sits in `server/` while the code is at the root | Unpinned dependency versions on each deploy, container runs as root, secrets copied into the image. | Commit lockfiles, `npm ci --omit=dev`, `.dockerignore`, `USER node`, current Node LTS; or delete the Dockerfile if unused. |
| M13 | DPDP Act gaps | `PrivacyPolicy.jsx:74` promises account deletion from profile settings, which does not exist; the page text contains leftover `[cite_start]` markers; PII (address, phone, GPS) is stored in plain JSON with no retention rule; PII is sent to Shiprocket, Meta, Gmail, EmailJS and Nominatim (`StoreFinder.jsx:75`) | The published policy does not match the product; no deletion or export route; no breach process. | Fix the policy text, build delete/export, set retention periods, list processors, name a grievance contact, keep a breach-notification procedure. |

### Low

| # | Title | Evidence | Fix |
|---|---|---|---|
| L1 | Public debug route and config disclosure | `index.js:109-119` (`/debug/products`), `index.js:92, 100-101` | Remove the debug route; health returns only `ok`. |
| L2 | CORS allows localhost and a preview domain in production with `credentials: true`; a blocked origin produces a 500 | `index.js:27-33, 44, 41` | Origins from env per environment; this matters once cookies are used. |
| L3 | Signature comparison is not constant-time; `/verify-payment` is an unauthenticated signature oracle with no effect | `order.js:212`, `payment.js:132-166` | `crypto.timingSafeEqual`; remove the standalone endpoint. |
| L4 | `jwt.verify` does not pin the algorithm; two admin flags (`isAdmin`, `role`) | `authMiddleware.js:22, 41` | Pin HS256; keep a single `role` column. |
| L5 | Dependency risks | `package.json:21` (`crypto` — a deprecated npm placeholder; Node's built-in is what loads), `:19` (`colors`, a package with a sabotage history, used only by the seeder); `client/package.json` (`react-scripts 5.0.1`, unmaintained with stale transitive dependencies) | Remove `crypto` and `colors`; move the client to Vite or Next.js; run `npm audit` in CI. |
| L6 | Dead client code carrying third-party identifiers | `client/src/firebase.js:7-15` (Firebase config, anonymous sign-in, Firestore writes; not imported anywhere); `lib/cartUtils.js`; `Distributor.jsx:23-33` (EmailJS service, template and public key) | Delete `firebase.js` and `cartUtils.js`. Owner: check Firestore rules or delete the Firebase project; in EmailJS enable the domain allow-list and captcha, or move the form server-side. These keys are public by design, but they can be abused to spam the quota. |
| L7 | Seeder wipes catalogue tables using whatever `.env` is present | `seeder.js:38-40, 59-61` | Refuse to run when `NODE_ENV=production`; replace with migrations and idempotent seeds. `data/storeData.js` is placeholder data. |
| L8 | The process keeps running after an uncaught exception | `index.js:4-10` | Log, then exit and let the host restart it. |
| L9 | Personal data in logs | `auth.js:84` (WhatsApp API error bodies include the phone), `order.js:232`, `cart.js:47` | Structured logger with redaction. |
| L10 | Client-only issues worth knowing | `App.js:42-57` admin guard trusts the localStorage user object (the server still enforces, so display only); `Checkout.jsx:65, 99, 126` call `/api/...` while the axios base URL already ends in `/api`; `Checkout.jsx:87` reads a `userId` key that is never set, so orders are not linked to accounts | Fix in the rebuild; derive the user from a `/me` call. |

CSRF: the API currently authenticates with an `Authorization` header and sets no cookies, so it is not exposed to CSRF today. It becomes relevant with the cookie sessions recommended below.

---

## 2. Do today

In this order. Steps marked **Owner** need dashboard access only the owner has.

1. **Owner — Razorpay dashboard:** regenerate the API key pair (Account & Settings → API Keys). Put the new values in the Hostinger environment, not in a file. Review recent payments and refunds for anything unexpected.
2. **Owner — Hostinger hPanel:** change the MySQL user's password; confirm Remote MySQL is disabled or restricted to the app's IP; take a database backup first.
3. **Owner — Google account for the company mailbox:** revoke the app password that is in `routes/auth.js`, review recent sign-in activity, and create a new one only if email OTP stays enabled.
4. **Set a new `JWT_SECRET`** (at least 32 random bytes) in the Hostinger environment. This logs everyone out and invalidates any forged or stolen token. Do it after steps 5–6 are deployed, or do it twice.
5. **Hotfix `routes/auth.js`** (three small edits):
   - line 147: build the user from `name`, `email`, `phone`, `password` only;
   - line 177: reject unless `otp` is a 6-digit string, the stored OTP is non-null and `otpExpires` is in the future;
   - lines 31-32: delete the hardcoded fallbacks.
6. **Hotfix `routes/order.js`:** delete the `GET /:userId` route (lines 316-323). In the ONLINE branch, fetch the payment from Razorpay and reject unless it is captured and its amount equals `finalAmount * 100`.
7. **Owner — audit the database:** list users where `isAdmin = 1` or `role = 'admin'` and remove any you do not recognise. If the admin was created with the example email/password from the guide, change both. Spot-check recent paid orders against the Razorpay dashboard for amount mismatches.
8. **Remove `/debug/products`** (`index.js:109-119`).
9. **Git cleanup:** add a root `.gitignore`; `git rm --cached .env`; `git rm -r --cached node_modules`; purge both from history with `git filter-repo`; force-push; **Owner:** if the repo is or ever was on GitHub or shared, treat everything in it as public and check who has access.
10. **Owner — optional same day:** if WhatsApp OTP is live, rotate the Meta access token and the Shiprocket password as well if they were ever kept in the same `.env` or shared alongside it.

Rotation (1–4) must not wait for the history purge; the purge only stops future exposure.

---

## 3. Target security architecture for the rebuild

### Session model
Recommendation: **server-side sessions in an httpOnly cookie**, not JWTs in localStorage.

- Cookie: `__Host-sid`, `HttpOnly; Secure; SameSite=Lax; Path=/`, opaque 256-bit random id. Store a hash of the id in a `sessions` table (user id, created, last seen, expires, IP, user agent, revoked).
- Lifetime: 30 days sliding for customers; 12 hours absolute and 30 minutes idle for admins.
- Rotate the session id at login and at any privilege change. Logout deletes the row. "Log out everywhere" deletes all rows for the user.
- **Serve the API on the same site as the storefront** (`parosa.co.in/api` behind a reverse proxy, or `api.parosa.co.in`). Today the API is on a separate `hostingersite.com` domain, where browsers treat cookies as third-party and block them.

Why not access + refresh tokens: for a single web storefront they add rotation and reuse-detection logic without benefit, and still leave a token readable by scripts unless it is in a cookie anyway. Revisit only if a native mobile app is added.

### Login methods

| Method | Fit for Indian shoppers | Cost | Trade-offs |
|---|---|---|---|
| Phone OTP by SMS (MSG91, 2Factor, or similar) | Highest; the default expectation | Roughly ₹0.15–0.25 per SMS — verify current pricing | Needs DLT registration of sender id and template (one to two weeks); needs strict throttling to prevent SMS pumping |
| Phone OTP by WhatsApp (already half-built) | High among WhatsApp users | Per authentication message, charged by Meta — verify current India rate | Needs an approved authentication template; not everyone has WhatsApp; use as primary with SMS fallback |
| Google sign-in | Good on Android/Chrome | Free | No phone number, so the phone must still be collected at checkout for delivery |
| Email + password | Low for shoppers | Mail provider cost only | Needs reset flow, breach checks, more support load |

Recommended: **phone OTP as the main customer login (WhatsApp first, SMS fallback) plus Google sign-in; guest checkout with phone OTP at order time.** Drop customer passwords entirely. **Admins:** email + long password + TOTP second factor, on a separate login route, with accounts created only by a CLI script.

OTP rules: `crypto.randomInt`, 6 digits, hashed at rest, 5-minute expiry, 5 attempts, 30-second resend cooldown, 5 sends per phone per hour and 20 per IP per hour, same response whether or not the number is known.

### Authorization
- One `role` column: `customer`, `staff`, `admin`. Middleware `requireAuth` and `requireRole(...)`.
- Every query for user-owned data is scoped by `req.session.userId` — never by an id from the URL or body.
- Guest orders are reachable only through an unguessable order reference (e.g. `PAR-` plus 10 random characters) together with the phone number.
- Deny by default: a router-level guard on `/api/admin/*`.

### Validation
- zod schema per route for body, query and params, `.strict()` so unknown keys are rejected. Indian phone (`^[6-9]\d{9}$`), pincode (`^\d{6}$`), state from an enum, string length caps.
- Map validated input to model fields explicitly; never spread `req.body` into a model.
- `express.json({ limit: '50kb' })`.

### Rate limiting and abuse
- `express-rate-limit` with a MySQL or Redis store: global 300/min per IP; auth 10/min per IP plus the per-phone OTP limits above; coupon check 10/min; order tracking 10/min; payment create 10/min; public forms 5/hour with Cloudflare Turnstile.
- Cloudflare free tier in front of the site for bot filtering and TLS.

### CSRF
- `SameSite=Lax` cookie plus an `Origin`/`Sec-Fetch-Site` check on every state-changing request, rejecting anything not from the storefront origin. All mutations are POST/PUT/PATCH/DELETE with a JSON body; no GET changes state.
- The Razorpay webhook is exempt (authenticated by its own signature).

### Security headers and CSP (Razorpay-compatible)
Set on the storefront responses:

```
Content-Security-Policy:
  default-src 'self';
  script-src 'self' https://checkout.razorpay.com;
  frame-src https://api.razorpay.com https://checkout.razorpay.com;
  connect-src 'self' https://api.razorpay.com https://lumberjack.razorpay.com;
  img-src 'self' data: https://*.razorpay.com;
  style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;
  font-src 'self' https://fonts.gstatic.com;
  frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'
Strict-Transport-Security: max-age=31536000; includeSubDomains
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: geolocation=(self), camera=(), microphone=()
```

Deploy as `Content-Security-Policy-Report-Only` first and run a real test payment; Razorpay's host list changes occasionally. Self-hosting the two Google fonts removes two entries. Add Google sign-in hosts if that method is adopted.

### Pricing, stock and coupons
- One server function, `priceCart(lines, couponCode, paymentMethod)`, used by cart display, order creation and payment creation. Input is only `productId`, `variantId`, `qty`.
- Money in integer paise (`INT`), not `FLOAT`.
- Variants in their own table with their own price and stock; unknown variant is an error.
- Stock decremented in the order transaction with `SELECT … FOR UPDATE`; released if payment fails or after a 30-minute timeout.
- Coupons: expiry, start date, global and per-user limits, a `coupon_redemptions` table, redemption inside the same transaction.
- COD: require phone OTP, cap order value, limit open COD orders per phone.

### Razorpay flow
1. `POST /api/checkout` (session or verified guest): validate, price, start a transaction, insert the order as `pending_payment`, reserve stock, create the Razorpay order with `receipt = order reference`, store `razorpay_order_id` (unique). Return the order reference, Razorpay order id, amount and public key id.
2. The browser opens Razorpay Checkout.
3. `POST /api/payments/verify` with the three Razorpay fields only: find the order by `razorpay_order_id`, check the signature in constant time, fetch the payment from Razorpay, confirm captured status, amount and currency, then mark paid in a transaction. Repeating the call returns the same result.
4. `POST /api/webhooks/razorpay`: raw body, verify `X-Razorpay-Signature` with a separate webhook secret, de-duplicate by event id, handle `payment.captured`, `order.paid`, `payment.failed`, `refund.processed`. The webhook is the source of truth; step 3 is only for a faster UI.
5. A scheduled job reconciles `pending_payment` orders older than 30 minutes against Razorpay and expires them.

PCI scope: with Razorpay Standard Checkout, card data never reaches the server (SAQ A). Keep it that way: never log or store card, UPI or VPA details, only Razorpay ids.

### Data, logging and operations
- **Migrations** instead of `sync`: Sequelize migrations with umzug, or Prisma Migrate, run as a deploy step; a separate DB user for migrations; the app user has no `ALTER`/`DROP`.
- **Audit log** table: actor, action, entity, before/after, IP, time — for every admin mutation and every login, OTP send, payment transition and refund.
- **Application logs:** pino with redaction of phone, email, address, tokens and OTPs; request ids; no `err.message` to clients.
- **Secrets:** host environment variables only; a startup check that fails if any is missing; a committed `.env.example` with names only; secret scanning (gitleaks) in a pre-commit hook and CI.
- **Database:** daily automated backups kept off the host, a tested restore, TLS for the connection if the DB is on another host.
- **DPDP:** consent notice at collection, account deletion and data export, a retention schedule (e.g. order records for the tax period, carts 90 days, OTP rows 24 hours, membership location 12 months), a list of processors, a named grievance contact, and a breach-notification procedure.
- **Dependencies:** lockfiles committed, `npm ci`, `npm audit` and Dependabot in CI, current Node LTS, CRA replaced by Vite or Next.js.

---

## 4. Phased remediation plan

### Phase 0 — Containment (today)
- **Work:** section 2.
- **Files:** `.gitignore` (new), `.env` (untracked), `routes/auth.js`, `routes/order.js`, `index.js`.
- **Verify:**
  - `git log --all -- .env` returns nothing after the purge; a gitleaks scan of the repo is clean.
  - Old Razorpay key and old DB password are rejected.
  - Tests: register with `isAdmin: true` / `role: 'admin'` creates a plain user; verify-email with `otp: null`, missing, numeric, or expired returns 400; `GET /api/orders/1` without a token returns 404/401; an ONLINE order whose payment amount differs from the computed total is rejected.

### Phase 1 — Authentication and authorization (week 1)
- **Work:** cookie sessions and a `sessions` table; OTP hardening; rate limiting; zod validation on auth routes; single `role`; admin login with TOTP; cart and order identity from the session; signed guest-cart cookie; generic auth errors; API moved onto the storefront's site.
- **Files:** `middleware/authMiddleware.js`, new `middleware/validate.js`, `middleware/rateLimit.js`, `routes/auth.js`, `routes/cart.js`, `routes/order.js`, `models/User.js`, new `models/Session.js`, `index.js` (CORS, trust proxy, cookie parser), client `AuthContext.js`, `CartContext.js`, `Login.jsx`, `App.js`, `Checkout.jsx`, `OrderHistory.jsx`, `AdminDashboard.jsx`, `config/api.js`.
- **Verify (tests):**
  - User A cannot read or change user B's cart or orders (403/404).
  - Sixth wrong OTP invalidates the code; the eleventh auth request in a minute gets 429.
  - Logout makes the old cookie unusable; the cookie has `HttpOnly`, `Secure`, `SameSite=Lax`.
  - A customer session gets 403 on every `/api/admin/*` route (loop over the route table).
  - Unknown body keys are rejected with 400 on every route.
  - A cross-origin POST with a valid cookie is rejected.

### Phase 2 — Payment and order integrity (week 2)
- **Work:** single pricing function; paise integers; variants table; order-first flow; verify bound to the stored order; webhook; unique indexes; stock reservation; coupon rules; `paymentMethod` enum; COD limits; random order reference; admin update allow-list.
- **Files:** `routes/payment.js`, `routes/order.js`, `routes/shipping.js`, new `routes/webhooks.js`, new `services/pricing.js`, `models/Order.js`, `models/Product.js`, `models/Coupon.js`, new `models/CouponRedemption.js`, client `Checkout.jsx`, `OrderSuccess.jsx`, `OrderHistory.jsx`.
- **Verify (tests, with Razorpay test keys and a mocked client):**
  - A client-sent price, name or unknown variant has no effect or returns 400; fractional, zero and negative quantities return 400.
  - Verify with a signature for a different order fails; verify where the fetched payment amount differs fails.
  - Replaying verify or the webhook ten times in parallel yields exactly one paid order.
  - A webhook with a bad signature returns 400; a `payment.captured` webhook marks the order paid without any browser call.
  - Two parallel checkouts for the last unit: one succeeds.
  - Expired, over-limit and below-minimum coupons are refused; a coupon cannot be redeemed twice by one user.
  - An order with `paymentMethod` outside the enum returns 400; shipment creation for an unpaid non-COD order returns 400.

### Phase 3 — Platform hardening (week 3)
- **Work:** migrations and removal of `sync`; central error handler; pino with redaction; security headers and CSP (report-only, then enforce); remove debug route, dead client files, `crypto` and `colors`; lockfiles; CI with audit and secret scanning; fix or delete the Dockerfile; backups and a restore drill; audit-log table.
- **Files:** `db.js`, new `migrations/`, `index.js`, new `middleware/errorHandler.js`, `package.json`, `client/package.json`, `client/public/.htaccess` or server header config, `client/public/index.html`, `server/Dockerfile`, `seeder.js`, delete `client/src/firebase.js` and `client/src/lib/cartUtils.js`, docs (`*.md`).
- **Verify:**
  - A forced error returns a generic body with a request id and no stack or SQL.
  - Header check on the storefront shows CSP, HSTS, nosniff and `frame-ancestors`; a full test payment passes with CSP enforced and no console violations.
  - Migrating an empty database up and down works; the app DB user cannot `ALTER`.
  - `npm audit --omit=dev` shows no high or critical issues; a backup restores into a scratch database.
  - Every admin mutation writes an audit row (test per route).

### Phase 4 — Privacy and ongoing assurance (week 4, then recurring)
- **Work:** account deletion and export; retention jobs; corrected privacy policy; consent text at checkout and on the membership form; processor list; incident procedure; quarterly secret rotation and access review; an external penetration test before any marketing push.
- **Files:** new `routes/account.js`, new `jobs/retention.js`, `client/src/pages/PrivacyPolicy.jsx`, `Checkout.jsx`, `organic.jsx`, `Distributor.jsx`.
- **Verify:** deleting an account removes or anonymises the user's PII while keeping order records needed for tax; the retention job removes expired carts and OTP rows; the policy text matches what the product does.
