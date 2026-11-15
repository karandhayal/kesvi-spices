# SEO audit and plan: Parosa (repo `kesvi-spices`)

Date: 2026-11-12. Scope: audit and plan only; no project files were changed.
Assumed goal (assumption, not stated by owner): more online orders from organic search in India for Parosa spices, atta and mustard oil, plus local discovery through the store finder.

## 0. What could and could not be checked

**Live site: NOT fetched.** Every WebFetch request was refused by this session's network allowlist before leaving the sandbox (`URL_NOT_ON_ALLOWLIST`) for `https://parosa.co.in/robots.txt`, `/sitemap.xml`, `/`, `https://www.parosa.co.in/`, and the single permitted request to each of `wheat-chough-880353.hostingersite.com` and `darkseagreen-lemur-822131.hostingersite.com`. I did not work around the block. Two web searches (`parosa.co.in Parosa spices atta mustard oil`, `site:parosa.co.in`) returned no result from parosa.co.in; that is weak evidence only (the search tool is not Google's index) and is not treated as proof of non-indexing.

Consequences:
- No live status code, header, redirect, rendered-HTML or robots/sitemap observation exists in this audit. Everything below marked **Observed** is from source (file:line). Everything about the deployed site is **Needs verification** with the tool named.
- No text addressed to an AI was encountered (nothing was fetched). In source, the policy pages contain leftover AI-citation markers (finding F14), which is a content defect, not an injection.

Labels: **Observed** = quoted from source. **Assumption** = inferred. **NV** = needs verification (tool named).

---

## 1. Findings

Impact scale: High = blocks goal pages from being crawled/rendered/indexed or breaks a whole template. Medium = weakens a template or a signal. Low = hygiene.

### A. Indexability and server responses

**F1. Every URL returns the same HTML shell with no content; all content depends on JS plus a cross-origin API call. Impact: High**
- Where: `client/public/index.html:19-25`; `client/src/config/api.js:4-6`; `client/src/pages/ProductDetails.jsx:28`, `Home.jsx:15`, `shop.jsx:19`, `StoreFinder.jsx:41-42`.
- Evidence (Observed): body is `<noscript>Best quality products with zero adulteration guarantee</noscript><div id="root"></div>`. Product name, price, description exist only after `axios.get(`${API_BASE_URL}/products/${slug}`)` resolves against `https://wheat-chough-880353.hostingersite.com/api` (a different host from the storefront). No SSR/prerender dependency in `client/package.json`.
- Why it matters: Google can render JS, but indexing then depends on a second rendering pass, on the third-party-host API answering inside the render budget, and on that API host never being blocked. Non-rendering fetchers (WhatsApp, Facebook, X link previews; Bing is less reliable with CSR; most AI/search preview bots) see an empty page. If the API is slow or down during render, the product page renders "Loading..." or "Product Not Found" at HTTP 200.
- Action: prerender route HTML at build time (section 2). Move the API to the same registrable domain (`/api` reverse-proxy or `api.parosa.co.in`).
- Verify: `curl -s https://parosa.co.in/product/turmeric-powder | grep -i "turmeric"` must match after the fix. Search Console > URL Inspection > Test live URL > View crawled page (HTML + screenshot) for `/`, `/shop`, one product. NV today.

**F2. Soft 404s: unknown URLs return 200 with header + footer and an empty main. Impact: High**
- Where: `client/public/.htaccess:7-9`; `client/src/App.js:73-92`; `ProductDetails.jsx:75-82`.
- Evidence (Observed): `.htaccess` has `RewriteCond %{REQUEST_FILENAME} !-f` / `!-d` / `RewriteRule . /index.html [L]`, so any path gets `index.html` with 200. `<Routes>` has no `path="*"` route, so an unmatched URL renders Navbar + empty `<main>` + Footer. An unknown product slug renders `<h2>Product Not Found</h2>` with status 200 and no `noindex`.
- Action: (1) add a `path="*"` NotFound route; (2) with prerendered files in place, change `.htaccess` so only known app routes fall back and everything else gets `ErrorDocument 404 /404.html` with a real 404 status; (3) unknown product slugs must also reach the 404 document.
- Verify: `curl -sI https://parosa.co.in/this-does-not-exist` and `/product/nope` must show `HTTP/2 404`. Search Console > Pages > "Soft 404". NV today (status expected 200 from source; not observed).

