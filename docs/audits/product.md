# Parosa / Kesvi Spices — Product, Flow and Data-Model Audit

Scope: read-only audit of the snapshot at `/mnt/user-data/uploads/kesvi-spices/`. Nothing was modified and the live site was not called, so every statement below is derived from code. Items that can only be confirmed against production (env values, DB contents, third-party dashboards) are marked **[verify in prod]**.

Line references use `file:line`. Server files are at repo root; client files are under `client/src/`.

---

## 0. One-page verdict

The owner's complaint is accurate and has a single, findable root cause plus a ring of supporting problems:

1. **Orders are never tied to an account.** Checkout sends `userId: localStorage.getItem('userId')` (`pages/Checkout.jsx:87`). Nothing in the codebase ever writes a `userId` key (auth writes `parosa_user` / `parosa_token`, cart writes `parosa_guest_id`). So every order is saved with `userId = NULL` (`routes/order.js:175`), and `GET /api/orders/myorders` (`routes/order.js:279-311`) returns an empty list for every logged-in customer. The only way to see an order is the "Track an Order" form that asks for Order ID + phone (`pages/OrderHistory.jsx:236-258`). That is the "type an ID" experience.
2. **Login is decorative.** `/checkout`, `/orders`, `/cart` have no route guard (`App.js:76-91`); `POST /api/orders/create`, `POST /api/payment/create-order` and all `/api/cart/*` routes have no auth middleware (`routes/order.js:125`, `routes/payment.js:38`, `routes/cart.js:17-101`). Checkout never reads the logged-in user at all.
3. **The default login method (WhatsApp OTP) is very likely non-functional**: it needs `WA_PHONE_NUMBER_ID` / `WA_ACCESS_TOKEN` (`routes/auth.js:10-11`), which are not among the keys in the committed `.env` (per AUDIT_CONTEXT). Email signup works only because a Gmail app password is hard-coded as a fallback in source (`routes/auth.js:31-32`).
4. **State is spread over five places with three ID schemes** (see 1.9), with Mongo-era shims (`utils/withMongoId.js`, `_id.slice(-6)`), dead Firebase and "MongoDB Cart" code, and JSON blobs where relational tables are needed.
5. **Money and fulfilment paths are not safe**: an online payment for a cheap cart can be replayed to mark an expensive order as paid (1.5), a paid order can be lost if the browser closes (no webhook), stock is never decremented, and Shiprocket is wired with a fixed 0.5 kg parcel weight for products that go up to 15 L of oil.

The rest of this document maps what exists, what is missing against an Amazon/Flipkart-style baseline, the target data model and flows, the decisions the owner has to take, and a phased build plan.

---

## 1. AS-IS MAP

### 1.1 Architecture as built

| Layer | What it is | Reference |
|---|---|---|
| API | Express 5, single process, routes mounted under `/api/*` | `index.js:125-132` |
| DB | MySQL via Sequelize; schema managed by `sequelize.sync({ alter: true })` on every boot | `db.js:19` |
| Tables | `User`, `Product`, `Cart`, `Order`, `Coupon`, `Store`, `City`, `MembershipRequest` (8 tables, no associations/foreign keys declared anywhere) | `models/*.js` |
| Client | CRA React 19 SPA, React Router 7, two contexts (Auth, Cart) | `client/src/App.js:102-112` |
| Client API base | `REACT_APP_API_URL` or default `https://wheat-chough-880353.hostingersite.com/api` (already ends in `/api`) | `client/src/config/api.js:4-12` |
| Payments | Razorpay Orders API + Checkout.js | `routes/payment.js`, `pages/Checkout.jsx:115-190` |
| Courier | Shiprocket (aggregator) | `routes/shipping.js` |
| Messaging | Nodemailer/Gmail (email OTP only), Meta WhatsApp Cloud API (login OTP only), EmailJS from browser (distributor form) | `routes/auth.js:28-34,63-79`, `pages/Distributor.jsx:22-34` |

**API base-URL split (breaks core pages under the documented config).** `App.js:37` sets `axios.defaults.baseURL = API_BASE_URL` (which ends in `/api`). Some pages then call absolute `${BASE_URL}/...` (correct), others call relative `'/api/...'`, which resolves to `/api/api/...`:

| Call | File:line | Resolves to (default config) |
|---|---|---|
| product list (Home) | `pages/Home.jsx:15` | `/api/api/products` → 404 |
| product list (Shop) | `pages/shop.jsx:19` | `/api/api/products` → 404 |
| coupon validate | `pages/Checkout.jsx:65` | `/api/api/orders/validate-coupon` → 404 |
| order create | `pages/Checkout.jsx:99` | `/api/api/orders/create` → 404 |
| Razorpay order | `pages/Checkout.jsx:126` | `/api/api/payment/create-order` → 404 |

If production sets `REACT_APP_API_URL` without the `/api` suffix, these five work and the other ~20 calls (cart, auth, product detail, orders, admin) break instead. Either way one group is broken. **[verify in prod]** which group; this alone can explain "checkout doesn't work properly".

### 1.2 Browsing

1. Home and Shop fetch the whole `Product` table (`routes/productRoutes.js:10-18`); no pagination, search, or server-side filter.
2. Shop filters by category client-side from a hard-coded list that includes "Graded Wheat" and "Animal Feed", for which no products exist (`pages/shop.jsx:43`; `data/products.js` has only Spices / Wheat Flour / Mustard Oil).
3. Sort uses `product.price` (`pages/shop.jsx:36-37`) while the card displays `variants[0].price` (`components/ProductCard.jsx:14-16`). These disagree: e.g. Turmeric has `price: 367` (the 1 KG price) but the card shows ₹184 (500 g); Chakki Atta has `price: 350`, which matches no variant (5 kg = 449, 10 kg = 810). Sorting is therefore wrong.
4. Product detail by slug (`pages/ProductDetails.jsx:28`, `routes/productRoutes.js:23-37`): variant chips, quantity stepper with no upper bound (`:174`), button disabled only when product-level `countInStock === 0` (`:180`).
5. Navbar search icon has no handler (`components/Navbar.jsx:79-81`). No search exists.
6. No reviews, wishlist, GST/MRP wording, pincode check, or delivery estimate anywhere.
7. `GET /debug/products` is a public "temporary" debug route (`index.js:109-119`).

### 1.3 Cart

**Where it lives:** MySQL only, table `Cart`, one row per owner with all lines in a JSON column `items` (`models/Cart.js:6-8`). The browser keeps only an identifier:

- guest: `localStorage.parosa_guest_id = "guest_" + Date.now() + random` (`context/CartContext.js:22-27`)
- logged in: `user._id` (the integer user PK as a string, e.g. `"7"`) (`context/CartContext.js:20`)

Both are stored in the same `Cart.userId` STRING column; the `guestId` column on the model is never used (`models/Cart.js:7`).

**Flow:** `addToCart` posts `{userId, productId, quantity, variant, title, price, image}` (`context/CartContext.js:77-87`) to `POST /api/cart/add` (`routes/cart.js:17-50`), then refetches.

**Problems**

| # | Problem | Reference |
|---|---|---|
| C1 | **No guest→user merge.** On login the memoised id flips from the guest id to the user id and the cart is refetched under the new key; the guest cart is orphaned (and comes back on logout). | `context/CartContext.js:19-28,49-51` |
| C2 | **Variant is not part of line identity.** Server finds a line by `productId` only, so adding Turmeric 100 g and then Turmeric 1 KG just increments the 100 g line at the 100 g price. Update and remove are also by `productId` only. | `routes/cart.js:26,73,89` |
| C3 | **Cart is fully unauthenticated and keyed by a guessable id.** `GET /api/cart/7` returns user 7's cart; anyone can add/update/remove on any id. | `routes/cart.js:53-64,67-79,82-101` |
| C4 | **Price, title and image are client-supplied and stored as-is.** The cart page total is whatever the browser sent. (Order creation re-prices server-side, so the cart total and the charged total can differ.) | `routes/cart.js:18,33,42`; `routes/order.js:42-51` |
| C5 | Default variant silently becomes `'500g'` when none is given, including for oil and atta. | `context/CartContext.js:81` |
| C6 | **Cart is not cleared after an order.** Server deletes the cart only `if (userId)` and userId is always null (see 1.5); client never calls `clearCart`. The customer returns from "Order Confirmed" to a full cart. | `routes/order.js:226-228`; `pages/Checkout.jsx:99-103` |
| C7 | No stock check on add; no max quantity; lines for deleted products linger (seeder re-creates products with new ids, `seeder.js:38-45`). | — |
| C8 | Two dead alternative cart implementations ship in the bundle source: Firestore cart (`firebase.js:43-80`) and a "MongoDB Cart" helper using yet another key `parosa_user_id` (`lib/cartUtils.js:5-9,30`). Neither is imported. | — |

### 1.4 Login / signup

Three mechanisms exist in code; here is what actually happens with each.

| Method | UI | Server | Works? |
|---|---|---|---|
| **WhatsApp OTP** (default tab) | `pages/Login.jsx:11,30-59` | `POST /auth/send-mobile-otp`, `/auth/verify-mobile-otp` (`routes/auth.js:41-126`) via Meta Cloud API template `otp_verification` | **Very likely not.** Needs `WA_PHONE_NUMBER_ID`, `WA_ACCESS_TOKEN` and an approved template; those env keys are absent from the committed `.env`. The call would fail with 500 "Failed to send WhatsApp OTP" — after already inserting a `User` row for that phone (`routes/auth.js:54-60`). **[verify in prod]** |
| **Email + password with email OTP on signup** | `pages/Login.jsx:64-96` | `/auth/register`, `/auth/verify-email`, `/auth/login-email` (`routes/auth.js:133-207`) | **Probably yes**, but only through the Gmail address and app password hard-coded in source (`routes/auth.js:31-32`); `EMAIL_USER`/`EMAIL_PASS` are not in `.env`. |
| **Firebase anonymous auth** | none | none | **Dead code.** `firebase.js` imports the SDK from a CDN URL (which CRA cannot bundle) and is not imported by any file. Firebase plays no role in login. |

**Is a profile auto-created?** Partially and wrongly: a `User` row is created the moment someone *requests* an OTP for a phone (before proving ownership), and on email register before the OTP is verified (`routes/auth.js:54-60,146-155`). There is no profile page, no `/me` endpoint, no way to edit name/phone/email, and no addresses.

**Session:** a JWT with no expiry (`routes/auth.js:21-24`) and the full user object are kept in `localStorage` (`context/AuthContext.js:44-45`). On reload the client trusts `parosa_user` from localStorage without asking the server (`context/AuthContext.js:16-28`).

**Flow defects (product-level; the security lead owns the detailed write-up)**

