# Parosa

Online shop for Parosa atta, spices and kachi ghani mustard oil: storefront, customer accounts, checkout with Razorpay and
cash on delivery, order tracking, and an admin dashboard.

- **Stack:** Node 20.19+/22, Express 5, React Router 7 (server-rendered), Tailwind 4, Sequelize + MySQL (SQLite for local dev).
- **Run locally:** see the end of `DEPLOY.md`. `npm test` runs the API test suite.
- **Deploy:** `DEPLOY.md` (Hostinger, environment variables, webhooks, WhatsApp templates, Shiprocket, first admin).
- **Before launch:** `docs/owner-checklist.md`.
- **What changed and why:** `docs/AUDIT_RESOLUTION.md`, with the original audits in `docs/audits/`.

## Layout

```
server/            Express app, API routes, services (orders, payments, shipping, auth), models, migrations, jobs
app/               React Router app: routes (storefront, account, checkout, admin), components, styles
public/            Fonts, brand assets, product and story images
assets-src/        Master product cut-outs; `npm run images` builds the web sizes into public/media/products
scripts/           create-admin, build-images
test/              API tests (vitest + supertest, in-memory SQLite)
docs/              Audits, resolution log, owner checklist, team briefs
```

## How the main flows work

- **Login:** a 6-digit code by email or WhatsApp. The first login creates the account. Sessions are httpOnly cookies,
  revocable from the account page. Admins also need an authenticator-app code.
- **Cart:** stored on the server. Guests can shop and are asked to log in at checkout; the guest cart is merged into the account.
- **Checkout:** address → summary (prices, delivery, COD fee, coupon all calculated by the server) → pay online or cash on
  delivery. COD rules are set in Admin → Settings.
- **Payment:** the order is created first, then a Razorpay order for exactly that amount; the payment is verified with
  Razorpay and also confirmed by webhook. Unpaid orders expire after the timeout and their items go back to the cart.
- **Tracking:** Shiprocket assigns the AWB when the admin ships; courier updates arrive by webhook (and hourly polling) and
  appear as a timeline in My Orders. Customers never type a tracking number.