**F3. No canonical host or HTTPS rule in the repo. Impact: Medium (NV)**
- Where: `client/public/.htaccess` (whole file, 10 lines); `index.js:27-30`.
- Evidence (Observed): no `RewriteCond %{HTTPS}` or `%{HTTP_HOST}` rule; no `<link rel="canonical">` anywhere in `client/` (grep for `canonical` returns nothing). The CORS list allows both `https://parosa.co.in` and `https://www.parosa.co.in`, which implies both hosts serve the app.
- Assumption: Hostinger's panel may force HTTPS; a www/non-www 301 is not guaranteed.
- Action: pick one host (recommend `https://parosa.co.in`, the form used first in source), 301 the other host and http to it in `.htaccess`, and emit an absolute self-canonical per route.
- Verify: `curl -sI http://parosa.co.in/`, `curl -sI http://www.parosa.co.in/`, `curl -sI https://www.parosa.co.in/shop` each end in one 301 hop to the chosen host. URL Inspection > "Google-selected canonical".

**F4. Staging/platform hosts are probable public duplicates. Impact: Medium (NV)**
- Where: `DEPLOYMENT_SUMMARY.md:5-6`; `client/public/robots.txt:2-3`; `index.js:88-94,109-119`.
- Evidence (Observed): "Frontend: https://darkseagreen-lemur-822131.hostingersite.com" is the same build as production, shipped with the same `robots.txt` (`User-agent: *` / `Disallow:`), no canonical and no noindex. The API host answers `/` with 200 JSON `"Parosa API is running"` and exposes an unauthenticated `GET /debug/products` (labelled "DEBUG ROUTE (TEMPORARY)") that dumps the product table.
- Action: 301 the frontend staging host to production (host-conditional rule in `.htaccess`), or protect it with HTTP auth. On the API add `X-Robots-Tag: noindex` to all responses and delete `/debug/products`. Do not block the API host in robots.txt while the storefront still needs it to render.
- Verify: `curl -sI https://darkseagreen-lemur-822131.hostingersite.com/` shows 301 or 401; `site:hostingersite.com parosa` in Google; Search Console cannot inspect hosts you have not verified, so use curl.

**F5. Possible broken product listing on Home and Shop (double `/api` prefix). Impact: High if confirmed (NV)**
- Where: `client/src/App.js:37`; `client/src/config/api.js:4-6`; `Home.jsx:15`; `shop.jsx:19`; compare `ProductDetails.jsx:28`.
- Evidence (Observed): `axios.defaults.baseURL = API_BASE_URL` where the default and documented value ends in `/api` (`client/.env.example:5`). Home and Shop call `axios.get('/api/products')`, which axios joins to `.../api/api/products`; `index.js:126` only mounts `/api/products`. ProductDetails builds `${API_BASE_URL}/products/${slug}` and is unaffected. Whatever the production value of `REACT_APP_API_URL` is, one of the two styles resolves to a wrong path. `Checkout.jsx:65,99,126` use the same relative style.
- Impact if confirmed: Home and Shop show "No products found" and contain zero links to product pages, so product URLs have no crawl path at all.
- Action: use one convention everywhere (`axios.get('/products')` with the base URL ending in `/api`).
- Verify: open `https://parosa.co.in/shop`, DevTools > Network, check the products request URL and status.

### B. Crawl paths

**F6. No sitemap, and robots.txt does not reference one. Impact: Medium**
- Where: `client/public/robots.txt:1-3`; AUDIT_CONTEXT.md ("No sitemap.xml exists").
- Evidence (Observed): with F2, `/sitemap.xml` is expected to return the HTML shell with status 200 (NV), which Search Console reports as an invalid sitemap.
- Action: generate `sitemap.xml` at build time from the `Product` table (`slug`, `updatedAt` as `lastmod`) plus the static indexable routes; add `Sitemap: https://parosa.co.in/sitemap.xml` to robots.txt.
- Verify: `curl -sI https://parosa.co.in/sitemap.xml` shows `content-type: application/xml`; Search Console > Sitemaps shows "Success" and the discovered URL count equals products + static pages.

**F7. Links are real anchors and product URLs use slugs (good), but several internal links are broken and four pages are orphans. Impact: Medium**
- Good (Observed): `ProductCard.jsx:45,67` use `<Link to={`/product/${slug}`}>` (renders `<a href>`); route is `/product/:slug` (`App.js:84`); API looks up by slug (`routes/productRoutes.js:26`).
- Broken (Observed):
  - `Footer.jsx:52` links `/contact`; no such route in `App.js`.
  - `WheatIngredient.jsx:257` links `/products`; no such route (the shop is `/shop`).
  - `WheatIngredient.jsx:111` links `/product/brown-atta`; the slug is `parosa-brown-atta` (`data/products.js:122`).
  - `Footer.jsx:26,29` social icons are `href="#"`.
  - `Footer.jsx:40-42` link `/shop?cat=Spices` etc., but `shop.jsx` never reads the query string (`filter` is local state, line 12), so these are three duplicate URLs of `/shop`.