| # | Problem | Reference |
|---|---|---|
| A1 | `register` builds the user from `...req.body`, so a caller can send `isAdmin: true` / `role: "admin"`. Combined with A2 this yields an admin token. | `routes/auth.js:147` |
| A2 | `login-email` does not check `isEmailVerified`; the signup OTP can be skipped entirely. | `routes/auth.js:192-207` |
| A3 | `verify-email` ignores `otpExpires`; no attempt limit or resend throttle on any OTP; OTP generated with `Math.random`, stored in plain text on the `User` row. | `routes/auth.js:49,140,172-181`; `models/User.js:14-15` |
| A4 | OTP "clearing" uses the Mongoose idiom `user.otp = undefined`; under Sequelize this must be `null`. Whether the OTP is actually cleared needs a DB check **[verify in prod]**. | `routes/auth.js:105-106,180` |
| A5 | `verify-mobile-otp` overwrites `name` and `email` from the request without verifying the email; Login spreads the whole form (including `password`) into that request. | `routes/auth.js:109-110`; `pages/Login.jsx:47` |
| A6 | After WhatsApp verify the page writes localStorage directly and navigates without updating AuthContext, so the navbar still shows "logged out" until a manual refresh. | `pages/Login.jsx:52-54` |
| A7 | A phone-only user has `name = null`; the navbar does `user.name.split(' ')` and would crash the whole app for that user. | `components/Navbar.jsx:89` |
| A8 | Phone-only user trying email login hits `bcrypt.compare(password, null)` → generic 500. No forgot-password flow exists at all. | `routes/auth.js:197` |
| A9 | Two parallel admin flags (`isAdmin`, `role`); admin is created by hand-written SQL per `ADMIN_SEED_GUIDE.md:28-47`. | `models/User.js:10-11` |
| A10 | Logout does a hard `window.location.href = "/"` and leaves the user's cart id switch to the old guest cart. | `context/AuthContext.js:74-79` |

### 1.5 Checkout and order creation

Single page, no steps, no login (`pages/Checkout.jsx`).

1. **Entry:** `Link to="/checkout"` from Cart (`pages/Cart.jsx:154-159`); bounces to `/cart` if the cart is empty (`Checkout.jsx:46-49`).
2. **Address capture:** eight free-text fields typed fresh on every order (`Checkout.jsx:22-31,225-273`). Nothing is prefilled from the account, nothing is saved. Validation = "not empty" (`:197`). Phone and pincode accept any string. State is free text (Shiprocket needs a valid state name).
3. **Shipping calculation:** flat rule duplicated in three places — ₹60 if subtotal ≤ ₹399, else free (`Checkout.jsx:50-52`, `routes/order.js:153`, `routes/payment.js:78`). No pincode serviceability, no weight, no delivery estimate. A 15 L oil tin ships "free".
4. **COD fee:** flat ₹50, also in three places (`Checkout.jsx:56`, `routes/order.js:154`, `routes/payment.js:79`). COD is the **default** payment method (`Checkout.jsx:18`), has no order-value cap, no pincode check, no phone verification.
5. **Coupon:** `POST /orders/validate-coupon` (`routes/order.js:93-120`). Checks `isActive` and `minOrderValue` only. `expiresAt` exists on the model (`models/Coupon.js:11`) but is **never checked** anywhere. No usage limit, no per-user limit, no redemption record. Subtotal is taken from the client's `cartTotal`. There is no admin UI or API to create a coupon — rows can only be inserted by SQL.
6. **Payment methods offered:** "Pay Online" (Razorpay) and "Cash on Delivery" (`Checkout.jsx:341-363`). Server and admin still carry a third, `UPI_MANUAL` / "Pending Verification" / UTR box (`routes/order.js:169-172`, `pages/AdminDashboard.jsx:333-335,650-658`) that the checkout can no longer produce (`Checkout.jsx:90`) — dead path; `qrcode.react` dependency is its leftover.
7. **How and when the order row is created**

   - **COD:** on submit → `POST /orders/create` → row inserted immediately with status `Processing` (`routes/order.js:174-189,224`).
   - **Online:** `POST /payment/create-order` re-prices the cart and creates a Razorpay order (`routes/payment.js:38-127`) but writes **nothing** to the DB. Razorpay modal opens (`Checkout.jsx:139-183`). Only in the browser's success handler is `POST /orders/create` called with the three Razorpay fields (`Checkout.jsx:148-159`); the server checks the HMAC and inserts the order as paid (`routes/order.js:191-222`).

8. **Redirect:** `/order-success?id=<order id>` (`Checkout.jsx:102`).

**Problems**

| # | Problem | Reference |
|---|---|---|
| O1 | **Orders are never linked to the account** (wrong localStorage key; server trusts body `userId` anyway). Root cause of the owner's complaint. | `Checkout.jsx:87`; `routes/order.js:127,175` |
| O2 | **Paid-but-no-order.** If the tab closes, network drops, or `/orders/create` fails after Razorpay captures (auto-capture on, `routes/payment.js:101`), the money is taken and no order exists. No Razorpay webhook, no reconciliation. | `Checkout.jsx:148-164` |
| O3 | **Payment replay / underpayment.** The signature check proves only that *some* Razorpay order was paid. It is not tied to the cart or amount: the Razorpay order is not stored server-side, and `/orders/create` re-prices whatever items it is sent. Pay ₹38 for one 100 g pack, then submit that signature with a ₹2,950 cart → order saved as Paid. | `routes/payment.js:97-121`; `routes/order.js:191-222` |
| O4 | Duplicate-payment guard is a read-then-write with no unique index on `razorpayPaymentId` — two concurrent submits create two orders. No idempotency key on COD either (double-click = two orders; the button is disabled only client-side). | `routes/order.js:196-199` |
| O5 | **Stock is never decremented** and never reserved. `countInStock` is checked (`routes/order.js:53-55`) but not updated, and it is one number per product regardless of pack size. No DB transaction around order creation. | `routes/order.js:27-76,224` |
| O6 | Totals stored as FLOAT and floored (`Math.floor`) rather than paise integers; coupon discount is not capped at subtotal in order creation (only in validation). | `models/Order.js:9-14`; `routes/order.js:161-167` |
| O7 | No GST fields captured or computed (`taxPrice` column is never written); no invoice number. | `models/Order.js:13` |
| O8 | `REACT_APP_RAZORPAY_KEY_ID` is required by the client (`Checkout.jsx:140`) but absent from `client/.env.example` and the deploy docs; if unset the modal opens with `key: undefined`. **[verify in prod]** | — |
| O9 | Merchant name shown in the Razorpay modal is "Dhayal Industries" (`Checkout.jsx:143`); brand elsewhere is Parosa; repo is Kesvi. Customers see a different name at the moment of payment. | — |
| O10 | Unauthenticated COD order creation with no rate limit → fake-order spam that costs real courier money (RTO). | `routes/order.js:125` |
| O11 | `POST /payment/verify-payment` is implemented but never called. | `routes/payment.js:132-172` |

### 1.6 Order confirmation

`pages/OrderSuccess.jsx` reads `id` from the query string and prints it (`:9,32-45`). It does not fetch the order, so it shows no items, amount, address or ETA, and anyone can open `/order-success?id=anything` and see "Order Confirmed!". The only call to action is "Continue Shopping" (`:60-65`) — no link to the order. **No email, SMS or WhatsApp confirmation is sent** (there is no notification code on the order path at all).

### 1.7 Order lookup and tracking

`/orders` → `pages/OrderHistory.jsx`.

- Default tab is **"guest"** (`:14`). If `parosa_user` and `parosa_token` are in localStorage it switches to "history" and calls `GET /orders/myorders` (`:30-57`) — which, because of O1, is always empty ("No orders yet").
- **Guest tracking form:** customer types **Order ID** and **phone** (`:236-258`) → `POST /orders/track` (`routes/order.js:328-366`).
  - The Order ID is the auto-increment integer (1, 2, 3 …) but the placeholder says `e.g. 64a7f...` (a Mongo ObjectId) (`:241`), and the UI prints ids as `#{_id.slice(-6).toUpperCase()}` (`:150,293`).
  - Phone must match `order.address.phone` character-for-character (`routes/order.js:341-344`): "+91 98765 43210" ≠ "9876543210".
  - No rate limit; ids are sequential; a 404 vs 401 response tells the caller whether an order id exists.
  - Returns items, amount, status, AWB, courier, tracking URL (no address).
- **Tracking detail:** not a timeline. It shows a "Track Shipment" link to the courier's external page if `trackingUrl` is set, else the raw AWB, else "Tracking will be available once your order is shipped" (`:181-199,302-322`). The modal labels any shipment "Shipped" regardless of real state (`:367`).
- **Legacy leak:** `GET /api/orders/:userId` is public and returns full order rows including name, phone and address for any user id (`routes/order.js:316-323`).
- No cancel, return, reorder, invoice or support action; the page header promises "Track, return, or buy things again" (`:105`).

### 1.8 Admin operations

`/admin` is guarded client-side by `ProtectedAdminRoute` (`App.js:42-57`) reading the user object from localStorage; server routes use `protect, adminOnly` (`middleware/authMiddleware.js`).

| Area | What exists | What is missing / wrong |
|---|---|---|
| Orders | List all (`GET /orders/all`, no pagination, `routes/order.js:81-88`); filter tabs; search by id/name/phone client-side; free status dropdown (`AdminDashboard.jsx:362-378` → `PUT /orders/:id`) | `PUT /orders/:id` passes the **whole request body** to `order.update()` (`routes/order.js:243,269`) — any column (amount, isPaid) can be changed, any status jump is allowed (Delivered → Processing), nothing is logged, cancelling does not refund or restock, customer is not notified. |
| Shipping | "Create Shipment" → `POST /shipping/create-order/:id`; "Sync Tracking" → `GET /shipping/track/:id` (`AdminDashboard.jsx:60-104`) | See 1.10. After shipping the response returns a raw order without `_id`, so the list row does not refresh (`AdminDashboard.jsx:69-74`). |
| Products | **Stock number only** (`PUT /products/:id`, `routes/productRoutes.js:42-69`) | No create/edit/delete product, no price or variant editing, no image upload. Catalogue changes require editing `data/products.js` and re-seeding. |
| Catalogue seed | `POST /admin/seed/basic-data` (find-or-create by slug/name, `routes/adminSeed.js`); CLI `seeder.js` **deletes all products, stores, cities** and re-inserts with new ids (`seeder.js:38-45`) | CLI seeder orphans every cart line and order item reference. |
| Stores / cities | Read-only public list (`routes/store.js`) | No admin CRUD. Seed data is placeholder: "Parosa-Rohtak: KB Trading Company" at a Bandra, Mumbai address; `goo.gl/maps/example…` links (`data/storeData.js:3-13`). **[verify in prod]** whether real data was entered by SQL. |
| Coupons | Table only | No admin UI or API. |
| Membership (organic atta) requests | Public form with optional GPS (`pages/organic.jsx:116`) → `POST /api/membership-requests` (`index.js:139-185`); admin list + accept/reject (`index.js:212-254`, `AdminDashboard.jsx:139-151`); public slot counter (`index.js:188-209`) | Not linked to a user; no notification on accept/reject; no rate limit; routes live inline in `index.js`. |
| Distributor requests | Browser → EmailJS with service/template/public key in source (`pages/Distributor.jsx:22-34`) | **Not stored in the DB and not visible in admin.** If the EmailJS quota or template breaks, leads are lost silently. |
| Customers | — | No customer list or order-by-customer view. |
| Refunds / returns | — | None. |
| Analytics | Client-side sums over all orders: revenue (counts unpaid and COD-undelivered orders), top 5 products by name (`AdminDashboard.jsx:154-184`) | No funnel, no events, no date ranges. |

