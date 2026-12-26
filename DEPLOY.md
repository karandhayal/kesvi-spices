# Deploying Parosa on Hostinger

The site is now **one Node.js app**: the Express API, the server-rendered storefront and the admin dashboard are
served from the same domain (`https://parosa.co.in`). The two old `hostingersite.com` deployments (separate frontend
and backend) are no longer needed — see step 9.

## 0. Before anything else (security clean-up — owner only)

The old repository committed `.env` (database password, JWT secret, Razorpay secret) and a Gmail app password was
hard-coded in `routes/auth.js`. Treat all of them as public:

1. **Razorpay** → Dashboard → Account & Settings → API Keys → *Regenerate*. Review recent payments and refunds.
2. **Hostinger MySQL** → change the database user's password; in *Remote MySQL* remove any `%` / unknown hosts.
3. **Google account** that owned the Gmail app password → Security → App passwords → revoke it; review recent sign-ins.
4. Rotate the WhatsApp (Meta) token and Shiprocket password if they were ever in a `.env` you shared.
5. Old git history still contains the secrets. After the new code is pushed, either make the repository private and
   leave history as is (secrets are rotated, so they are dead), or purge them with
   `git filter-repo --path .env --invert-paths` and force-push. Rotation (steps 1–4) is what actually protects you.

## 1. Create the database

Hostinger → Databases → MySQL → create database + user (strong password). Note host, name, user, password.
The app creates all tables itself on first start (migrations in `server/db/migrations`). It never runs
`sync({ alter })`; future schema changes are new migration files.

## 2. Create the Node.js app

Hostinger → Websites → Add website → Node.js app (or *Node.js Web App* in hPanel), connected to the Git repository.

| Setting | Value |
|---|---|
| Node version | 22.x (20.19+ works) |
| Install command | `npm ci` |
| Build command | `npm run build` |
| Start command | `npm start` |
| Entry file (if asked) | `server/start.cjs` (Hostinger loads the entry with `require()`; this wrapper imports `server/index.js`) |

## 3. Environment variables (hPanel → the app → Environment variables)

Copy every key from `.env.example`. Required in production:

| Key | Where to get it |
|---|---|
| `NODE_ENV` | `production` |
| `APP_URL` | `https://parosa.co.in` |
| `APP_SECRET` | run `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` once; keep it secret and stable (changing it logs everyone out and invalidates admin authenticator setups) |
| `DB_DIALECT`, `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | step 1 (`DB_DIALECT=mysql`) |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Razorpay → API keys (the **new** ones) |
| `RAZORPAY_WEBHOOK_SECRET` | step 5 |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Hostinger Email (e.g. `smtp.hostinger.com`, 465) for `orders@parosa.co.in` |
| `ADMIN_ALERT_EMAIL` | where new-order alerts go |
| `STORAGE_DIR` | a folder that survives deploys, e.g. `/home/<user>/parosa-storage` (uploaded product photos and customer return photos live here) |

Optional: `WHATSAPP_*` (step 6), `SHIPROCKET_*` (step 7). Without WhatsApp, customers log in by email only and cash on
delivery is unavailable (COD needs a verified mobile). Without Shiprocket, you add courier name + AWB by hand in the
admin and update tracking there.

The app refuses to start in production if a required value is missing, and prints which one.

## 4. First start, admin account, catalogue

**Easiest way to make the first admin (no terminal):** in Hostinger's environment variables set
`ADMIN_OWNER_EMAIL` to your email. Go to `/login`, sign in with that email, then open `/admin`. The dashboard shows a
one-time authenticator setup: add the key to Google Authenticator / Microsoft Authenticator / Authy and enter the
6-digit code. After that the setup screen is closed for good; only the script below (`--reset-totp`) can replace it.

Or, from the Hostinger terminal (or SSH) in the app folder:

```
npm run seed:catalogue                       # categories + products (stock 0)
npm run create-admin -- --email you@parosa.co.in --name "Your name"
```

`create-admin` prints a **setup key** for an authenticator app (Google Authenticator, Microsoft Authenticator, Authy).
Add it on your phone. To sign in to `/admin`: go to `/login`, enter your email, enter the emailed code, then the
6-digit authenticator code. Add staff with `--role staff` (they can process orders but cannot change prices,
coupons, customers or settings).

Then in **Admin → Settings** fill Business details (legal name, GSTIN, FSSAI licence, support phone/WhatsApp/email,
address and pickup pincode, grievance officer), Shipping, **Cash on delivery** rules, Orders and Notifications.
In **Admin → Inventory** enter real stock for every pack size; products with no stock show "Out of stock".
In **Admin → Products** check every pack weight, HSN code and GST rate (see `docs/owner-checklist.md`).

## 5. Razorpay webhook

Razorpay → Settings → Webhooks → Add:
- URL: `https://parosa.co.in/api/webhooks/razorpay`
- Secret: a long random string → also set as `RAZORPAY_WEBHOOK_SECRET`
- Events: `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, `refund.failed`

Make one real ₹1 test payment after launch and refund it from the admin.

## 6. WhatsApp (login codes and order updates) through Fast2SMS

1. Fast2SMS panel → WhatsApp: connect your WhatsApp Business number (Facebook login).
2. Create the templates below and wait for approval. Each approved template gets a **message ID** in the panel.
3. Set in Hostinger:
   - `FAST2SMS_API_KEY`: panel → Settings → API key
   - `FAST2SMS_WA_PHONE_NUMBER_ID`: the phone number ID of your connected WhatsApp number (shown in the panel's API section)
   - `FAST2SMS_WA_TEMPLATES`: template name = message ID, comma-separated, e.g.
     `parosa_login_otp=12,parosa_order_placed=13,parosa_order_shipped=14`
   A template left out of this list is simply not sent (the email still goes). Mobile login appears only once
   `parosa_login_otp` is in the list.

The variables `{{1}}`, `{{2}}`… must be in the order shown. Do not add URL buttons with variables; the site does not fill them.
(Direct Meta Cloud API also works instead: set `WHATSAPP_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID` and leave the Fast2SMS ones empty.)

| Template | Category | Body (example) |
|---|---|---|
| `parosa_login_otp` | Authentication (copy-code button) | standard OTP template |
| `parosa_order_placed` | Utility | Hi {{1}}, your Parosa order {{2}} of {{3}} is placed. |
| `parosa_order_shipped` | Utility | Hi {{1}}, your order {{2}} is on its way. |
| `parosa_out_for_delivery` | Utility | Hi {{1}}, your order {{2}} is out for delivery today. |
| `parosa_order_delivered` | Utility | Hi {{1}}, your order {{2}} has been delivered. |
| `parosa_order_cancelled` | Utility | Hi {{1}}, your order {{2}} has been cancelled. |
| `parosa_refund_initiated` | Utility | Hi {{1}}, the refund for order {{2}} has been started. |

Reminder templates (category **Marketing**; only sent to customers who have not switched reminders off):

| Template | Body (example) |
|---|---|
| `parosa_cart_reminder` | Hi {{1}}, your Parosa cart is saved. Finish your order any time. |
| `parosa_back_in_stock` | Hi {{1}}, {{2}} is back in stock at Parosa. |
| `parosa_review_request` | Hi {{1}}, how was your order {{2}}? Tell other families in a review. |
| `parosa_reorder_reminder` | Hi {{1}}, time to restock {{2}}? Reorder in one tap from My Orders. |


## 6a. Meta Pixel and Conversions API (Facebook / Instagram ads)

1. Meta Events Manager → Connect data → Web → create a dataset (pixel). Copy its ID → `META_PIXEL_ID`.
2. Same dataset → Settings → Conversions API → Generate access token → `META_CAPI_TOKEN`.
3. Optional while testing: Events Manager → Test events → copy the code → `META_TEST_EVENT_CODE`. Remove it after testing.
4. Verify the domain parosa.co.in in Business settings → Brand safety → Domains.

The site asks each visitor once whether ad-measurement cookies are allowed. Nothing goes to Meta before "Allow".
Events: PageView, ViewContent, AddToCart, InitiateCheckout and Purchase. Purchase is also sent from the server
(Conversions API) with the same event ID, so Meta counts each sale once even if the buyer closes the tab.

## 6b. SMS login codes (optional, MSG91)

India requires DLT registration for SMS. Register your business and sender ID on a DLT portal (e.g. Jio, Vodafone Idea,
Airtel), get an OTP content template approved, add it in MSG91 → OTP → Templates, then set `MSG91_AUTH_KEY` and
`MSG91_OTP_TEMPLATE_ID`. The login screen then sends mobile codes by SMS (and WhatsApp too, if that is set up).

## 7. Shiprocket

Shiprocket → Settings → API → create an **API user** (not your main login) → `SHIPROCKET_EMAIL`/`SHIPROCKET_PASSWORD`.
Settings → Pickup addresses: the pickup location name must match *Admin → Settings → Shipping → pickup location name*.
Webhook (Settings → API → Webhooks): URL `https://parosa.co.in/api/webhooks/courier-tracking` (Shiprocket rejects URLs containing "shiprocket", "kartrocket", "sr" or "kr"), token = a random string also set
as `SHIPROCKET_WEBHOOK_TOKEN`. Tracking is also polled hourly in case a webhook is missed.

Admin → Shipping uses three more Shiprocket calls: NDR action (`POST /ndr/{awb}/action`), return order
(`POST /orders/create/return`) and manifest (`POST /manifests/generate`). Confirm each against
https://apidocs.shiprocket.in with the live API user before relying on them; if one fails, the admin sees the error and
nothing in the order changes — do that step in the Shiprocket panel instead.

## 8. Domain, HTTPS, search

- Point `parosa.co.in` and `www.parosa.co.in` to the app; enable SSL. The app redirects `www` → bare domain and sends HSTS.
- `robots.txt` and `sitemap.xml` are generated by the app. Only `parosa.co.in` is indexable; any other host gets
  `Disallow: /`.
- Google Search Console: add the domain property, submit `https://parosa.co.in/sitemap.xml`, inspect the home page and
  one product page. Bing Webmaster Tools: import from Search Console.
- Old URLs (`/product/<old-slug>`, `/shop`, `/store-finder`, …) 301-redirect to the new ones automatically.

## 9. Retire the old deployments

Once the new site is live and a test order has gone through: delete or password-protect the old
`darkseagreen-lemur-822131.hostingersite.com` and `wheat-chough-880353.hostingersite.com` sites (they expose the old,
vulnerable API and duplicate the shop), and disable the old Firebase project and EmailJS keys (no longer used).

## Running locally

```
cp .env.example .env        # set APP_SECRET; DB_DIALECT=sqlite works out of the box
npm install
npm run seed:catalogue -- --stock=50
npm run create-admin -- --email you@example.com
npm run dev                 # http://localhost:3000 — login codes are printed in the terminal
npm test                    # API test suite
```