- Orphans (Observed, no `to=` or `href` to them anywhere in `client/src`): `/store-finder`, `/wheat-ingredients`, `/refund-policy`, `/shipping-policy`. The store finder, a stated goal page, is reachable only by typing the URL.
- Category filters on Home (`Home.jsx:126-138`) and Shop (`shop.jsx:69-79`) are `<button onClick>`; there is no crawlable category URL.
- Minor: `Home.jsx:73-77` nests a `<button>` inside `<a>` (invalid HTML; the link is still followed).
- Action: fix the three broken links, add Store Finder/Shipping/Refund/Wheat page links to the footer, put real social profile URLs or remove the icons, create category routes (`/shop/spices`, `/shop/atta`, `/shop/mustard-oil`) and link them from nav, footer and breadcrumbs. Breadcrumb category currently points to `/shop` (`ProductDetails.jsx:95`).
- Verify: crawl with Screaming Frog (JS rendering on) after release; zero internal 404s, every indexable URL has at least one inlink.

**F8. Slugs that do not describe the product. Impact: Low**
- Evidence (Observed, `data/products.js`): "Premium Red Chilli Powder" has slug `kashmiri-chilli-powder` (name omits Kashmiri, description says Kashmiri); "Chakki Fresh Atta" is `mp-sharbati-atta`; "Cold Pressed Mustard Oil" is `mustard-oil-bottle`; "...5L" is `mustard-oil-5000`. The 5L and 15L oils are separate products rather than variants of one.
- Action: align name and slug (e.g. `kashmiri-red-chilli-powder`, `mp-sharbati-chakki-atta`, `kachi-ghani-mustard-oil`), 301 old slugs. Decide whether 5L/15L stay separate pages (acceptable if each has its own demand) or fold into variants. Do this once, before the sitemap is submitted.
- Verify: old slug returns 301 to the new one; the DB may differ from the seed file (NV: `GET /api/products`).

### C. Rendering and per-route metadata

**F9. One static title and the CRA default description on every route. Impact: High (whole-site template)**
- Where: `client/public/index.html:11-14,17`.
- Evidence (Observed): `content="Web site created using create-react-app"`; `<title>Parosa - Authentic Spices, Atta, Oil</title>`. Grep of `client/src` for `document.title`, `Helmet`, `canonical`, `ld+json`, `noindex` returns nothing, so no route changes its title or description even after rendering. No `og:*` or `twitter:*` tags exist.
- Impact: all ~29 URLs (11 products + 18 routes) present an identical title and a meaningless description; shared links on WhatsApp show no product image or name.
- Action: per-route `<title>`, meta description, canonical, `og:title/description/image/url/type`, `twitter:card` in the prerendered HTML. Suggested patterns in section 3, phase 1.
- Verify: `curl -s <url> | grep -E "<title>|description|canonical|og:"` differs per route; Search Console > URL Inspection > View crawled page.

**F10. Private and transactional pages are indexable. Impact: Low to Medium**
- Where: `App.js:75-81,91`; `robots.txt`.
- Evidence (Observed): `/login`, `/cart`, `/checkout`, `/order-success`, `/orders`, `/admin` are served the same 200 shell with no `noindex`. `/orders` and `/login` are linked from the navbar on every page (`Navbar.jsx:121,128`). `/admin` renders "Checking admin access..." then client-redirects.
- Action: emit `<meta name="robots" content="noindex">` on these routes (in prerendered HTML or via an `X-Robots-Tag` header rule in `.htaccess` for those paths). Do not use robots.txt Disallow for them, or the noindex is never read. Admin security must rest on the API's auth (it does: `protect, adminOnly`), not on robots.
- Verify: `curl -sI https://parosa.co.in/cart | grep -i x-robots-tag`.

### D. On-page signals per template

**F11. Product template is thin and carries no purchase-critical facts. Impact: Medium**
- Where: `ProductDetails.jsx:88-200`; `data/products.js`.
- Evidence (Observed): the page shows name, price, one description of 1 to 3 sentences (the 5L oil is "Economical 5L pack of traditional Kachi Ghani mustard oil."), pack buttons, three generic badges. `product.benefits` is fetched but never rendered. No ingredients, net quantity, shelf life, origin, storage, FSSAI licence number, manufacturer address, delivery estimate, reviews, or related products. `Product.images` (gallery) exists in the model but is unused.
- Also (Observed): top-level `price` disagrees with variants for atta (`price: 350`, variants 449/810 at `data/products.js:111-116`); the shop sort uses `price` (`shop.jsx:36-37`) while cards show `variants[0]`, so sort order and shown price can disagree, and any schema must use variant prices.
- Health and certification wording: "Immunity Booster", "Heart Healthy", "Diabetic Friendly" (`data/products.js:8,144,193`), "Lab Tested" (`Home.jsx:91`), "Certified Organic", "Fair Trade" (`organic.jsx:605`). No FSSAI number or certificate is shown anywhere in `client/src` (grep). Assumption: unsupported claims are a trust and compliance exposure for a food seller; substantiate with certificate numbers/lab reports or reword.
- Action: add a spec block (net weight, ingredients, origin, shelf life, FSSAI no., packed-by), render `benefits`, add delivery/returns summary, related products, and honest FAQs per product type.
- Verify: rendered page review; Rich Results Test once Product markup is added.