### 1.9 Notifications (email / SMS / WhatsApp)

| Trigger | Channel | Exists? |
|---|---|---|
| Signup email OTP | Gmail SMTP via Nodemailer, sender `parosateams@gmail.com`, body `<h1>Your OTP is: …</h1>` | Yes (`routes/auth.js:157-162`) |
| Login OTP | WhatsApp Cloud API template | Coded, likely unconfigured (`routes/auth.js:63-79`) |
| Distributor enquiry to owner | EmailJS from browser | Yes (`pages/Distributor.jsx:22-34`) |
| Order placed / paid / shipped / out for delivery / delivered / cancelled / refunded | any | **None** |
| New-order alert to the owner | any | **None** — the owner has to keep the admin page open and press refresh. |
| SMS | any | **None** (no SMS provider in the codebase) |

### 1.10 Shipping-partner integration (`routes/shipping.js`)

**Partner: Shiprocket** (a multi-courier aggregator), API `apiv2.shiprocket.in/v1/external`.

What it does:

1. `getShiprocketToken()` logs in with email/password **on every call** (`:12-23`).
2. `POST /api/shipping/create-order/:id` (admin) builds an ad-hoc Shiprocket order from the order row and posts to `/orders/create/adhoc` (`:28-157`), then stores `shiprocketOrderId`, `shipment_id`, and — if present in the response — AWB, courier and tracking URL.
3. `GET /api/shipping/track/:id` (admin) calls `/courier/track/shipment/{id}` and copies whatever it can find onto the order (`:162-233`).

Problems:

| # | Problem | Reference |
|---|---|---|
| S1 | **Env-name mismatch, probably unconfigured.** Code reads `SR_EMAIL` / `SR_PASSWORD` (`:8-9`); the startup log checks `SHIPROCKET_EMAIL` (`index.js:63`); the docs say `SHIPROCKET_API_TOKEN` (`QUICK_REFERENCE.md:107`); none of these are in `.env`. **[verify in prod]** | — |
| S2 | **Every parcel is declared 0.5 kg, 10×10×10 cm** (`:97`). The catalogue goes up to 10 kg atta and 15 L oil. Shiprocket will bill weight discrepancies and couriers may refuse pickups. | — |
| S3 | **No AWB assignment or pickup request.** The ad-hoc create call normally returns only order and shipment ids; AWB comes from a separate "assign AWB" call and pickup from "generate pickup". Neither is called. | `:101-112` |
| S4 | **Order is marked "Shipped" as soon as a shipment id exists** (`:125-128`) — i.e. before a courier is assigned or the parcel leaves. The customer sees "Shipped" with no AWB. | — |
| S5 | **Status mapping bug:** any courier status containing "deliver" sets the order to Delivered (`:192-195`). "Out for Delivery" and "Undelivered" both match. | — |
| S6 | Tracking response is read as `data[shipmentId] || data` with top-level `awb_code` / `current_status` (`:178-185`); Shiprocket nests these under `tracking_data` / `shipment_track`. Sync probably updates nothing useful. **[verify against a real response]** | — |
| S7 | **No webhook, no polling job.** Tracking changes only when an admin clicks "Sync Tracking" on a row — and that button is hidden once an AWB or URL exists (`AdminDashboard.jsx:406`), so a shipped order can never progress to Delivered automatically. | — |
| S8 | `pickup_location: "Primary"` hard-coded (`:70`); name split on first space (`:73-74`); fallback email `customer@parosa.com` (`:80`, wrong domain); `sub_total` sends the grand total including shipping and COD fee (`:96`); SKU is the product id, not the variant (`:88`), so 100 g and 1 KG are the same SKU. | — |
| S9 | No serviceability check, no rate fetch, no label/manifest/invoice download, no cancel-shipment, no RTO/NDR handling, no return (reverse pickup). | — |
| S10 | Order has three overlapping id columns: `shiprocketShipmentId`, `shipmentId`, `shiprocketOrderId` (`models/Order.js:26-28`). | — |

### 1.11 Every place state lives

**Browser localStorage**

| Key | Written by | Read by | Notes |
|---|---|---|---|
| `parosa_user` | `AuthContext.js:44,66`, `Login.jsx:52` | AuthContext, OrderHistory, App (admin guard) | Full user row incl. role; trusted without server check |
| `parosa_token` | `AuthContext.js:45,67`, `Login.jsx:53` | OrderHistory, AdminDashboard | Non-expiring JWT |
| `parosa_guest_id` | `CartContext.js:25` | CartContext | Guest cart key |
| `userId` | **nobody** | `Checkout.jsx:87` | Always null → orders unlinked |
| `parosa_user_id` | `lib/cartUtils.js:9` (dead) | dead | Leftover |

**MySQL tables** (`sequelize.sync({alter:true})`, `freezeTableName`, singular names)

| Table | Holds | Smells |
|---|---|---|
| `User` | identity, password hash, `isAdmin` + `role`, OTP + expiry | OTP on user row; duplicate admin flags |
| `Product` | catalogue; `variants` JSON; `countInStock` | `name`/`title` duplicate; `image` LONGTEXT (invites base64); stock not per variant; base `price` unrelated to variants |
| `Cart` | `userId` STRING (guest id or user PK), `items` JSON | no FK; `guestId` unused; client-priced lines |
| `Order` | `userId` STRING (always null), `orderItems` JSON, `address` JSON, money as FLOAT, payment fields, shipping fields | no FK; `itemsPrice`/`subtotal` duplicate; `isPaid`/`paymentStatus` duplicate; `status`/`shippingStatus` overlap; three shipment id columns |
| `Coupon` | code, type, value, min order, active, expiry | expiry unused; no limits; no admin |
| `Store`, `City` | store finder | `lat`+`latitude`, `lng`+`longitude`, `zip`+`pincode` duplicated |
| `MembershipRequest` | organic-atta leads | fine; not linked to user |

