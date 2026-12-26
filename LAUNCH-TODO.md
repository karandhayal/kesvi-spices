# Parosa launch — what only you can do

Last updated: 30 Nov 2026. Tick items off as you go. Claude can do every step marked
"(Claude can do this)" once you give it what that step needs.

## Where things stand

- **parosa.co.in** still runs the OLD site (React app + backend at
  wheat-chough-880353.hostingersite.com). Products now show and checkout calls work.
- **The NEW site** (server-rendered, sitemap, SEO, admin dashboard) runs on the test address
  https://daring-darkorchid-hare-15.hostingersite.com from the `rebuild` branch.
  It is hidden from Google there (robots.txt says Disallow on any host except parosa.co.in).
- New database: `u867220624_parosa` (password is set in the test site's environment
  variables in hPanel; it is not written anywhere else).
- The new site can't take orders until the items in section 1 are done, so parosa.co.in
  has NOT been switched yet.

## 0. Latest code (30 Nov): phases C–F

The newest work (reminders, rewards, analytics, shipping exceptions, SMS codes) could not be
pushed to GitHub from Claude's session (push refused). It is saved here as `phase-c-f.patch`.
Either ask Claude to push again, or run in this folder:
`git checkout rebuild && git pull && git am phase-c-f.patch && git push`
The test site redeploys by itself after the push.

## 1. Needed before parosa.co.in switches to the new site

- [ ] **Email for login codes.** Customers and admins log in with a code sent by email.
      hPanel → Emails → create `orders@parosa.co.in` (or use any SMTP account).
      Give Claude: SMTP host (Hostinger: `smtp.hostinger.com`), port `465`, user, password.
- [ ] **Razorpay — new keys.** The old keys were in the GitHub history, so treat them as leaked.
      Razorpay → Account & Settings → API Keys → Regenerate. Give Claude the Key ID + Key Secret.
- [ ] **Razorpay webhook.** Razorpay → Settings → Webhooks → Add
      URL `https://parosa.co.in/api/webhooks/razorpay`, events `payment.captured`, `payment.failed`,
      `order.paid`, `refund.processed`, `refund.failed`. Claude will generate the secret for you to paste.
- [ ] **Your admin email** (e.g. you@parosa.co.in). Then the admin account needs one command run in
      the Hostinger terminal/SSH in the app folder:
      `npm run create-admin -- --email you@parosa.co.in --name "Your name"`
      It prints a setup key — add it to Google Authenticator. (Claude can walk you through SSH.)
- [ ] **Stock.** New catalogue starts at stock 0 (shows "Out of stock"). After logging in:
      Admin → Inventory → enter real stock for every pack size.
- [ ] **Check product facts** in Admin → Products: pack weights, prices, HSN codes, GST rate,
      shelf life. They were copied from the old site. See `docs/owner-checklist.md`.
- [ ] **Admin → Settings:** legal name, GSTIN, FSSAI licence, support phone/WhatsApp/email,
      address, pickup pincode, grievance officer, shipping and cash-on-delivery rules.
- [ ] Then tell Claude "switch parosa.co.in" (Claude can do this): it deploys the `rebuild`
      branch to parosa.co.in (Node 22, Express, build script `build`, entry file
      `server/start.cjs`), copies the test site's environment variables, adds the Razorpay and
      SMTP values, and checks every page. If the database password is needed again, Claude can
      set a new one through Hostinger (hPanel → Databases → `u867220624_parosa`).

Tested on the new site (28 Nov): every page renders on the server with its own title,
description, canonical and H1; sitemap has 26 URLs; old URLs 301 to new ones; missing pages
return 404; no broken internal links; no orphan pages; images are AVIF/WebP with fixed sizes;
layout shift 0.

## 2. Right after the switch

- [ ] **One real ₹1 test order** paid online, then refund it from Admin.
- [ ] **Google Search Console** (needs your Google account):
      1. https://search.google.com/search-console → Add property → Domain → `parosa.co.in`.
      2. It gives a TXT record. Claude can add it to your DNS through Hostinger (Claude can do this),
         or hPanel → Domains → DNS → add TXT.
      3. Verify, then Sitemaps → submit `https://parosa.co.in/sitemap.xml`.
      4. URL Inspection → home page and one product page → Request indexing.
- [ ] **Bing Webmaster Tools:** sign in, "Import from Google Search Console".
- [ ] **Google Business Profile** for the mill/shop (name, address, phone, website link).
      This matters most for "near me" searches.
- [ ] **Check speed with real data:** https://pagespeed.web.dev → parosa.co.in (mobile).

## 2b. New features to set up (after the switch, any order)

- [ ] Admin › Settings › **Rewards**: choose points per ₹100, value of a point, cap, expiry, referral
      bonuses, then switch it on. Off until you do.
- [ ] Admin › Settings › **Reminders**: on by default (cart after 4 h, review request 3 days after
      delivery, back in stock). Adjust if you like.
- [ ] Admin › Products › edit: set **Reorder reminder after (days)** for products people rebuy
      (e.g. atta 30, oil 45). Empty = no reminder.
- [ ] Admin › Questions (FAQ): add answers (FAQ page stays out of Google until it has some).
- [ ] WhatsApp reminders (optional): get the 4 Marketing templates in `DEPLOY.md` approved in Meta.
- [ ] SMS login codes (optional): DLT registration + MSG91 account → add `MSG91_AUTH_KEY` and
      `MSG91_OTP_TEMPLATE_ID` to the environment variables. See `DEPLOY.md` 6b.
- [ ] Shiprocket extras: Claude to check the NDR, return-pickup and manifest calls against
      apidocs.shiprocket.in once your API user exists (Admin › Shipping, Admin › Returns › Book pickup).

## 3. Clean-up and security

- [ ] Delete or password-protect the old backend `wheat-chough-880353.hostingersite.com`
      and `darkseagreen-lemur-822131.hostingersite.com` (old, vulnerable API; duplicate shop).
      (Claude can do this after the switch, with your OK.)
- [ ] Change the password of the OLD database user `u867220624_mydb` (it was in GitHub history).
- [ ] Revoke the old Gmail app password (Google account → Security → App passwords).
- [ ] Rotate the WhatsApp (Meta) token and Shiprocket password if they were ever shared.
- [ ] Make the GitHub repo private, or purge `.env` from history.
- [ ] Optional later: WhatsApp login + order messages, Shiprocket (see `DEPLOY.md` sections 6–7).

## 4. Getting found on Google (ongoing, no shortcuts)

- No one can guarantee a #1 ranking or a date; recrawling takes days to weeks.
  Watch Search Console → Pages (indexed count) and Performance (impressions, clicks).
- Real links, not form spam: ask your distributors and the shops on your store list to link to
  parosa.co.in; list the business in Indian food/grocery directories; local news or food bloggers.
  Claude can draft these outreach messages.
- FAQ markup is not worth adding: Google only shows FAQ rich results for government and health sites.