**F12. Home and Shop headings/titles do not name the products sold. Impact: Medium**
- Evidence (Observed): Home H1 "Unadulterated. Purest Quality." (`Home.jsx:67-70`); Shop H1 "The Parosa Store" (`shop.jsx:57`); Store finder H1 "Find a Boutique" (`StoreFinder.jsx:136`); organic page H1 "Crafted for 100 Families. Not the Market." (`organic.jsx:301-304`); wheat page H1 "The Anatomy of Purity" (`WheatIngredient.jsx:145-147`). With F9, nothing in title, description or main heading of these pages says spices, atta or mustard oil.
- Action: keep the brand lines as display copy but give each page a title/description, and one visible line, that states the category in plain words (e.g. Shop: "Spices, chakki atta and kachi ghani mustard oil"). This is about matching what people search, not heading counts.
- Verify: Search Console > Performance, queries per page after 4 to 8 weeks.

**F13. Image alt text is mostly fine; some images are hot-linked stock. Impact: Low**
- Evidence (Observed): product images use `alt={name}` (`ProductCard.jsx:54`, `ProductDetails.jsx:106`). `About.jsx:41` hot-links an iStock preview URL (`media.istockphoto.com/...`) and `About.jsx:9` an Unsplash URL; `Home.jsx:38` loads a texture from `transparenttextures.com`; `organic.jsx:27` references `/api/placeholder/800/600` (not an existing route).
- Action: host licensed images locally; remove the placeholder reference.

**F14. Policy pages contain visible AI-citation debris. Impact: Low to Medium (trust)**
- Evidence (Observed): literal text such as `[cite_start]Cancellations will only be considered ... placing the order[cite: 99].` in `RefundPolicy.jsx:21`; counts of lines containing the markers: Terms 20, PrivacyPolicy 20, RefundPolicy 9, ShippingPolicy 5. In JSX these render as visible text.
- Action: remove all `[cite_start]` and `[cite: N]` strings. Shipping policy says "shipped within 6 days" (`ShippingPolicy.jsx:28`) while badges say "Fast Delivery"; align.
- Verify: view the four pages.

### E. Content gaps for the goal

**F15. No pages for the searches the catalog can serve. Impact: Medium**
- Evidence (Observed): the only non-product content pages are `/about`, `/organic-atta` (a 100-family membership waitlist with a form, not a product page), `/wheat-ingredients` (orphan). There are no category pages (F7), no contact page (F7), no FAQ, no page explaining kachi ghani/cold-pressed oil, Sharbati wheat, or the three chilli types (Kashmiri vs Jodhpuri/Mathania vs Teja) that the brand actually sells.
- Action (content plan, sized to a small team): 3 category pages with 150 to 300 words of real buying guidance each; a chilli comparison guide linking the three chilli products; a mustard-oil page (kachi ghani, pungency, pack sizes 500 ml to 15 L, bulk); a Sharbati/chakki atta page reusing the wheat-anatomy material; a Contact page with address, phone, email, hours; a delivery page (pincodes served, charges: free above Rs 399 per `Home.jsx:44` and `Checkout.jsx:52`, else Rs 60). Each links to the products.
- Origin wording is inconsistent (Observed): Home says "Shuddh Desi / From Rajasthan" (`Home.jsx:100`), turmeric "from the finest farms in Salem", atta "from Sehore, MP". State sourcing per product.

**F16. Store finder cannot support local discovery in its current form. Impact: High for the local half of the goal (NV on live data)**
- Evidence (Observed): seed stores are placeholders: "Parosa-Rohtak: KB Trading Company" with address "Plot 105, Turner Road, Bandra West", Mumbai; phones `+91 98765 43210`, `+91 98765 11111`; map URLs `https://goo.gl/maps/exampleBandra` (`data/storeData.js:3-12`). Stores load client-side from the API; each store is a single card linking out to Google Maps (`StoreFinder.jsx:220`); no per-store or per-city URL; page is an orphan (F7). The business address in the footer is "Dhayal Industries, Sri Vijaynagar, Rajasthan - 335704" (`Footer.jsx:62`).
- NV: what the production `Store` table holds (`GET /api/stores`).
- Action: load real stockists only; prerender the store list as HTML grouped by city; add city sections or `/stores/<city>` pages only where real stores exist; link "Store Finder" in nav and footer; owner creates and verifies a Google Business Profile for the Sri Vijaynagar unit (if customers can visit) and makes name/address/phone identical on site, GBP and invoices.
- Never publish LocalBusiness markup for placeholder data.