**Hard-coded data files** — `data/products.js`, `data/storeData.js`, `data/cityData.js` are the real source of truth for catalogue and prices; the DB is a copy made by seeding. Changing a price means editing code, redeploying and re-seeding (the admin seed endpoint is find-or-create, so it will **not** update an existing product's price; the CLI seeder will, by wiping the table).

**Hard-coded business rules** — free-shipping threshold 399, shipping 60, COD fee 50 (three copies each); parcel weight/dimensions; pickup location; membership slot total default 100 (`index.js:190`).

**Third parties** — Razorpay (orders/payments; not mirrored in DB until after success), Shiprocket (shipments), EmailJS (distributor leads live only in an inbox), Gmail, Meta WhatsApp, OpenStreetMap Nominatim (called from the browser, `StoreFinder.jsx:75`), Firebase project `parosa-web` (config in source, unused).

### 1.12 Inconsistencies, dead code and duplicated sources of truth (checklist)

1. **Mongo leftovers on a MySQL app:** `utils/withMongoId.js` adds `_id` to every response and is used in 8 files; client keys everything on `_id`; `_id.slice(-6).toUpperCase()` on an integer id (`OrderHistory.jsx:150,293`, `AdminDashboard.jsx:331`); placeholder `64a7f...`; alert "Item added to MongoDB Cart!" (`lib/cartUtils.js:30`); `user.otp = undefined`; `resolveProductFromItem` accepts `productId || product || _id || id` (`routes/order.js:11`).
2. **Dead files:** `client/src/firebase.js`, `client/src/lib/cartUtils.js`, `server/Dockerfile` (Cloud Run leftover), CRA boilerplate; dead route `POST /payment/verify-payment`; dead `UPI_MANUAL` branch; unused `Cart.guestId`, `Order.itemsPrice`, `Order.taxPrice`, `Order.paymentResult` (stores a client-authored blob).
3. **Three id schemes for one person:** guest string, integer user PK as string, Firebase anonymous uid (dead).
4. **Three brand names:** Parosa (UI), Kesvi (repo, tailwind tokens `bg-kesvi-bg`, `App.js:67`), Dhayal Industries (Razorpay modal, policies).
5. **Field aliasing everywhere:** `name`/`title`, `orderItems`/`products`/`items`, `variant`/`weight`/`size` (`Cart.jsx:47`), `image`/`img`.
6. **Policy pages contain raw AI-chat artifacts** rendered to customers: literal `[cite_start]` and `[cite: 99]` strings (`pages/RefundPolicy.jsx:21-57`, `pages/ShippingPolicy.jsx:28,41`). The stated policy (1-day return window, ship within 6 days) is not enforced or reflected anywhere in the product.
7. **Docs vs code:** three different Shiprocket env names; admin creation by raw SQL.
8. **Error handling:** many routes return `res.status(500).json(err)` (raw Sequelize error objects, e.g. `routes/order.js:86,118`), and the global handler returns `err.message` (`index.js:260-266`).
9. **Unbounded lists:** products, orders, stores, membership requests all return entire tables.

---

## 2. GAP ANALYSIS vs. Amazon/Flipkart baseline

**Recommended login gate (the short answer):** browsing, search, product pages and the cart stay open to guests. **Login is required at the moment the customer presses "Proceed to Checkout"**, and for anything under "My Account" (orders, addresses, wishlist, reviews). Login is an inline phone-OTP step at the start of checkout, not a detour to a separate page, and it returns the customer to checkout with the guest cart merged. Reasons: (a) forcing login before browsing or add-to-cart measurably loses first-time buyers and gains nothing; (b) a verified phone at checkout is the minimum needed to tie orders to an account, send delivery updates, and make COD defensible; (c) with OTP login, "create account" and "log in" are the same two-field action, so the gate costs the buyer about 15 seconds; (d) guest checkout is precisely what created today's "enter your order ID" problem. The public "track by ID" form is retired; notification messages carry a signed deep link instead.

| # | Capability | Current state | Target | Priority |
|---|---|---|---|---|
| 1 | Account creation and auto profile on first login | User row created before verification; no profile; no `/me` | First successful OTP verify creates `users` row + empty profile in one step; name asked once at first checkout; `/account` page to edit name/email | **Must** |
| 2 | Login gate | None; checkout and order APIs are public | Guest: browse + cart. Login required: checkout, orders, addresses, wishlist, reviews. Server enforces with session middleware; client `RequireAuth` wrapper with return-to | **Must** |
| 3 | Session handling | Non-expiring JWT + user object in localStorage | Server-validated session (httpOnly cookie or short access + rotating refresh), `GET /me` on app load, logout everywhere | **Must** (security rebuild) |
| 4 | Saved addresses (multiple, default) | Typed fresh each order; stored only inside the order JSON | `addresses` table; add/edit/delete; default flag; last-used preselected; snapshot copied onto order | **Must** |
| 5 | Pincode serviceability and delivery estimate | None | Pincode check on product page and at address step via courier serviceability API (cached); show "Delivers by <date>"; block unserviceable pincodes; COD availability per pincode | **Must** (address step) / Should (product page) |
| 6 | Cart persistence and guest→user merge | Server cart keyed by guessable string; no merge; not cleared after order | `carts` + `cart_items` tables; guest cart by random token in httpOnly cookie; merge on login (sum quantities, cap at stock); cleared inside the order transaction | **Must** |
| 7 | Variants (pack sizes) as real SKUs | JSON array on product; cart identity ignores variant; one stock number per product | `product_variants` rows with SKU, weight, MRP, price, dimensions; cart/order lines reference `variant_id` | **Must** |
| 8 | Stock / inventory | Checked, never decremented; no reservation | Per-variant stock; decrement in the order transaction with row lock; release on cancel/payment expiry; low-stock alert; "Only N left"; out-of-stock per variant | **Must** |
| 9 | Pricing display: MRP, discount, GST | MRP strike-through + % off on card; no tax wording | "MRP ₹X (incl. of all taxes)", selling price, % off, unit price (₹/100 g) on product page; HSN + GST rate per variant; tax breakup on order summary and invoice | **Must** (incl. taxes wording, HSN/GST data) / Should (unit price) |
| 10 | Coupons | Validate only; expiry ignored; no limits; no admin | Expiry, start date, global and per-user limits, first-order-only, max discount cap; recorded in `coupon_redemptions` inside the order transaction; admin CRUD | **Should** (fix expiry check now = Must) |
| 11 | Checkout steps | One long page, COD default | Login → Address (saved/new + pincode check) → Order summary (items, delivery estimate, coupon, price breakup) → Payment → Confirmation. Prepaid as default selection | **Must** |
| 12 | Razorpay (UPI / cards / netbanking / wallets) | Works client-side only; replayable; no webhook | Server creates local order (`pending_payment`) + Razorpay order for the stored amount; verify signature **and** that `razorpay_order_id` belongs to that order and amount matches; webhook `payment.captured` / `order.paid` / `payment.failed` as source of truth; retry payment on same order | **Must** |
| 13 | COD rules | Default, flat ₹50, no limits, unauthenticated | Logged-in + verified phone only; min/max order value; pincode COD-serviceable; fee configurable; optional confirm step (WhatsApp/IVR) for first-time or high-value; block after N RTOs | **Must** (limits + login) / Should (confirmation, RTO block) |
| 14 | Order creation atomicity and idempotency | No transaction; double submit creates duplicates; paid order can be lost | Single DB transaction: order + items + stock decrement + coupon redemption + cart clear; `Idempotency-Key` header; unique index on Razorpay ids; webhook reconciles orphans | **Must** |
| 15 | Order states | Processing / Shipped / Delivered / Cancelled, free-form, plus separate free-text `shippingStatus` | State machine: `pending_payment → placed → confirmed → packed → shipped → out_for_delivery → delivered`; side exits `cancelled`, `payment_failed`, `rto`, `return_requested → returned → refunded`; allowed transitions enforced server-side; every change written to `order_status_history` | **Must** |
| 16 | My Orders list | Always empty for logged-in users | `/account/orders`: paginated, newest first, thumbnail, status chip, ETA/delivered date, quick actions | **Must** |
| 17 | Order detail with live tracking timeline (no ID entry) | External courier link or raw AWB | `/account/orders/:orderNumber`: in-page timeline fed from `shipment_events`; courier + AWB shown as info, never requested; address, items, price breakup, payment status, actions | **Must** |
| 18 | Guest "track by ID" | Public form with sequential ids | Removed. Notification links use a signed, expiring token that opens the order after login (or read-only status without PII) | **Must** |
| 19 | Cancel order | Admin dropdown only | Customer can cancel until `packed`; auto-refund if prepaid; restock; cancel Shiprocket order if created | **Must** |
| 20 | Return / replacement request | None | For food: "report an issue" within N days of delivery with photos (damaged / wrong / leaking); admin approves → refund or replacement; reverse pickup optional | **Should** |
| 21 | Refunds | None | Razorpay Refund API from admin and from auto-cancel; `refunds` table; webhook `refund.processed`; COD refunds via UPI/bank details captured | **Must** (prepaid cancel) / Should (COD) |
| 22 | GST invoice PDF | None | Sequential invoice number per financial year, seller GSTIN, FSSAI no., HSN, taxable value, CGST/SGST or IGST by ship-to state, PDF stored and downloadable from order detail; emailed on ship | **Should** (Must if the business is GST-registered and selling inter-state) |
| 23 | Notifications | None after login | Templated email + WhatsApp/SMS on: order placed, payment failed, shipped (with tracking link), out for delivery, delivered, cancelled, refund initiated/processed; owner alert on new order; `notifications` log with status | **Must** (placed, shipped, delivered, cancelled, owner alert) / Should (rest) |
| 24 | Reviews and ratings | None | Verified-purchase reviews (one per delivered order item), rating summary on product; admin moderation | **Later** |
| 25 | Wishlist | None | Simple `wishlist_items`; "notify me" on out-of-stock variants | **Later** |
| 26 | Search / filter / sort | Category chips; price sort on wrong field; dead search icon | Server search by name/keyword; sort by selling price of default variant; categories from DB; with ~11 products this is small | **Should** (fix sort and categories = Must) |
| 27 | Admin: order management | List + free status dropdown | Queue by state (To confirm / To pack / To ship / In transit / Issues), order detail with history, guarded transitions, notes, bulk actions, pagination, CSV export | **Must** |
| 28 | Admin: catalogue and inventory | Stock number only; prices in a code file | CRUD for products and variants, image upload to object storage, price/MRP edit, stock adjustments with reason, low-stock list | **Must** |
| 29 | Admin: shipment creation with auto AWB | Manual push; no AWB; hard-coded weight | One click "Ship": create Shiprocket order with real weight/dimensions → assign courier/AWB → request pickup → store label + manifest URLs; all automatic; tracking arrives by webhook | **Must** |
| 30 | Admin: refunds and returns | None | Refund button (full/partial) with reason; returns queue | **Must** (refund) / Should (returns) |
| 31 | Admin: customers | None | Customer list, order history per customer, COD/RTO flags | **Should** |
| 32 | Admin: coupons, stores, shipping rules | SQL only / hard-coded | CRUD screens; shipping fee, free-shipping threshold, COD fee and limits in a `settings` table | **Should** |
| 33 | Distributor and membership leads | EmailJS only / DB without follow-up | Both stored in DB, visible in admin, owner notified, status tracked | **Should** |
| 34 | Analytics events | None (Firebase measurement id unused) | GA4 e-commerce events: `view_item`, `add_to_cart`, `begin_checkout`, `add_shipping_info`, `add_payment_info`, `purchase`, `refund`; server-side `purchase` from the paid webhook; optional Meta pixel | **Should** |
| 35 | Audit log | None | `audit_log` for every admin mutation and state change | **Must** (for order/refund/stock actions) |
| 36 | Schema management | `sync({ alter: true })` on boot | Sequelize CLI migrations; sync removed | **Must** |
| 37 | Customer support entry | None | "Need help with this order" → WhatsApp deep link with order number prefilled | **Should** |
| 38 | Reorder / buy again | None | "Buy again" on delivered orders (staples are repeat purchases) | **Later** (cheap, high value once orders are linked) |

---

## 3. TARGET DATA MODEL

Conventions: plural snake_case tables; `BIGINT UNSIGNED` auto-increment PKs; real foreign keys; all money as integer **paise** (`INT UNSIGNED`); `created_at` / `updated_at` on every table; enums as `VARCHAR` validated in code (easier to migrate than MySQL ENUM); InnoDB, utf8mb4. Customer-facing identifiers are separate, non-sequential public codes (e.g. `PRS-250117-4K7Q`) so ids are not guessable.

### 3.1 Identity and sessions

**users** — one row per person
- `id` PK
- `phone` VARCHAR(15) UNIQUE NULL (E.164, `+91…`), `phone_verified_at`
- `email` VARCHAR(190) UNIQUE NULL, `email_verified_at`
- `name` VARCHAR(120) NULL
- `password_hash` NULL (only if email+password is kept)
- `role` VARCHAR(20) default `customer` (`customer` | `staff` | `admin`)
- `status` (`active` | `blocked`), `cod_blocked` BOOL, `rto_count` INT
- `last_login_at`, `marketing_opt_in` BOOL

**otp_challenges** — replaces `User.otp` / `User.otpExpires`
- `id`, `channel` (`sms` | `whatsapp` | `email`), `destination`, `purpose` (`login` | `verify_email` | `cod_confirm`)
- `code_hash`, `expires_at`, `attempts`, `max_attempts`, `consumed_at`, `ip`, `user_agent`
- index (`destination`, `purpose`, `created_at`) for throttling

**sessions** — server-side sessions / refresh tokens (shape to be finalised with the security rebuild)
- `id`, `user_id` FK, `token_hash` UNIQUE, `expires_at`, `revoked_at`, `ip`, `user_agent`, `last_seen_at`

**addresses**
- `id`, `user_id` FK
- `full_name`, `phone`, `line1`, `line2`, `landmark`, `city`, `state` (from a fixed list of states/UTs), `pincode` CHAR(6), `country` default `IN`
- `type` (`home` | `work` | `other`), `is_default` BOOL, `deleted_at` (soft delete so old orders still resolve)

### 3.2 Catalogue and stock

**categories** — `id`, `name`, `slug` UNIQUE, `sort_order`, `is_active`

**products** — the thing described on a product page
- `id`, `category_id` FK, `name`, `slug` UNIQUE, `tag`, `benefits`, `description`
- `hsn_code`, `gst_rate_bp` (basis points, e.g. 500 = 5%), `is_active`, `is_featured`
- regulatory fields useful for packaged food: `shelf_life_days`, `country_of_origin`, `fssai_license_no` (or site-wide setting)

**product_images** — `id`, `product_id` FK, `url`, `alt`, `sort_order` (replaces `image` LONGTEXT + `images` JSON)

**product_variants** — the purchasable SKU (pack size)
- `id`, `product_id` FK, `sku` UNIQUE (e.g. `TUR-500G`), `label` (`500 g`), `net_quantity_value` + `net_quantity_unit` (for unit price)
- `mrp_paise`, `price_paise`
- `weight_grams` (shipping weight incl. packaging), `length_cm`, `breadth_cm`, `height_cm`
- `is_default`, `is_active`, `sort_order`

**inventory** — one row per variant (kept separate so stock writes do not lock catalogue rows)
- `variant_id` PK/FK, `on_hand`, `reserved`, `low_stock_threshold`, `updated_at`

**inventory_movements** — append-only ledger
- `id`, `variant_id` FK, `delta`, `reason` (`order` | `cancel` | `return` | `adjustment` | `restock`), `ref_type`, `ref_id`, `actor_user_id`, `note`

### 3.3 Cart

**carts**
- `id`, `user_id` FK NULL UNIQUE (one active cart per user), `guest_token_hash` UNIQUE NULL, `coupon_code` NULL, `expires_at` (guest carts purged after ~30 days)

**cart_items**
- `id`, `cart_id` FK, `variant_id` FK, `quantity`
- UNIQUE (`cart_id`, `variant_id`) — fixes the variant-identity bug by construction
- No price, title or image columns: always joined live from the catalogue.

### 3.4 Orders, payments, shipping

**orders**
- `id`, `order_number` UNIQUE (public), `user_id` FK **NOT NULL**
- `status` (state machine, see 4.0), `placed_at`, `confirmed_at`, `packed_at`, `shipped_at`, `delivered_at`, `cancelled_at`, `cancel_reason`
- money: `items_subtotal_paise`, `discount_paise`, `shipping_fee_paise`, `cod_fee_paise`, `tax_total_paise` (included in prices), `grand_total_paise`
- `payment_method` (`prepaid` | `cod`), `payment_status` (`pending` | `paid` | `failed` | `cod_due` | `cod_collected` | `partially_refunded` | `refunded`)
- `coupon_id` FK NULL, `coupon_code` (snapshot)
- **shipping address snapshot** (columns, not FK-only): `ship_name`, `ship_phone`, `ship_line1`, `ship_line2`, `ship_landmark`, `ship_city`, `ship_state`, `ship_pincode`; `address_id` FK NULL kept for reference
- `billing_same_as_shipping`, optional `billing_gstin`
- `invoice_number` UNIQUE NULL, `invoice_url`, `invoiced_at`
- `idempotency_key` UNIQUE NULL, `customer_note`, `admin_note`
- `promised_delivery_date`

**order_items** — price snapshot; never recomputed
- `id`, `order_id` FK, `product_id` FK, `variant_id` FK
- snapshots: `product_name`, `variant_label`, `sku`, `image_url`, `hsn_code`, `gst_rate_bp`
- `quantity`, `unit_mrp_paise`, `unit_price_paise`, `line_discount_paise`, `line_taxable_paise`, `line_tax_paise`, `line_total_paise`
- `returned_quantity`, `refunded_paise`

**order_status_history** — `id`, `order_id` FK, `from_status`, `to_status`, `actor_type` (`customer` | `admin` | `system` | `courier` | `gateway`), `actor_user_id`, `note`, `created_at`

**payments** — one row per payment attempt
- `id`, `order_id` FK, `provider` (`razorpay` | `cod`), `provider_order_id` UNIQUE, `provider_payment_id` UNIQUE NULL
- `amount_paise`, `currency`, `status` (`created` | `authorized` | `captured` | `failed` | `refunded` | `partially_refunded`)
- `method` (`upi` | `card` | `netbanking` | `wallet` | `cod`), `error_code`, `error_description`, `captured_at`
- `raw` JSON (last gateway payload, for support)

**payment_webhook_events** — `id`, `provider`, `event_id` UNIQUE (dedupe), `event_type`, `payload` JSON, `processed_at`, `error`

**shipments** — an order can have more than one (reship, split)
- `id`, `order_id` FK, `provider` (`shiprocket`), `provider_order_id`, `provider_shipment_id` UNIQUE, `awb` UNIQUE NULL, `courier_name`, `courier_id`
- `status` (normalised: `created` | `awb_assigned` | `pickup_scheduled` | `picked_up` | `in_transit` | `out_for_delivery` | `delivered` | `undelivered` | `rto_initiated` | `rto_delivered` | `cancelled` | `lost`)
- `weight_grams`, `length_cm`, `breadth_cm`, `height_cm`, `label_url`, `manifest_url`, `tracking_url`
- `pickup_scheduled_at`, `shipped_at`, `expected_delivery_at`, `delivered_at`, `last_synced_at`
- `direction` (`forward` | `reverse`)

**shipment_events** — the tracking timeline the customer sees
- `id`, `shipment_id` FK, `status` (normalised), `raw_status`, `raw_status_code`, `location`, `description`, `occurred_at`, `source` (`webhook` | `poll` | `manual`)
- UNIQUE (`shipment_id`, `raw_status_code`, `occurred_at`) to make webhook + polling idempotent

**pincode_serviceability** (cache) — `pincode` PK, `serviceable`, `cod_available`, `min_days`, `max_days`, `checked_at`

### 3.5 Promotions

**coupons** — `id`, `code` UNIQUE, `type` (`percent` | `flat` | `free_shipping`), `value`, `max_discount_paise`, `min_order_paise`, `starts_at`, `expires_at`, `usage_limit_total`, `usage_limit_per_user`, `first_order_only`, `is_active`, `used_count`

**coupon_redemptions** — `id`, `coupon_id` FK, `user_id` FK, `order_id` FK UNIQUE, `discount_paise`, `status` (`applied` | `reversed`)

### 3.6 After-sales

**return_requests** — `id`, `order_id` FK, `user_id` FK, `type` (`return` | `replacement` | `issue`), `reason_code`, `description`, `status` (`requested` | `approved` | `rejected` | `pickup_scheduled` | `received` | `closed`), `resolution` (`refund` | `replacement` | `none`), `reverse_shipment_id` FK NULL, `decided_by`, `decided_at`

**return_items** — `id`, `return_request_id` FK, `order_item_id` FK, `quantity`

**return_attachments** — `id`, `return_request_id` FK, `url`

**refunds** — `id`, `order_id` FK, `payment_id` FK NULL, `return_request_id` FK NULL, `amount_paise`, `reason`, `method` (`gateway` | `upi` | `bank`), `provider_refund_id` UNIQUE NULL, `status` (`initiated` | `processed` | `failed`), `initiated_by`, `processed_at`

### 3.7 Operations

**notifications** — `id`, `user_id` FK NULL, `order_id` FK NULL, `channel`, `template`, `destination`, `status` (`queued` | `sent` | `delivered` | `failed`), `provider_message_id`, `error`, `sent_at`

**audit_log** — `id`, `actor_user_id`, `actor_role`, `action` (e.g. `order.status_change`, `refund.create`, `inventory.adjust`, `product.update`), `entity_type`, `entity_id`, `before` JSON, `after` JSON, `ip`, `created_at`

**settings** — `key` PK, `value` JSON (shipping fee, free-shipping threshold, COD fee/min/max, cancel window, return window, seller GSTIN, FSSAI no., pickup location name, membership slots)

**stores**, **cities**, **membership_requests**, **distributor_leads** (new: `name`, `firm_name`, `gstin`, `phone`, `address`, `interest`, `status`, `note`)

Later: **reviews** (`user_id`, `product_id`, `order_item_id` UNIQUE, `rating`, `title`, `body`, `status`), **wishlist_items** (`user_id`, `variant_id` UNIQUE pair).

### 3.8 Relations (summary)

```
users 1─* addresses          users 1─1 carts 1─* cart_items *─1 product_variants
users 1─* sessions           categories 1─* products 1─* product_variants 1─1 inventory
users 1─* orders 1─* order_items *─1 product_variants
orders 1─* payments 1─* refunds
orders 1─* shipments 1─* shipment_events
orders 1─* order_status_history
orders 1─* return_requests 1─* return_items *─1 order_items
coupons 1─* coupon_redemptions *─1 orders
```

### 3.9 Migration from the current schema

Replace `sequelize.sync({ alter: true })` (`db.js:19`) with **Sequelize CLI migrations** (`migrations/`, `SequelizeMeta` table, `npx sequelize-cli db:migrate` in the deploy step). `sync({alter})` in production silently rewrites columns on every boot, cannot rename (it drops and adds), cannot backfill, and is known to pile up duplicate indexes on `unique: true` columns in MySQL until the 64-index limit breaks the table. First migration is a **baseline** that matches today's tables exactly, so production can be adopted without change; everything else is incremental. Take a full `mysqldump` before the first run.

| Current | Action | Target |
|---|---|---|
| `User` | **Rename + alter** | `users`. Keep `id`, `name`, `email`, `phone` (normalise to E.164; current values are `91XXXXXXXXXX` without `+`, `routes/auth.js:47`). `password` → `password_hash`. `isEmailVerified`/`isPhoneVerified` → `*_verified_at`. Collapse `isAdmin` + `role` → `role`. **Drop** `otp`, `otpExpires`. Delete unverified shell rows (no verified phone/email and no orders). **Audit every row with admin rights** — because of A1, unexpected admins may exist. |
| `Product` | **Rename + split** | `products` (keep `id`, `name`, `slug`, `tag`, `benefits`, `description`, `isFeatured`; `category` string → `category_id`). **Drop** `title`, `price`, `originalPrice`, `countInStock`, `variants`, `images`, `image` after backfill into `product_variants`, `inventory`, `product_images`. |
| `Product.variants` JSON | **Explode** | one `product_variants` row per element: `weight` → `label`, `price` → `price_paise` ×100, `originalPrice` → `mrp_paise` ×100; generate SKU; owner supplies real `weight_grams` and dimensions (11 products / ~27 SKUs — a one-sheet task). |
| `Product.countInStock` | **Owner input** | Cannot be split automatically across pack sizes; owner provides per-SKU counts at cut-over. |
| `Cart` | **Drop, do not migrate** | New `carts` / `cart_items`. Existing rows are client-priced, variant-ambiguous and mostly orphaned guest carts. |
| `Order` | **Rename + normalise** | `orders`: keep `id`; generate `order_number`; `amount` → `grand_total_paise`, `subtotal` → `items_subtotal_paise`, `shippingFee`, `discount` ×100; `couponCode` kept as snapshot; `address` JSON → `ship_*` columns; map `status` (`Processing` → `confirmed`, `Shipped` → `shipped`, `Delivered` → `delivered`, `Cancelled` → `cancelled`, `Pending Verification` → `placed`). **Drop** `itemsPrice`, `taxPrice`, `isPaid`, `paymentResult`, `shippingStatus`, `shipmentId` and the Shiprocket/Razorpay columns after they are moved. |
| `Order.orderItems` JSON | **Explode** | `order_items` with snapshot columns; resolve `variant_id` by (`productId`, `variant` label) where possible, else leave NULL with snapshots intact. |
| `Order.razorpay*`, `isPaid`, `paidAt` | **Move** | one `payments` row per historical order (`cod` rows for COD). |
| `Order.shiprocket*`, `awbCode`, `courierName`, `trackingUrl`, `expectedDeliveryDate`, `shippedAt`, `deliveredAt` | **Move** | one `shipments` row per shipped order. |
| `Order.userId` (always NULL) | **Backfill** | Match `address.phone` (normalised) to `users.phone`; where no user exists, create a user with that phone, **unverified**. The orders appear in "My Orders" automatically the first time that customer logs in with OTP on the same number. This retroactively fixes history for existing customers. `user_id` becomes NOT NULL after backfill. |
| `Coupon` | **Rename + extend** | `coupons`; `discountType`/`discountValue`/`minOrderValue` renamed; add limits and dates. |
| `Store`, `City` | **Rename + dedupe** | `stores`, `cities`; keep `lat`/`lng` and `pincode`; **drop** `latitude`, `longitude`, `zip`. Replace placeholder rows with real stores. |
| `MembershipRequest` | **Rename** | `membership_requests`; optional `user_id`. |
| `data/products.js`, `storeData.js`, `cityData.js`, `seeder.js`, `routes/adminSeed.js` | **Demote** | Become a dev-only seed (`seeders/`); production catalogue is edited in admin. `seeder.js` destructive mode removed. |
| `utils/withMongoId.js` | **Delete** | API returns `id`; client switches `_id` → `id` (single sweep). |
| Firebase project, `firebase.js`, `lib/cartUtils.js` | **Delete** | unless the owner picks Firebase Phone Auth in section 5. |

Table renames can keep the API alive during transition by setting `tableName` on the models first, then renaming in a migration.

---

## 4. TARGET FLOWS

### 4.0 Order state machine

```
                     (prepaid)                         (admin/auto)      (admin)       (courier)        (courier)            (courier)
cart ──place──► pending_payment ──payment captured──► placed ──────► confirmed ──► packed ──► shipped ──► out_for_delivery ──► delivered
                     │   ▲                               ▲                                        │                │               │
                     │   └── retry payment               │ (COD skips pending_payment)            ├─► undelivered ─┘               └─► return_requested ─► returned ─► refunded
                     └─ 30 min no payment ─► payment_failed/expired (stock released)              └─► rto ─► rto_received (restock; refund if prepaid)

cancel allowed by customer: pending_payment, placed, confirmed      cancel by admin: any state before shipped
cancelled (prepaid) ─► refund initiated ─► refunded
```

Rules: transitions are enforced in one server module (`services/orderStateMachine.js`); every transition writes `order_status_history`, fires a notification, and (for admin actions) writes `audit_log`. Courier-driven states are set only by the shipment event processor, never by an admin dropdown (admin has an explicit "override" action that is logged).

### 4.1 First-time buyer

1. Browses as guest. A `cart_token` httpOnly cookie is issued on first add-to-cart; lines are stored in `carts`/`cart_items` by `variant_id`.
2. Product page: picks pack size, enters pincode → "Delivers by Thu, 23 Jan · COD available".
3. Cart → **Proceed to Checkout**.
4. **Step 1 – Login:** enters mobile number → OTP sent → enters OTP. Server verifies, **creates the `users` row and session**, merges the guest cart into the user cart, deletes the guest cart. If historical orders exist for that phone they are already linked (3.9).
5. **Step 2 – Address:** no saved address, so the form opens: name (prefills `users.name` if blank), phone (prefilled with the verified number), pincode first (auto-fills city and state, checks serviceability), house/street, landmark, type. Saved as default.
6. **Step 3 – Order summary:** items re-priced from the DB, stock re-checked (lines adjusted with a visible message if stock changed), delivery estimate, coupon box, price breakup (MRP total, discount, coupon, shipping, COD fee if any, total "incl. of all taxes").
7. **Step 4 – Payment:** UPI / Card / Netbanking / Wallet (Razorpay) or COD (if eligible). Press **Pay ₹X**.
8. Client calls `POST /checkout/place-order` with `Idempotency-Key`. Server, in one transaction: locks inventory rows, validates, creates `orders` (`pending_payment`) + `order_items`, reserves stock, records coupon redemption, creates the Razorpay order for exactly `grand_total_paise`, stores `payments` row. Returns `order_number` + Razorpay order id.
9. Razorpay Checkout opens. On success the client posts the signature to `POST /payments/razorpay/verify`; server checks signature, that the Razorpay order id belongs to this order and the amount matches, then marks `payments.captured`, order → `placed`, clears the cart. **Independently**, the Razorpay webhook does the same thing idempotently, so a closed tab cannot lose the order.
10. **Confirmation page** `/order/PRS-…/confirmed` fetches the real order: items, total, address, promised date, "View order" button. Email + WhatsApp/SMS "Order placed" go out; the owner gets a new-order alert.

### 4.2 Returning buyer

1. Already logged in (session cookie) → cart is the server cart, same on phone and laptop.
2. Proceed to Checkout → Step 1 skipped → Step 2 shows saved addresses with the default preselected ("Deliver here") → Summary → Payment. Three taps for a repeat order.
3. From **My Orders**, "Buy again" refills the cart with the same variants (stock permitting).

### 4.3 Payment failure / retry

1. Razorpay reports failure or the customer closes the modal → order stays `pending_payment`; stock stays reserved for 30 minutes.
2. Checkout shows "Payment didn't go through. No money was deducted, or it will be auto-reversed by your bank." with **Retry payment** and **Switch to COD** (if eligible).
3. Retry → `POST /orders/:orderNumber/pay` creates a new Razorpay order (new `payments` row) for the same local order. No duplicate order.
4. The same order appears in My Orders as "Payment pending" with a **Complete payment** button.
5. A scheduled job expires `pending_payment` orders after 30 minutes: status `payment_failed`, stock released, coupon redemption reversed.
6. Late success (webhook `payment.captured` arrives after expiry): if stock is still available, revive to `placed`; otherwise auto-refund and notify.
7. `payment.failed` webhook records `error_code`/`error_description` for support.

### 4.4 COD

1. COD option is shown only if: user logged in with verified phone, pincode COD-serviceable, order total within `cod_min`–`cod_max`, `users.cod_blocked` false. Otherwise it is listed greyed with the reason.
2. Place order → transaction as in 4.1 step 8 but status goes straight to `placed`, `payment_status = cod_due`, a `payments` row with `provider = cod`.
3. (Recommended for first-time COD or totals above a threshold) status `placed` → WhatsApp "Reply YES to confirm" or admin phone call → `confirmed`. Unconfirmed after 24 h → auto-cancel.
4. On courier "delivered" event → `payment_status = cod_collected`. On RTO → restock, `rto_count++`; at N RTOs set `cod_blocked`.
5. COD fee is a line in the price breakup and non-refundable per current policy text (owner to confirm).

### 4.5 Order tracking (customer never types an ID)

1. Admin presses **Ship** (4.7). Server stores `shipments` with AWB and courier.
2. **Shiprocket webhook** (configured once in the Shiprocket panel, pointing to `POST /webhooks/shiprocket` with a shared secret header) posts every scan. Handler: authenticate → find shipment by AWB → insert `shipment_events` (deduped) → map raw status to normalised status with an explicit lookup table (no substring matching) → advance shipment and order state → queue notification.
3. **Polling fallback:** a scheduled job every 2–4 hours calls Shiprocket track-by-AWB for every shipment not in a terminal state and feeds the same processor. Covers missed webhooks.
4. Customer opens **My Orders** (navbar → account). Each card shows status and "Arriving Thu, 23 Jan". Tapping opens the order detail with a vertical timeline: Ordered → Confirmed → Packed → Shipped (courier, AWB as plain info, "Picked up from Jodhpur") → In transit (each scan with city and time) → Out for delivery → Delivered.
5. Notification messages link to `/account/orders/PRS-…`. If not logged in, the customer logs in with OTP and lands on that order. Optional: a signed 7-day token in the link shows a read-only status page with no address or phone.
6. Exceptions: `undelivered` shows "Delivery attempted — courier will retry" with a support button; `rto` shows "Returning to seller" and, for prepaid, refund status.

### 4.6 Cancellation and refund

**Customer cancel (before packing)**
1. Order detail → **Cancel order** (visible in `pending_payment`, `placed`, `confirmed`) → choose reason → confirm.
2. Server transaction: order → `cancelled`, stock released via `inventory_movements`, coupon redemption reversed.
3. If a Shiprocket order already exists (unlikely before `packed`), cancel it via API.
4. Prepaid: create `refunds` row and call Razorpay Refund API for the captured amount; order `payment_status` → `refunded` when webhook `refund.processed` arrives. Customer sees "Refund of ₹X initiated to your original payment method · 5–7 working days" with the refund reference.
5. Notifications: cancelled, refund initiated, refund processed.

**After packing/shipping:** customer sees "Request cancellation" → goes to admin queue; admin attempts courier cancel/RTO; refund on `rto_received`.

**Issue / return after delivery (food-appropriate)**
1. Order detail → **Report a problem** (within the return window) → select items, reason (damaged, leaking, wrong item, expired/near expiry, quality), photos required.
2. Admin reviews → approves refund (full/partial) or replacement (creates a zero-value child order), or rejects with a note. Reverse pickup only if the owner wants the goods back.
3. COD refunds: customer supplies UPI id; admin marks paid with reference.

### 4.7 Admin fulfilment

1. New order → owner alert (WhatsApp/email) → appears in **To confirm** (COD) or **To pack** (prepaid).
2. **Confirm** (COD) → `confirmed`.
3. **Pack:** admin opens order, sees pick list (SKU, qty), presses **Mark packed** → `packed`. Package weight and box size default to the sum of variant weights plus a box preset; editable.
4. **Ship** (one button) → server: Shiprocket create order (real weight/dimensions, variant SKUs, taxable sub-total) → assign AWB (recommended courier or admin-chosen from the rate list) → request pickup → fetch label + manifest → save `shipments` → order stays `packed` with "Pickup scheduled" until the first courier scan moves it to `shipped`.
5. Print label (and GST invoice PDF) from the order row; hand over at pickup.
6. From here the webhook/poller drives status. Admin dashboard queues: **In transit**, **Delivery issues** (undelivered / NDR), **RTO**, **Cancellation requests**, **Returns**.
7. Delivered → COD marked collected; invoice already issued at ship time.
8. Every admin action is in `audit_log`; the order detail shows the full history.

### 4.8 API endpoint list (target)

Auth legend: **P** public · **G** guest cart cookie or user · **U** logged-in user · **A** admin/staff · **S** signed webhook. All under `/api/v1`. Exact auth transport (cookie vs bearer) follows the security rebuild.

**Auth and account**

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/auth/otp/request` | P | Send login OTP to phone (throttled) |
| POST | `/auth/otp/verify` | P | Verify OTP; create user on first login; start session; merge guest cart |
| POST | `/auth/logout` | U | End session |
| GET | `/me` | U | Current user + role |
| PATCH | `/me` | U | Update name, email (email change triggers verification) |
| GET | `/me/addresses` | U | List addresses |
| POST | `/me/addresses` | U | Add address |
| PATCH | `/me/addresses/:id` | U | Edit |
| DELETE | `/me/addresses/:id` | U | Soft delete |
| POST | `/me/addresses/:id/default` | U | Set default |

**Catalogue**

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/categories` | P | Category list |
| GET | `/products?category=&q=&sort=&page=` | P | List with default-variant price, stock flag |
| GET | `/products/:slug` | P | Product with variants, images, stock per variant |
| GET | `/serviceability?pincode=&variantId=` | P | Serviceable?, COD?, estimated delivery date |

**Cart**

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/cart` | G | Current cart, live prices, stock warnings, totals |
| POST | `/cart/items` | G | Add `{variantId, quantity}` |
| PATCH | `/cart/items/:itemId` | G | Set quantity |
| DELETE | `/cart/items/:itemId` | G | Remove |
| POST | `/cart/coupon` | U | Apply coupon (validated against user) |
| DELETE | `/cart/coupon` | U | Remove coupon |

**Checkout, orders, payments**

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/checkout/quote` | U | `{addressId, paymentMethod}` → authoritative price breakup, delivery estimate, COD eligibility |
| POST | `/checkout/place-order` | U | Idempotent; creates order (+ Razorpay order if prepaid) in one transaction |
| POST | `/payments/razorpay/verify` | U | Verify signature, order binding, amount |
| POST | `/orders/:orderNumber/pay` | U | Retry payment for a `pending_payment` order |
| GET | `/orders?page=` | U | My Orders |
| GET | `/orders/:orderNumber` | U (owner) | Order detail incl. items, payments, shipments, timeline |
| POST | `/orders/:orderNumber/cancel` | U (owner) | Cancel (state-checked) |
| POST | `/orders/:orderNumber/issues` | U (owner) | Report problem / return request (multipart photos) |
| GET | `/orders/:orderNumber/invoice` | U (owner) | Invoice PDF |
| POST | `/orders/:orderNumber/reorder` | U (owner) | Add items back to cart |

**Webhooks**

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/webhooks/razorpay` | S | `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, `refund.failed` |
| POST | `/webhooks/shiprocket` | S | Tracking scans → `shipment_events` |

**Public forms**

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/stores`, `/stores/cities` | P | Store finder |
| POST | `/membership-requests` | P (throttled) | Organic atta request |
| GET | `/membership-requests/stats` | P | Slot counter |
| POST | `/distributor-leads` | P (throttled) | Distributor enquiry (stored + emailed) |

**Admin**

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/admin/orders?status=&q=&from=&to=&page=` | A | Order queues |
| GET | `/admin/orders/:id` | A | Detail + history |
| POST | `/admin/orders/:id/transition` | A | `{to, note}` guarded state change (confirm, pack, cancel, override) |
| POST | `/admin/orders/:id/ship` | A | Create shipment → AWB → pickup → label |
| POST | `/admin/shipments/:id/sync` | A | Force tracking refresh |
| POST | `/admin/shipments/:id/cancel` | A | Cancel shipment |
| POST | `/admin/orders/:id/refunds` | A | `{amount, reason}` |
| GET | `/admin/returns`, PATCH `/admin/returns/:id` | A | Returns queue, approve/reject |
| GET/POST/PATCH/DELETE | `/admin/products`, `/admin/products/:id/variants` | A | Catalogue CRUD |
| POST | `/admin/uploads` | A | Image upload |
| GET | `/admin/inventory`, POST `/admin/inventory/:variantId/adjust` | A | Stock list, adjustment with reason |
| GET/POST/PATCH | `/admin/coupons` | A | Coupon CRUD |
| GET | `/admin/customers`, `/admin/customers/:id` | A | Customer list and history |
| GET/PATCH | `/admin/settings` | A | Shipping/COD/return rules |
| GET/POST/PATCH/DELETE | `/admin/stores` | A | Store finder data |
| GET/PATCH | `/admin/membership-requests`, `/admin/distributor-leads` | A | Leads |
| GET | `/admin/reports/summary?from=&to=` | A | Revenue (paid/delivered only), orders, AOV, top SKUs |
| GET | `/admin/audit-log` | A | Audit trail |

**Removed:** `GET /debug/products`, `GET /orders/:userId`, `POST /orders/track`, `POST /orders/create`, `POST /payment/create-order`, `POST /payment/verify-payment`, `/cart/:userId`, `/cart/add|update|remove`, `/admin/seed/basic-data` (dev only), `/auth/register|verify-email|login-email|send-mobile-otp|verify-mobile-otp` (replaced).

---

## 5. DECISIONS THE OWNER MUST MAKE

Each has a recommendation; none should be defaulted silently.

### D1. Login method

| Option | Customer experience | Cost and setup | Notes |
|---|---|---|---|
| **Phone OTP by SMS** (MSG91, 2Factor, Twilio Verify, etc.) | The Indian D2C norm; number is needed for delivery anyway; no password | Per-SMS charge (typically well under ₹1 per OTP; get a current quote). **DLT registration is mandatory in India**: register the business as a Principal Entity on an operator DLT portal, register a sender header (e.g. `PAROSA`) and the exact OTP template; allow roughly a week and a one-time fee. | Most reliable delivery; OTP abuse must be throttled because each send costs money |
| **Phone OTP by WhatsApp** (already half-built, `routes/auth.js:63-79`) | Familiar; no DLT | Needs Meta Business verification, a WhatsApp Business API number and an approved *authentication* template; charged per message by Meta | Fails for customers without WhatsApp on that number; good as primary with SMS fallback, and reusable for order updates |
| **Email + password** (currently the only working one) | Weakest for this audience; forgotten passwords; needs reset flow | Free apart from a proper transactional email sender | Keep at most as a secondary option |
| **Google sign-in** | One tap for Gmail users | Free | Does not give a verified phone; phone still has to be collected and verified for COD and delivery |
| **Firebase Phone Auth** | Same as SMS OTP | Pay-per-verification beyond a small free tier; no DLT work for you | Fastest to launch, but adds a second identity system and vendor lock-in |

**Recommendation:** phone OTP as the single primary method, built behind a small provider interface (`sendOtp(channel, phone, code)`). Start with whichever channel the owner can get approved first (WhatsApp if Meta verification is already done **[owner to confirm]**, otherwise SMS via MSG91 with DLT), add the other as fallback. Email is collected optionally for invoices. Admin login: email + password + second factor, separate from customer login.

### D2. Courier / aggregator

`routes/shipping.js` already targets **Shiprocket**. Questions: Is there an active Shiprocket account, with which pickup-location nickname, and is the wallet funded? **[owner to confirm]** Recommendation: stay with Shiprocket (multi-courier, COD remittance, tracking webhooks, NDR panel) and finish the integration properly. Decide: auto-select the recommended courier vs choose per order; who packs and at what cut-off time; box presets and real packed weights per SKU (needed before go-live).

### D3. COD

Yes or no; if yes: minimum and maximum order value (suggest ₹199–₹3,000 to start), fee (currently ₹50) and whether it is waived above a threshold, whether heavy items (10 kg atta, 15 L oil) are COD-eligible at all, confirmation step for first-time COD buyers, and the RTO count that blocks COD for a customer. Prepaid should be the default selection, optionally with a small prepaid discount.

### D4. Shipping charges

Keep the flat ₹60 / free above ₹399 rule, or move to weight slabs? With 5–15 kg products a flat free-shipping threshold of ₹399 can lose money on every atta or oil order. Minimum recommendation: weight-slab table in `settings`, free-shipping threshold applied only up to a weight limit.

### D5. Cancellation, return and refund policy

The published policy (cancel within 1 day; report damage within 1 day; refund in 3 days) is generic template text with AI citation artifacts in it. Decide and rewrite: cancel-until state (recommend "until packed"), issue-reporting window after delivery (recommend 48–72 h with photos), which categories are non-returnable (opened food), refund vs replacement, who pays return shipping, refund timeline (Razorpay refunds typically reach the customer in 5–7 working days — "3 days" is hard to guarantee), COD refund method.

### D6. GST invoicing

Is the selling entity GST-registered, under which legal name (Dhayal Industries? Parosa?), and what are the GSTIN and FSSAI licence number? What are the HSN codes and GST rates per product (branded pre-packaged atta, spices and edible oil are generally in the 5% slab, but this must come from the owner's CA, not from code)? Are listed prices inclusive of GST (assumed yes)? Invoice numbering format and financial-year reset? Does the owner want B2B invoices with the buyer's GSTIN? If Shiprocket invoices are used today, decide whether the app's invoice replaces them.

### D7. Firebase: keep or remove

Today Firebase does nothing (dead file, anonymous auth never runs). Options: (a) **remove entirely** — recommended; (b) keep the project only for Google Analytics 4 (the measurement id exists); (c) adopt Firebase Phone Auth as the OTP provider (see D1). Do not keep Firestore as a second cart store under any option.

### D8. Brand and legal name

One customer-facing brand (Parosa) with the legal entity shown where required (Razorpay modal, invoice, policies, footer). Fix "Dhayal Industries" in the payment modal label, `customer@parosa.com`, `kesvi` tokens.

### D9. Catalogue ownership

Who maintains prices and stock, and how often? Confirms the need for the admin catalogue module. Also: should "Graded Wheat" and "Animal Feed" categories exist, and are the 5 L / 15 L oil products separate products or variants of one?

### D10. Notifications

Channels per event (WhatsApp vs SMS vs email), sender identities (a domain email such as `orders@parosa.co.in` instead of a Gmail account), template wording and languages (English/Hindi). WhatsApp utility templates and DLT SMS templates each need approval — submit early.

### D11. Existing data

Is there real order and customer data in production worth migrating (how many orders)? If only test data exists, a clean cut-over is much cheaper than the migration in 3.9. Also confirm the historical-order backfill by phone number is acceptable.

### D12. Hosting constraints

Can the Hostinger plan run scheduled jobs (payment expiry, tracking poll, notification retries) and receive webhooks reliably, and is there object storage for images, invoices and return photos? If not, decide on a cron hitting protected endpoints, or a move to a small VPS.

---

## 6. PHASED BUILD PLAN

Dependencies on the **security rebuild of auth** (owned by the security workstream) are flagged **[SEC]**. The plan assumes that workstream delivers: secret rotation and removal from git, a session mechanism (`requireAuth` / `requireAdmin` middleware exposing `req.user`), OTP service with throttling, input validation and rate-limit middleware, and removal of the mass-assignment and public debug routes. Product milestones M2 onward must not start on top of the current auth.

```
M0 Stop-the-bleed ──► M1 Schema + migrations ──► M2 Accounts [SEC] ──► M3 Cart ──► M4 Checkout + payments ──► M5 My Orders
                                   │                                                        │                      │
                                   └────────────────► M6 Admin catalogue + inventory ───────┘                      │
                                                                                            M7 Fulfilment + tracking ◄┘
                                                                                                    │
                                                                    M8 Cancel/refund/returns ◄──────┤
                                                                    M9 Notifications (starts in M4, completes here)
                                                                    M10 GST invoice
                                                                    M11 Analytics, search, polish
                                                                    M12 Later: reviews, wishlist, reorder
```

### M0 — Stop-the-bleed hotfixes (days; no schema change)

Purpose: make the current site not actively lose orders or money while the rebuild proceeds. Coordinate with **[SEC]** hotfixes.

- Files: `client/src/pages/Checkout.jsx`, `Home.jsx`, `shop.jsx` (use one API helper; remove `'/api/...'` literals); `routes/order.js` (remove `GET /:userId`; check coupon `expiresAt`; bind Razorpay order to amount by fetching the Razorpay order server-side and comparing `amount` before accepting); `routes/shipping.js` (fix `includes('deliver')`; stop setting `Shipped` without an AWB); `index.js` (remove `/debug/products`); `pages/RefundPolicy.jsx`, `ShippingPolicy.jsx` (strip `[cite…]` artifacts); `components/Navbar.jsx:89` (null-safe name); `Checkout.jsx` (send the logged-in user's token and let the server set `userId` from it; call `clearCart`).
- Acceptance:
  - Home, Shop, coupon, COD order and online order all succeed against one `REACT_APP_API_URL` value.
  - An order placed while logged in appears under My Orders for that user.
  - Submitting a signature from a ₹38 payment with a larger cart is rejected.
  - An expired coupon is rejected.
  - "Out for Delivery" from the courier does not mark an order Delivered.
  - No `[cite` strings render anywhere.

### M1 — Schema foundation and migrations

- Depends on: nothing (can run in parallel with **[SEC]**).
- Files: new `migrations/`, `seeders/`, `.sequelizerc`, `config/database.js`; `db.js` (remove `sync`); all `models/*` rewritten with associations in `models/index.js`; delete `utils/withMongoId.js` usage progressively; new `services/money.js` (paise helpers).
- Work: baseline migration; then users/addresses/otp/sessions, catalogue split (categories, products, variants, images, inventory, movements), carts, orders family, payments, shipments, coupons, settings, audit_log, notifications; data migrations per 3.9 including historical order backfill by phone; owner-supplied SKU sheet (weights, dimensions, stock, HSN, GST).
- Acceptance:
  - Fresh database builds from `db:migrate` alone; app boots with no `sync` call.
  - Migrating a copy of production preserves order count and per-order totals (script prints a reconciliation: sum of old `amount` = sum of new `grand_total_paise`/100).
  - Every `order_items` row has snapshot name, label, price.
  - Foreign keys exist for every relation in 3.8.
  - `down` migrations run cleanly on staging.

### M2 — Accounts, login gate, addresses **[SEC — hard dependency]**

- Depends on: M1; security auth rebuild.
- Files: `routes/auth.js` (replaced), new `routes/me.js`, `routes/addresses.js`, `services/otp/*` (provider interface + chosen provider), `middleware/authMiddleware.js` (replaced by security module); client `context/AuthContext.js` (server-validated `/me`), new `components/RequireAuth.jsx`, `pages/Login.jsx` (phone-first, single flow), new `pages/account/Profile.jsx`, `Addresses.jsx`; `App.js` (guards on `/checkout`, `/account/*`); `components/Navbar.jsx` (account menu); delete `firebase.js`, `lib/cartUtils.js`.
- Acceptance:
  - New phone number → OTP → lands logged in with a `users` row created exactly once; no row is created by merely requesting an OTP.
  - Returning number logs into the same account; historical orders for that phone are visible.
  - Opening `/checkout` or `/account/orders` logged out redirects to login and returns to the original page after OTP.
  - Clearing localStorage does not grant or fake a session; `/me` is the only source of the user object.
  - A customer can add, edit, delete, and set a default address; another user's address id returns 404.
  - 6th OTP request in 10 minutes for one number is refused; 6th wrong code invalidates the challenge.

### M3 — Cart rebuild

- Depends on: M1 (variants), M2 (merge on login).
- Files: `routes/cart.js` (rewritten), new `services/cartService.js`; client `context/CartContext.js`, `pages/Cart.jsx`, `components/ProductCard.jsx`, `pages/ProductDetails.jsx` (send `variantId`; variant picker shows per-variant price and stock).
- Acceptance:
  - Adding 100 g and 1 KG of the same product yields two lines with correct prices.
  - Cart totals are computed server-side; tampering with the request cannot change a price.
  - Guest adds 2 items, logs in with an account that has 1 different item → cart has 3 lines; same variant in both → quantities summed and capped at stock.
  - Cart is identical on a second device after login.
  - Quantity cannot exceed available stock; out-of-stock variant cannot be added.
  - No endpoint accepts a user or cart id in the URL.

### M4 — Checkout, order creation, payments

- Depends on: M2, M3; Razorpay keys rotated **[SEC]**; decisions D3, D4.
- Files: new `routes/checkout.js`, `routes/payments.js`, `routes/webhooks/razorpay.js`, `services/pricingService.js` (single source for shipping/COD/coupon/tax maths), `services/orderService.js`, `services/orderStateMachine.js`, `services/serviceability.js`, `jobs/expirePendingPayments.js`; client `pages/checkout/*` (Address, Summary, Payment steps), `pages/OrderSuccess.jsx` → `OrderConfirmed.jsx`; remove `routes/payment.js`, old create in `routes/order.js`.
- Acceptance:
  - Checkout is four visible steps; a returning buyer with a default address reaches payment in two taps.
  - Unserviceable pincode blocks the address step with a clear message; serviceable shows an estimated date.
  - Double-clicking Pay or replaying the request with the same idempotency key creates one order.
  - Killing the browser immediately after a successful Razorpay payment still results in a `placed` order within a minute (webhook).
  - A signature for a different Razorpay order or amount is rejected.
  - Stock decreases by ordered quantity; two simultaneous orders for the last unit → exactly one succeeds.
  - Payment failure leaves a `pending_payment` order that can be retried; it expires and releases stock after 30 minutes.
  - COD is refused outside configured limits or for a non-COD pincode.
  - Coupon with per-user limit 1 cannot be used twice by the same user; redemption is reversed if the order expires.
  - Confirmation page shows real items, total, address and promised date; cart is empty afterwards.
  - Order-placed email reaches the customer and a new-order alert reaches the owner (first slice of M9).

### M5 — My Orders and order detail

- Depends on: M4.
- Files: `routes/orders.js` (list/detail scoped to `req.user`), client `pages/account/Orders.jsx`, `OrderDetail.jsx`, `components/OrderTimeline.jsx`; delete guest-track UI in `OrderHistory.jsx` and `POST /orders/track`.
- Acceptance:
  - A logged-in customer sees all their orders, newest first, paginated, without typing anything.
  - Order detail shows items, price breakup, address, payment status and a status timeline from `order_status_history`.
  - Requesting another user's order number returns 404.
  - No screen in the product asks the customer for an order or tracking id.
  - Order numbers are non-sequential public codes.

### M6 — Admin: catalogue, inventory, settings

- Depends on: M1; admin auth **[SEC]**. Can run in parallel with M3–M5.
- Files: new `routes/admin/products.js`, `inventory.js`, `coupons.js`, `settings.js`, `stores.js`, `uploads.js`; `middleware/audit.js`; client split of `pages/AdminDashboard.jsx` (821 lines) into `pages/admin/{Orders,OrderDetail,Products,Inventory,Coupons,Customers,Leads,Settings}.jsx`; retire `routes/adminSeed.js` and destructive `seeder.js` from production.
- Acceptance:
  - Owner can create a product, add pack sizes with MRP/price/weight/dimensions/HSN/GST, upload images, and see it on the storefront without a deploy.
  - Price change takes effect immediately for new carts and does not alter existing orders.
  - Stock adjustment requires a reason and appears in `inventory_movements` and `audit_log`.
  - Shipping fee, free-shipping threshold, COD fee and limits are editable in Settings and used by `pricingService` (no hard-coded copies remain; `grep -n "399\|codFee" ` finds nothing in routes or pages).
  - Coupons can be created with expiry and limits.

### M7 — Fulfilment and automatic tracking

- Depends on: M4, M6 (variant weights), decision D2; Shiprocket credentials stored as env secrets **[SEC]**.
- Files: `routes/shipping.js` → `services/shiprocket/{client,orders,tracking,statusMap}.js` (token cached until expiry), `routes/admin/orders.js` (transition, ship), `routes/webhooks/shiprocket.js`, `jobs/pollShipments.js`; client `pages/admin/Orders.jsx`, `OrderDetail.jsx`.
- Acceptance:
  - One "Ship" click produces a shipment with AWB, courier name, label URL and scheduled pickup, using the order's real weight and dimensions; AWB is never typed by anyone.
  - A simulated webhook sequence (picked up → in transit → out for delivery → delivered) advances the order through the same states and appears on the customer's timeline within a minute, with no admin action.
  - With webhooks disabled, the poller achieves the same within one polling interval.
  - Duplicate webhook deliveries create no duplicate events.
  - "Undelivered" and "RTO" map to their own states, not Delivered.
  - Admin cannot move an order to an illegal state; every transition has an actor in history.
  - COD order becomes `cod_collected` on delivery.

### M8 — Cancellation, refunds, issue/returns

- Depends on: M4, M5, M7; decision D5.
- Files: `routes/orders.js` (cancel, issues), `routes/admin/refunds.js`, `routes/admin/returns.js`, `services/refundService.js`, webhook handler additions; client order-detail actions, `pages/admin/Returns.jsx`.
- Acceptance:
  - Customer can cancel before packing; stock returns; prepaid refund is created at Razorpay automatically and the order shows refund status and reference.
  - Cancel is not offered after packing; "request cancellation" lands in an admin queue.
  - Admin can issue a partial refund; total refunded can never exceed captured amount.
  - Customer can report a delivered-order problem with photos inside the configured window and sees the decision.
  - `refund.processed` webhook flips the status without admin action.

### M9 — Notifications

- Depends on: M4 (starts there), M7, M8; decisions D1, D10; template approvals (start paperwork in week 1).
- Files: `services/notifications/{index,email,whatsapp,sms}.js`, `templates/*`, `jobs/sendNotifications.js` (queue with retry); move email off the personal Gmail account to a domain sender.
- Acceptance:
  - Events placed, shipped (with link), out for delivery, delivered, cancelled, refund initiated/processed each produce one message per configured channel, recorded in `notifications` with delivery status.
  - Links open the order in My Orders after login.
  - Provider outage does not fail the order transaction; messages retry.
  - Owner receives a new-order alert within a minute.

### M10 — GST invoice

- Depends on: M1 (HSN/GST on variants), M4; decision D6.
- Files: `services/invoiceService.js` (number sequence per FY, tax split CGST/SGST vs IGST by ship-to state, PDF render), storage for PDFs, `GET /orders/:orderNumber/invoice`, admin print.
- Acceptance:
  - Each shipped order has exactly one invoice number, gap-free within the financial year.
  - Invoice shows seller legal name, GSTIN, FSSAI, buyer address, HSN, taxable value, tax split, totals matching the order to the paisa.
  - Customer can download it from order detail; it is attached or linked in the shipped email.
  - Cancelled-after-invoice orders generate a credit note record.

### M11 — Analytics, search, storefront correctness

- Depends on: M3–M5.
- Files: client `lib/analytics.js` (GA4 events), server-side `purchase` event from the paid webhook; `routes/products.js` (search/sort/pagination); `pages/shop.jsx`, `components/Navbar.jsx` (working search); product page (MRP "incl. of all taxes", unit price, pincode check, stock messages); `data/storeData.js` replaced by real stores; distributor form → `POST /distributor-leads`.
- Acceptance:
  - GA4 shows the funnel view_item → add_to_cart → begin_checkout → purchase with revenue matching paid orders.
  - Search returns products by name; sort by price matches displayed prices; categories come from the DB.
  - Distributor enquiries appear in admin even if email fails.

### M12 — Later

Verified-purchase reviews and ratings, wishlist and back-in-stock alerts, buy-again, prepaid discount, subscriptions for staples (atta/oil monthly — the "membership" concept suggests demand), Hindi UI, customer support inbox.

### Cross-cutting, every milestone

- Staging environment with its own DB, Razorpay test keys and Shiprocket test account before anything touches production.
- Automated tests around money and state: pricing service, order transaction (concurrency), state machine, webhook idempotency, status mapping.
- Remove dead code as each area is rebuilt (do not carry `withMongoId`, `UPI_MANUAL`, Firebase forward).
- One API client module in the React app; no raw URLs in pages.

---

## Appendix A — Items that need confirmation in production

1. Value of `REACT_APP_API_URL` in the deployed build (decides which half of the API calls 404s today).
2. Whether `WA_*`, `EMAIL_*`, `SR_*` / `SHIPROCKET_*`, `REACT_APP_RAZORPAY_KEY_ID` are set in the Hostinger panel (they are not in the committed `.env`).
3. Rows in `User` with `isAdmin = 1` or `role = 'admin'` that the owner does not recognise.
4. Count of rows in `Order`, how many have non-null `userId`, how many are `Paid` with no matching Razorpay capture and vice versa (Razorpay dashboard payments with no order row = lost orders).
5. Whether any order has a Shiprocket id, and a sample tracking API response to confirm the field paths.
6. Whether `User.otp` values are actually cleared after verification.
7. Real store list, real per-SKU packed weights, HSN/GST data, GSTIN and FSSAI number.