### F. Structured data

**F17. No structured data at all. Impact: Medium**
- Evidence (Observed): no `application/ld+json` in `client/`.
- Action (all in prerendered HTML, values taken from the same source as the visible page):
  - Site-wide on home: `Organization` (name "Parosa", `legalName` "Dhayal Industries", url, logo, `contactPoint` phone +91 9610434501, email, address Sri Vijaynagar 335704, `sameAs` real profiles) and `WebSite` (name, url). No `SearchAction` unless site search exists (the navbar search button does nothing, `Navbar.jsx:79-81`).
  - Product pages: `Product` with name, image, description, `brand` Parosa, `sku` per variant; `offers` as one `Offer` per variant or an `AggregateOffer` (lowPrice/highPrice, `priceCurrency` INR, `availability` from `countInStock`, `url`), plus `shippingDetails` and `hasMerchantReturnPolicy` matching the policy pages. No `aggregateRating`/`review` until real, visible reviews exist.
  - `BreadcrumbList` on product and category pages matching visible breadcrumbs (currently `hidden md:flex`, `ProductDetails.jsx:93`: show on mobile too).
  - `LocalBusiness`/`Store` per real store only, with real address, geo, hours, phone.
  - `FAQPage` only for FAQs visibly on the page; note Google shows FAQ rich results only for a narrow set of sites, so treat it as clarity, not a rich-result expectation.
- Verify: Rich Results Test and Schema Markup Validator per template; Search Console > Merchant listings / Product snippets reports.

### G. Performance that affects SEO

**F18. Image weight. Impact: Medium to High for mobile users in India (field data NV)**
- Evidence (Observed, AUDIT_CONTEXT.md sizes; dimensions from `file`): product PNGs are 1563x1563 RGB at 0.7 to 1.6 MB each (`products/mustard1.png` 1,571,172; `coriander.png` 1,207,180; `chilli.png` 1,196,988; `turmeric.png` 1,128,999), displayed in a 2 to 4 column grid; Home and Shop load all 11, roughly 9 to 10 MB of product imagery per page. `/organic-atta` hero is `hero-organic-2.jpg` 6,028,343 bytes (`organic.jsx:24`) plus `farmer-soil.png` 1,024,071 and `product-pack.png` 1,407,287. `About.jsx:119` uses `packingmachine.png` 1,280,719. No `loading="lazy"`, `width`/`height`, `srcset` or `fetchpriority` anywhere in `client/src`. `logo192.png` and `logo512.png` are the same 630,516-byte 1563x1563 file, used as apple-touch-icon and manifest icons; `favicon.ico` is 214,737 bytes. `mustardfield.png` (9,963,505) and `hero-organic.jpg` are not referenced in `client/src` (dead weight in the deploy, not in page load).
- NV: `Home.jsx:53` hero `/farmer-background.jpg`, plus `/vikas.jpeg`, `/sunil.jpeg`, `/mustardlab.jpeg`, are not in the size inventory (which lists files of about 100 KB and up); confirm they exist and their sizes.
- Action: build-time pipeline (sharp) producing WebP/AVIF at 400/800/1200 px, `srcset` + `sizes`, explicit dimensions, lazy-load below the fold, `fetchpriority="high"` on the LCP image; target under 60 KB per card image and under 200 KB per hero; real 192/512 icons and a small favicon; delete unused assets.
- Verify: PageSpeed Insights (field data if available, else lab LCP element and transfer size); Search Console > Core Web Vitals once there is enough traffic.

**F19. Razorpay script on every page; fonts requested twice. Impact: Low to Medium**
- Evidence (Observed): `<script src="https://checkout.razorpay.com/v1/checkout.js"></script>` without `async`/`defer` at `index.html:23` (end of body, so it does not block first paint of the shell, but it is fetched and executed on every route before/alongside the app bundle). Google Fonts is loaded by `<link>` in `index.html:6` (Inter 300-700, Playfair 400/700) and again by `@import` in `client/src/index.css:6` with a different weight list (a second, render-blocking CSS request chained from the bundle CSS). `firebase.js:2-4` imports Firebase from gstatic URLs (NV whether it is imported by any page).
- Action: load Razorpay dynamically in `Checkout.jsx` only; remove the CSS `@import`, keep one font request with the weights used, or self-host two WOFF2 files with `font-display: swap`.
- Verify: Network panel on `/` shows no `checkout.razorpay.com` request and one fonts CSS request.

**F20. No caching or compression rules in the repo. Impact: Low (NV)**
- Evidence (Observed): `.htaccess` has only the rewrite block. Assumption: Hostinger (LiteSpeed) may add compression by default.
- Action: long `Cache-Control` for `/static/*` (hashed), short for HTML; confirm brotli/gzip.
- Verify: `curl -sI -H "Accept-Encoding: br" https://parosa.co.in/static/js/<main>.js`.

### H. Brand consistency

**F21. Public brand is consistent ("Parosa"); "Kesvi" is internal only. Impact: Low**
- Evidence (Observed): "kesvi" appears only in `client/package.json:2` (`kesvi-client`), CSS variable/class names (`index.css:5,17-25`, `App.js:67`) and the repo name; none is user-visible text. Visible: "PAROSA", "Parosa ka Bharosa", "By Dhayal Industries" (`Footer.jsx:21-23`), manifest name "Parosa-Spices | Atta | Oil".
- Inconsistencies that are visible: founders' emails use another domain, `vikas@parosa.com` / `sunil@parosa.com` (`About.jsx:163,180`) versus `contact@parosa.co.in` (`Footer.jsx:70`) and `support@parosa.co.in` (`Terms.jsx:144`). Assumption: parosa.com is not owned by the brand; if so these are wrong addresses.
- Action: one brand name ("Parosa"), one legal name ("Dhayal Industries"), one domain for email, used identically in Organization markup, footer, policies, GBP.

### I. Not SEO, but must be passed on

- `.env` with DB password, JWT secret and Razorpay secret is tracked in git, and there is no root `.gitignore` (AUDIT_CONTEXT.md). Rotate the secrets and untrack the file. Out of scope here; flagged because a compromised store is also an SEO incident (hacked-content warnings).

---

## 2. Key architectural decision

Question: how should route HTML and metadata be produced for a ~11-product storefront on Hostinger static hosting with a separate Express API?

| Option | What it fixes | What it does not fix | Cost / risk |
|---|---|---|---|
| A. Stay on CRA, add react-helmet-async | Per-route title/description/canonical/JSON-LD after JS runs; Google can pick them up after rendering | Initial HTML still empty (F1); WhatsApp/Facebook/X previews still generic; soft 404s remain unless separately handled; still dependent on the API during render | 1 to 2 days. CRA (`react-scripts 5.0.1`) was deprecated by the React team in February 2025 and is in maintenance only, so this invests in a retired toolchain |
| B. Build-time prerendering to static HTML | Full content, metadata and JSON-LD in the first response for every route; real 404s via Apache; works for every crawler and link preview; deploys to the existing Hostinger static hosting unchanged; API outage no longer empties pages for crawlers | Prices/stock in HTML are as fresh as the last build; needs a rebuild when the catalog changes | 4 to 8 days including CRA to Vite move. Hydration must match (framer-motion and `window` use need care) |
| C. Next.js (or other SSR) storefront | Everything in B plus per-request freshness, image optimisation built in | Nothing SEO-relevant beyond B at this catalog size | 2 to 4 weeks rewrite of routing/data fetching; needs a Node process for the storefront on Hostinger (Node app or VPS), a second thing to keep alive; more moving parts for a one-developer shop |

**Recommendation: B.** Concretely: move the client from CRA to Vite and use React Router 7 in framework mode with `ssr: false` and a `prerender` list (the project already depends on `react-router-dom ^7`), with route `loader`s reading products/stores at build time and route `meta` exports for head tags. Output is plain HTML + JS for Hostinger. `vite-react-ssg` is an acceptable alternative with the same outcome. `react-snap` is not recommended: unmaintained, headless-Chrome based, and fragile with React 18/19 hydration. Next.js with `output: 'export'` gives the same static result as B but costs a framework migration without a matching benefit.

Trade-offs of B to manage:
1. Staleness: prerendered price/availability and Offer JSON-LD can drift from the DB. Mitigation: keep fetching live price/stock on the client after hydration; trigger a rebuild and deploy whenever a product row changes (admin action or a daily scheduled build); make the DB the single source (today `data/products.js` seeds it).
2. Build needs API/DB access: the prerender step must read the product and store tables (call the public API at build time, fail the build if it returns zero products).
3. Hydration mismatches: components reading `localStorage`/`window` at render (cart, auth) must do so in effects.

When to revisit C: catalog in the hundreds, frequent price changes, personalised pages that must be indexed, or a move off Hostinger static hosting.

Interim (before B ships): replace the CRA default description, add a generic OG image/title, add a NotFound route, fix broken links. These are valid in any option.

---

## 3. Top 5 changes, then phased plan

### Top 5 (ranked by effect on the goal)
1. Prerender every indexable route to HTML with its own title, description, canonical and OG tags (F1, F9). Without this, nothing else is reliably seen.
2. Make missing pages return 404 and repair the crawl graph: catch-all route, `.htaccess` fallback only for known routes, fix `/contact`, `/products`, `/product/brown-atta`, verify the `/api/api` listing bug, link the orphan pages (F2, F5, F7).
3. One canonical host with 301s, staging host redirected/noindexed, generated `sitemap.xml`, robots Sitemap line, Search Console verified and sitemap submitted (F3, F4, F6).
4. Product template: fuller product facts, crawlable category pages, Product/Offer + BreadcrumbList + Organization JSON-LD (F11, F15, F17).
5. Image pipeline and script hygiene: resized WebP/AVIF with srcset and lazy loading, Razorpay only on checkout, single font request (F18, F19).
(Next in line: real store data and store pages with LocalBusiness markup, F16.)

### Phase 0: same-day fixes on the current CRA build (0.5 to 1 day)
- `client/public/index.html`: real default description; default `og:title`, `og:description`, `og:image` (a 1200x630 brand image), `og:site_name`, `twitter:card`; remove the Razorpay tag.
- `client/src/pages/Checkout.jsx`: inject `checkout.js` on demand before opening payment.
- `client/src/App.js`: add `<Route path="*" element={<NotFound/>}>`; new `client/src/pages/NotFound.jsx`.
- `client/src/components/Footer.jsx`: fix `/contact`, add Store Finder / Shipping / Refund links, real social URLs or remove.
- `client/src/pages/WheatIngredient.jsx:111,257`: correct both links.
- `Home.jsx`, `shop.jsx`, `Checkout.jsx`: single API path convention (after verifying F5).
- `PrivacyPolicy.jsx`, `Terms.jsx`, `RefundPolicy.jsx`, `ShippingPolicy.jsx`: strip `[cite_start]` / `[cite: N]`.
- `client/src/index.css:6`: remove the duplicate font `@import`.
- `index.js`: delete `/debug/products`; add `X-Robots-Tag: noindex` middleware for the API host.
- Owner: rotate secrets, untrack `.env`.

### Phase 1: prerendering, metadata, 404s, hosts (4 to 8 days)
- Toolchain: `client/package.json`, new `client/vite.config.js`, `client/react-router.config.js` (`ssr:false`, `prerender` = static routes + `/product/<slug>` for every product + category routes), move `client/public/index.html` to the framework root/layout, rename env vars `REACT_APP_*` to `VITE_*` (`client/src/config/api.js`, `.env.example`), update `scripts/build-client.js` and the deployment docs.
- Routes: convert `client/src/App.js` routes into route modules with `loader` (product by slug, product list, stores) and `meta`.
- New `client/src/seo/meta.js`: one helper producing title, description, canonical (`https://parosa.co.in` + path, no query string), OG/Twitter. Suggested values:
  - Home: `Parosa: Spices, Chakki Atta and Kachi Ghani Mustard Oil from Rajasthan`
  - Shop/category: `Buy <Category> Online | Parosa`
  - Product: `<Name> <pack sizes> | Parosa`, description from product description + price-from + delivery line; `og:image` = product image (JPEG/WebP, at least 1200 px wide)
  - Store finder: `Parosa Stores and Stockists Near You`
  - Private routes (`/login`, `/cart`, `/checkout`, `/order-success`, `/orders`, `/admin`): not prerendered with content; `noindex`.
- Slugs: migration updating `Product.slug` (model `models/Product.js`, seed `data/products.js`), plus an old-to-new 301 map in `.htaccess` (F8).
- Categories: new routes `/shop/spices`, `/shop/atta`, `/shop/mustard-oil`; `shop.jsx` filter buttons become links; footer links point to them; drop `?cat=`.
- `client/public/.htaccess` (rewrite):
  - 301 http to https and `www.` to apex; 301 `darkseagreen-lemur-822131.hostingersite.com` to `https://parosa.co.in`.
  - Serve prerendered `/<route>/index.html` when present; SPA fallback only for the private app routes; `ErrorDocument 404 /404.html` for everything else.
  - `X-Robots-Tag: noindex` for the private paths; cache headers for hashed assets.
- Sitemap: new `scripts/generate-sitemap.js` run after build; reads products from the API/DB, writes `build/sitemap.xml` with canonical URLs and `lastmod` from `updatedAt`; only indexable 200 URLs.
- `client/public/robots.txt`: keep `Allow` all; add `Sitemap: https://parosa.co.in/sitemap.xml`. Do not Disallow `/static/` or the API.
- Rebuild trigger: admin product update (`routes/productRoutes.js` PUT) or a daily job kicks the build/deploy.
- Acceptance: curl checks listed under F1, F2, F3, F6, F9, F10 all pass.

### Phase 2: structured data and product/category content (3 to 5 days dev + content)
- New `client/src/seo/jsonld.js`; used by Home (Organization, WebSite), product route (Product + Offers from `variants`, BreadcrumbList), category routes (BreadcrumbList, optional ItemList), store finder (LocalBusiness per real store).
- `models/Product.js` + admin form: add fields for ingredients, net quantity per variant, shelf life, origin, FSSAI licence no., SKU/GTIN per variant, gallery `images`; fix `price` vs `variants` so the lowest variant price is the single source.
- `ProductDetails.jsx`: render benefits, spec table, delivery/returns summary, related products, visible breadcrumbs on mobile, variant choice reflected in URL only if separate landing pages are wanted (default: one URL per product).
- Content: category intros, chilli comparison, mustard oil guide, Sharbati atta page, Contact page, FAQ blocks; substantiate or reword health/certification claims.
- Acceptance: Rich Results Test passes for a product URL with no critical errors; visible content equals markup.

### Phase 3: images and speed (2 to 3 days)
- New `scripts/optimize-images.js` (sharp) or a Vite image plugin; outputs WebP/AVIF sets into `build/`; new `client/src/components/Picture.jsx` used by `ProductCard.jsx`, `ProductDetails.jsx`, `Home.jsx`, `organic.jsx`, `About.jsx`.
- Replace `logo192.png`/`logo512.png` with true-size icons, shrink `favicon.ico`, fix `manifest.json` (`theme_color` to brand colour), delete `mustardfield.png`, `hero-organic.jpg` and CRA leftovers if confirmed unused.
- Self-host or trim fonts; localise stock/texture images (F13).
- Acceptance: Home transfers under about 1 MB on first load; PageSpeed Insights LCP element is the hero at under 200 KB.

### Phase 4: local (1 to 2 days dev + owner work)
- Replace placeholder rows in `Store`/`City` (`data/storeData.js`, `data/cityData.js`, production DB) with real stockists; prerender list grouped by city in `StoreFinder.jsx`; add `tel:` links and full Google Maps URLs; LocalBusiness JSON-LD per real store; nav/footer link.
- Owner: Google Business Profile for the Sri Vijaynagar unit; consistent name/address/phone everywhere.

### Search Console and related steps the owner must do
1. Add a **Domain property** for `parosa.co.in` in Google Search Console (DNS TXT record at the registrar/Hostinger DNS). This covers http/https and www/apex.
2. After phase 1 deploy: Sitemaps > submit `https://parosa.co.in/sitemap.xml`.
3. URL Inspection > Test live URL for home, `/shop`, one product, store finder; check rendered HTML and "Page is indexable"; Request indexing for those.
4. Weekly for 6 weeks: Pages report (Soft 404, "Duplicate without user-selected canonical", "Crawled - currently not indexed"), Merchant listings/Product snippets, Core Web Vitals.
5. Add the site to Bing Webmaster Tools (import from GSC).
6. Optional but relevant for the order goal: Google Merchant Center free listings, fed from the same product data (needs accurate price, availability, shipping and returns settings).
7. Install GA4 (or equivalent) with purchase events so organic orders can be measured; none is present in source.

---

## 4. Assumptions and items needing verification

Assumptions
- Goal as stated at the top.
- Frontend is served by Apache/LiteSpeed static hosting using `client/public/.htaccess` (docs say "Hostinger serves root/build/index.html"); the Express app serves only the API.
- Production API URL is the documented default ending in `/api`.
- Production DB content matches `data/products.js` and `data/storeData.js`.
- `parosa.com` email addresses on the About page are not the brand's domain.
- Regulatory remarks on FSSAI display and health claims are general e-commerce practice in India, not legal advice.

Needs verification (tool)
| Item | Tool |
|---|---|
| Live status codes, redirects, headers for `/`, `/shop`, a product, a nonexistent URL, http and www variants (F2, F3) | `curl -sI`; Search Console URL Inspection |
| Whether Google currently renders/indexes product pages and which canonical it chose (F1, F3) | Search Console URL Inspection (live test, crawled page); Pages report; `site:parosa.co.in` in Google |
| Whether staging and API hosts are indexed (F4) | `site:` queries in Google; curl |
| Home/Shop product request URL and status (F5) | Browser DevTools Network |
| `/robots.txt` and `/sitemap.xml` as actually served (F6) | curl; Search Console robots.txt report, Sitemaps |
| Live product slugs and store rows (F8, F16) | `GET /api/products`, `GET /api/stores` |
| Existence/size of `/farmer-background.jpg`, `/vikas.jpeg`, `/sunil.jpeg`, `/mustardlab.jpeg` (F18) | file listing; DevTools |
| Field performance (LCP/INP/CLS) (F18, F19) | PageSpeed Insights (CrUX section); Search Console Core Web Vitals |
| Compression and cache headers (F20) | `curl -sI` |
| Structured data eligibility after implementation (F17) | Rich Results Test; Schema Markup Validator |

Not reported as problems by design: meta keywords, word counts, heading order or H1 counts, keywords in domain, llms.txt, sitemap priority/changefreq, Lighthouse score in isolation. No ranking outcomes are promised.
