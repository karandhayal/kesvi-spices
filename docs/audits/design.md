# Parosa (Kesvi Spices) — Design Audit and Redesign Plan

Scope: `client/` front end (CRA React 19, Tailwind 3, framer-motion, lucide-react). Audit and plan only; no project file was changed.
All paths below are relative to `client/`. Line numbers refer to the read-only snapshot.

What was read: every file in `src/` (App.js, index.css, tailwind.config.js, components, pages), `public/index.html`, `public/manifest.json`. `AdminDashboard.jsx` (821 lines), `OrderHistory.jsx` and the four policy pages were read for markup and class usage rather than line by line for logic. Four staged images were viewed: `products/multigrain-atta.png`, `products/turmeric.png`, `hero-organic.jpg`, `logo192.png`. All other images are judged from their file names, sizes (AUDIT_CONTEXT.md) and how the code uses them, not from seeing them.

---

## 0. The short version

The site does not look AI-made because of gradients or purple. It looks AI-made because it is the single most common generated look of the last two years, applied without reference to the actual brand:

- cream background (`#FFFDF5`, `#F4F1EA`, `#F9F7F2`) + Playfair Display headings + Inter body + a gold/tan accent;
- every label set in 9–10px bold uppercase with wide tracking (139 `uppercase` and 78 `tracking-widest` occurrences; 67 uses of `text-[10px]`);
- headlines with one italic, lighter-coloured phrase ("Unadulterated. *Purest Quality.*", "Our Best *Collection*", "Not for Everyone. *By Design.*");
- emoji standing in for icons;
- fade-and-slide-up on every section of the two "story" pages;
- luxury-template copy ("boutique", "concierge", "connoisseurs", "The Heritage Circle") on a site that sells atta, haldi and mustard oil.

Meanwhile the real brand, visible on the packs and the logo, is something else entirely: a heavy black Devanagari logotype (परोसा), the line "परोसा का भरोसा", a multicoloured Rajasthani pagdi, a sky-blue atta bag, a turmeric-yellow spice pouch, "1482 — राजस्थान की शान". None of that is on the site. The redesign should stop imitating an imported "artisanal" template and build from the packs outward.

There are also several things a visitor can see today that are plainly broken or leftover, and they should be fixed before any restyling (section 1.1).

---

## 1. AUDIT

### 1.1 Visible defects and leftovers (fix first; these are what make it look unfinished)

| # | Finding | Evidence |
|---|---|---|
| D1 | LLM citation markers are rendered as literal text on all four legal pages: `[cite_start]` and `[cite: 42]` appear in the page body. 54 occurrences. | `pages/PrivacyPolicy.jsx:22,25,32,35–37,93` (20 in file); `pages/Terms.jsx` (20); `pages/RefundPolicy.jsx:21–57` (9); `pages/ShippingPolicy.jsx:21–41` (5) |
| D2 | The Organic Atta page draws a second, placeholder navigation bar on top of the real one. Its logo text is literally `BRAND.`; "Story / Process / Reserve / Login" are buttons with no handlers. | `pages/organic.jsx:645–657` |
| D3 | A pasted chat instruction is still in the source: "REST OF THE FILE REMAINS EXACTLY THE SAME … To save space, I am not repeating the unmodified sections". | `pages/organic.jsx:258–259` |
| D4 | Chat-artifact placeholder image URLs that resolve to nothing: `/api/placeholder/800/600`, `/api/placeholder/600/800`; and `https://via.placeholder.com/150` (that service is defunct). | `pages/organic.jsx:27,447`; `pages/Cart.jsx:59` |
| D5 | Hot-linked third-party images: an iStock preview URL used as the founder-story photo (a licensing problem as well as a design one), an Unsplash wheat photo, and a texture from transparenttextures.com labelled "Rajasthani background pattern" (it is a generic arabesque). | `pages/About.jsx:41`, `pages/About.jsx:9`, `pages/Home.jsx:37–38` |
| D6 | Dead links and dead controls: footer "Contact Us" goes to `/contact` (no such route); wheat page CTA goes to `/products` (no such route); footer category links pass `?cat=` which the shop never reads; search icon, newsletter arrow, "Contact Wholesale" and both social icons (`href="#"`) do nothing. There is no 404 route. | `components/Footer.jsx:52,40–42,26–31,83`; `pages/WheatIngredient.jsx:257`; `pages/shop.jsx:12,126`; `components/Navbar.jsx:79`; `App.js:73–92` |
| D7 | Classes that do not exist, so the intended style or animation silently never happens: `bg-kesvi-bg`, `selection:bg-kesvi-accent` (no `kesvi-*` colours in Tailwind config); `animate-in fade-in slide-in-from-bottom-4 zoom-in-95` (needs the `tailwindcss-animate` plugin, which is not installed); `animate-fade-in` (config defines `fadeIn`); `custom-scrollbar`. | `App.js:67`; `pages/Login.jsx:146,196`; `pages/OrderHistory.jsx:273,346`; `pages/AdminDashboard.jsx:635`; `pages/StoreFinder.jsx:197`; `pages/Checkout.jsx:284`; `tailwind.config.js:27–29,38` |
| D8 | CRA defaults still shipping: `<meta name="description" content="Web site created using create-react-app">`, `theme-color #000000`, `App.css` (spinning React logo styles), plus `logo.svg`, `App.test.js`, `reportWebVitals` per AUDIT_CONTEXT. | `public/index.html:10–14`; `src/App.css:1–38`; `src/index.js:5,17`; `public/manifest.json:23` |
| D9 | Facts that contradict each other across pages: two different support numbers (+91 9587708808 vs +91 9610434501); address is Sri Vijaynagar in the footer and legal pages, Sri Ganganagar in the story; the organic page says wheat variety "1482" and, 80 lines later, "100% Organic Sharbati Wheat"; "Limited spots for the 2026 harvest", "The 2026 Harvest" and "once filled, the waitlist opens for the 2026 harvest" on one page; `mailto:vikas@parosa.com` behind the text `director@parosa.co.in`; typo "across theI ndia". | `components/Navbar.jsx:192` vs `components/Footer.jsx:66`; `Footer.jsx:62` vs `pages/About.jsx:36`; `pages/organic.jsx:494` vs `:570`; `organic.jsx:236,461,552`; `pages/About.jsx:163–164,180–181,193` |
| D10 | Refund policy still carries template wording for another business: "perishable items like flowers, eatables" on a site that sells only eatables. | `pages/RefundPolicy.jsx:24` |
| D11 | Images referenced in code that are not in the asset inventory in AUDIT_CONTEXT.md: `/farmer-background.jpg` (the Home hero), `/mustardlab.jpeg`, `/vikas.jpeg`, `/sunil.jpeg`. The inventory may be incomplete, so verify on the owner's machine; if they are missing, the home hero is a broken image over a dark gradient. | `pages/Home.jsx:53`; `pages/About.jsx:131,155,172` |
| D12 | Comment claims the Razorpay sheet colour "matches your parosa-dark" but passes `#B45309` (Tailwind amber-700); `parosa-dark` is `#4A3728`. | `pages/Checkout.jsx:171`; `tailwind.config.js:10` |

### 1.2 The "AI-made" tells actually present

Only items found in the code are listed.

1. **The cream + serif + tan kit.** `parosa-bg #FFFDF5`, `parosa-muted #F4F1EA`, accent `#C59D5F` (`tailwind.config.js:10–14`); a second copy of the same idea, `#F9F7F2 / #2C2420 / #B08968 / #E6E2DD`, hard-coded on the story pages (`pages/organic.jsx:30–35`). Playfair Display + Inter (`public/index.html:6`, `tailwind.config.js:18–20`). This pairing with these colours is the default output of every generator for "premium food brand".
2. **Micro uppercase labels everywhere.** Nav links at 10px bold uppercase (`components/Navbar.jsx:68`), tagline at 7–8px with 0.4em tracking (`Navbar.jsx:57`), category, buttons, form labels, badges, trust items (`components/ProductCard.jsx:47,62,96`; `pages/Home.jsx:63,109–110,119,130`; `pages/ProductDetails.jsx:93,146,220`). A custom `tracking-ultra-wide: 0.3em` token is commented "High-end brand spacing" (`tailwind.config.js:22–26`).
3. **Eyebrow label above every heading.** "Rajasthan ki Shan" over the hero h1, "From Our Farms" over the grid heading, "The Beginning", "The Journey", "The 2026 Harvest", "Ingredient Spotlight", "The Heritage Circle" (`pages/Home.jsx:63,119`; `pages/About.jsx:25`; `pages/organic.jsx:158,297,413,460`; `pages/WheatIngredient.jsx:143`).
4. **One italic/tinted phrase in each headline.** `pages/Home.jsx:68–69,121`; `pages/organic.jsx:302,364,464,530`; `pages/WheatIngredient.jsx:109,146`.
5. **Emoji as iconography.** 🚚 🛡️ 🌾 ☀️ 🚫 🤝 💧 🌶️ ✉️ (`pages/Home.jsx:44,90,100–103`; `pages/About.jsx:64,73,82,164,181`). They render differently on every device, and "🚫 Zero Chemicals" reads as a prohibition sign next to food.
6. **Decorative bar above the hero heading** and gradient overlay on a stock field (`pages/Home.jsx:57,61`).
7. **Icon-in-a-circle feature rows and coloured-top-border cards.** Four emoji circles (`pages/Home.jsx:99–112`); three pastel cards with `border-t-4` and `rounded-xl` (`pages/About.jsx:63,72,81`).
8. **Numbered markers on things that are not a sequence.** Giant ghost "01 / 02 / 03" behind Bran / Endosperm / Germ (`pages/WheatIngredient.jsx:199,218,236`).
9. **Fade-and-slide on every block, infinite bouncing chevrons, a scroll progress bar, blurred white "halo" blobs.** `pages/organic.jsx:262–270,322–328,341–344,357–360,390–393,438–441,444,454–457`; `pages/WheatIngredient.jsx:154–160,171–174`.
10. **Shadow soup and radius soup.** Seven shadow recipes in use (`shadow-sm` 28, `shadow-lg` 13, `shadow-xl` 9, `shadow-2xl` 9, `shadow-md` 6, `shadow` 2, one arbitrary). Seven radii (`rounded-sm` 34, `rounded-full` 33, `rounded-lg` 28, `rounded` 20, `rounded-xl` 10, `rounded-md` 8, `rounded-2xl` 3). The storefront is mostly square/`rounded-sm`; Login alone is `rounded-xl` (`pages/Login.jsx:103`); StoreFinder is `rounded-2xl`/`rounded-xl`/`rounded-lg` (`pages/StoreFinder.jsx:143,150,223`); OrderHistory is `rounded-lg`/`rounded-xl`/`rounded-2xl` (`pages/OrderHistory.jsx:111,228,346`).
11. **Pages that visibly came from different prompts.** Storefront = brown/cream serif. OrderHistory = gray/blue/slate SaaS (`text-blue-600`, `bg-slate-900`, `focus:ring-blue-500`: `pages/OrderHistory.jsx:98–135,242,265`). StoreFinder = black-and-white "boutique" (`pages/StoreFinder.jsx:123–153`). About = amber/yellow/red pastel cards on white with `font-bold` serif (`pages/About.jsx:8,22,63–81`). Organic and Wheat = a third hex palette. Login = green WhatsApp theme.
12. **Template copy that does not fit the product.** "Find a Boutique", "LOCATING BOUTIQUES…", "Experience our collection in person" for kirana stockists (`pages/StoreFinder.jsx:125,136–138`); "Our concierge will contact you", "a closed circle of connoisseurs", "life force", "the soul of the grain" (`pages/organic.jsx:245,308,351,368`); "Loading Pantry…" (`pages/shop.jsx:49`); "authentic flavors" for atta (`pages/Cart.jsx:24`, `pages/OrderSuccess.jsx:25`).
13. **Stock hero that is not the place.** The staged `hero-organic.jpg` is a sunset over rolling, treeless wheat hills, a landscape that does not look like the flat canal-irrigated fields of Sri Ganganagar; the home hero's alt text asserts "Rajasthan Fields" (`pages/Home.jsx:54`). For a brand whose whole pitch is "no adulteration", a borrowed landscape is the wrong first impression.

Not present, for the record: no purple/blue gradient hero, no glassmorphism cards (one `backdrop-blur` filter bar, `pages/shop.jsx:64`), no testimonial carousel, no fake star ratings.

### 1.3 Design tokens and consistency

**Colour.** Five brand tokens exist (`tailwind.config.js:10–14`) but usage by class family across `pages/` + `components/` is: `gray-*` 428, `parosa-dark` 121, `blue-*` 42, `green-*` 41, `amber-*` 35, `red-*` 32, `parosa-accent` 20, `parosa-bg` 18, `stone-*` 17, `slate-*` 13, `yellow-*` 11, `orange-*` 10, `purple-*` 8, `indigo-*` 3, `parosa-red` 2. So about 1 in 5 colour decisions uses a token. `parosa-muted` is never used. On top of that, 15 distinct raw hex values are hard-coded 109 times, led by `#B08968` (43), `#2C2420` (30), `#E6E2DD` (11), `#F9F7F2` (10).

There are at least six page backgrounds: `#F9F9F7` (body, `src/index.css:17`), `parosa-bg #FFFDF5` (shop, cart, checkout, PDP), `stone-50` (`pages/Home.jsx:34`), `#F9F7F2` (organic, wheat), `#F9F9F9` (`pages/StoreFinder.jsx:131`), `gray-50` (`pages/OrderHistory.jsx:98`), white (About). Three different "dark" values serve as ink: `#1A1A1A`, `#4A3728`, `#2C2420`, plus `gray-900`, `stone-900`, `slate-900`.

The CTA colour changes by page: brown `parosa-dark` (cards, cart), `amber-700` (home hero, `pages/Home.jsx:74`), `green-700` (login, `pages/Login.jsx:141`), `gray-900` (store finder), `slate-900` (order tracking), `#2C2420` and white (organic). Hover on the primary button goes to the tan accent, on which white text is 2.5:1 (`components/ProductCard.jsx:96`).

The naming itself is split: CSS variables are `--kesvi-*` (`src/index.css:17–18`), Tailwind tokens are `parosa-*`, package name is `kesvi-client`, the comment says "Custom Global Styles for Kesvi Brand" (`src/index.css:5`).

**Type scale.** There is none. Sizes in use run 7, 8, 9, 10, 11px arbitrary values plus the whole Tailwind ramp to `text-8xl`, picked per element. The same role gets different sizes: page h1 is `text-4xl md:text-7xl` on Home, `text-4xl md:text-5xl` on shop, `text-2xl md:text-4xl` on Cart, `text-3xl font-bold` in sans-looking weight on OrderHistory, `text-2xl` on Login. Section h2 on Home is `text-xl md:text-2xl` for one section and `text-2xl md:text-5xl` for another (`pages/Home.jsx:120,166`).

**Spacing.** Tailwind's 4px scale is used, but with no rhythm rules: section padding is `py-12 md:py-16`, `py-16`, `py-16 md:py-24`, `py-20 md:py-32`, `py-24`; container width alternates between `max-w-7xl`, `max-w-6xl`, `max-w-5xl`, `max-w-4xl` and gutters between `px-4`, `px-6`, `px-4 md:px-8`, `px-4 md:px-12`, `px-6 lg:px-24`. Product grid gap jumps from `gap-3`/`gap-4` on mobile to `gap-10` on desktop (`pages/shop.jsx:99`, `pages/Home.jsx:147`).

**Fixed-navbar offset is a magic number on every page**, and it is wrong on some. The nav is `fixed` and changes height on scroll (`py-5` → `py-3`, `components/Navbar.jsx:39–41`). Pages compensate individually: `pt-[60px] md:pt-[80px]` (Home), `pt-20` (shop header), `pt-20 md:pt-32` (PDP, Cart), `pt-28 md:pt-32` (Checkout), `pt-24` (Login, Distributor), `pt-28` (StoreFinder). OrderHistory has only `p-4 md:p-8` so its title sits under the navbar (`pages/OrderHistory.jsx:98`); the legal pages have `py-12` on mobile, which is less than the bar height (`pages/PrivacyPolicy.jsx:9`). The shop filter bar is `sticky top-[72px] md:top-[88px]` against a nav that shrinks, so a gap opens on scroll (`pages/shop.jsx:64`). The mobile drawer is pinned at `top-[60px]` (`Navbar.jsx:149`).

**Duplicated data.** The category list is hard-coded twice (`pages/Home.jsx:31`, `pages/shop.jsx:43`) and the Home page re-implements the shop grid with tabs instead of linking to it.

### 1.4 Typography

- Inter + Playfair Display, loaded twice with different weight sets: a `<link>` in `public/index.html:6` (Inter 300–700, Playfair 400/700/italic) and an `@import` in `src/index.css:6` (Inter 300–600, Playfair 400/600/italic). The `@import` sits after the `@tailwind` directives, which is not a valid position for `@import`; depending on the build it is either hoisted (a render-blocking second request) or dropped.
- `h1, h2, h3` are forced to Playfair globally (`src/index.css:30–32`) but `h4`/`h5` are not, so heading font depends on tag level; OrderHistory and Admin headings become bold Playfair by accident.
- No Devanagari at all, although the brand's own logotype, tagline and pack copy are Devanagari. "Parosa ka Bharosa", "Rajasthan ki Shan", "Shuddh Desi" are transliterated into Latin and then set in 8–10px tracked caps (`components/Navbar.jsx:57–59`, `pages/Home.jsx:63–64,100`). Neither Inter nor Playfair has Devanagari glyphs, so any Hindi product name coming from the database would fall back to a system font.
- The logo file uses a third typeface (a Lato-like sans, `public/logo192.png`) that appears nowhere else; the site wordmark is Playfair bold caps with `tracking-tighter` (`Navbar.jsx:54`), the footer wordmark is Playfair regular with `tracking-wide` (`components/Footer.jsx:16`). Three different wordmarks, none of them the pack logotype.
- Body copy is frequently 12–14px (`text-xs md:text-sm`, `pages/Home.jsx:167`); descriptions at 11px (`pages/Distributor.jsx:78`); trust labels at 8px (`pages/ProductDetails.jsx:220`). Prices, the most important number on a shop page, are `text-lg font-bold` Inter on the card and Playfair on the PDP (`ProductCard.jsx:82`, `ProductDetails.jsx:127`); no tabular figures.
- `leading-tight` on a two-line 72px serif headline plus `drop-shadow-lg` to rescue legibility over the photo (`pages/Home.jsx:67`).

### 1.5 Layout and grid

- Every section on Home, About and the story pages is a centred stack: label, heading, paragraph, button. No asymmetry, no column structure beyond "2-up image/text" and "3 cards".
- Home order: nav, then a red offer strip *below* the nav inside the page (`pages/Home.jsx:42`), stock hero with one generic line and one button, a brown USP band, a four-emoji trust row, then the full catalogue with client-side tabs, then a text block. No product is visible until roughly two and a half screens down on mobile. A staples shop should show product in the first screen.
- Product card: `aspect-[4/5]` with `object-cover` (`components/ProductCard.jsx:45,55`), which crops pack shots (the turmeric file is square; the atta bag is portrait); the PDP uses `object-contain` (`pages/ProductDetails.jsx:107`). The card has an image area on `bg-gray-50` behind images that carry their own white background, giving a white rectangle inside a grey rectangle.
- Card content stacks six things at equal weight: category, name, weight chip, price row with discount chip, full-width button. On a 2-column phone grid (`gap-3`) the full-width "ADD TO CART" bar at 12px tracked caps is cramped and the name is clamped to two lines.
- PDP is a single image and a short column: no gallery, no back-of-pack information (ingredients, net quantity, shelf life, FSSAI licence number, storage, MRP inclusive of taxes), no delivery estimate, no related products. The fallback description says "traditional stone-grinding" for any product including oil and spices (`pages/ProductDetails.jsx:140`).
- Breadcrumb's category link goes to `/shop` unfiltered and the breadcrumb is hidden on mobile (`ProductDetails.jsx:93–96`).
- Admin: fixed `w-64` sidebar with no collapse; unusable below tablet width (`pages/AdminDashboard.jsx:225`).

### 1.6 Imagery

- **Product shots are inconsistent in kind.** `products/turmeric.png` is a flat digital pack mock-up, 1560px square on white, 1.1 MB. `products/multigrain-atta.png` is a photograph of a real bag, 500px, soft edges, 184 KB. Side by side in a grid they will differ in sharpness, lighting, scale and margin. The atta file name says "multigrain" while the bag reads "Panchrattan Atta".
- **The logo asset is not usable.** `logo192.png` is actually ~1560px and 630 KB, `logo512.png` is the same file, and the pagdi inside it is a heavily upscaled, pixelated bitmap. The site does not use it at all; it sets "PAROSA" in type.
- **Stock and borrowed images** carry the story: hot-linked iStock and Unsplash (`pages/About.jsx:9,41`), a generic sunset field. The genuine material (mill, packing machine, lab, the two directors) is used small, at 80% opacity, inside dark hover-zoom tiles (`pages/About.jsx:104–139`).
- **No treatment rules**: no consistent crop, background, shadow or colour grade. Some images get `mix-blend-multiply` (`pages/WheatIngredient.jsx:105`), some a `-rotate-3` tilt with `drop-shadow-2xl` (`pages/organic.jsx:449`), most nothing.
- **Weights** (from AUDIT_CONTEXT): `mustardfield.png` 9.96 MB, `hero-organic-2.jpg` 6.03 MB (the organic page hero, `organic.jsx:24`), product PNGs 0.7–1.6 MB each, `packingmachine.png` 1.28 MB, `farmer-soil.png` 1.02 MB, `favicon.ico` 215 KB. No `width`/`height`, `loading="lazy"`, `srcSet` or modern formats anywhere in `src/`. A shop grid of ten products is roughly 10 MB of PNG.

### 1.7 Page-by-page hierarchy

**Navbar** (`components/Navbar.jsx`). Always white with `shadow-md`; padding animates on scroll, shifting layout (39–41). Four nav items at 10px; "Distributor" (B2B) sits second, ahead of the consumer story. Guest state shows "Track Order" and "Login" as two more 10px text links. The account menu opens on hover only (`group-hover`, 86–93), so it cannot be opened by keyboard or touch. Cart badge pulses forever (`animate-pulse`, 140). Search does nothing (79). Mobile drawer lists a phone number that differs from the footer (192).

**Footer** (`components/Footer.jsx`). Generic four-column dark footer (`#1a1a1a`). No FSSAI licence number, no GSTIN, no payment marks, no link to Refund/Shipping policy, About, Store Finder or Distributor, although those pages exist. Phone and email are plain text, not `tel:`/`mailto:` links (64–71). Newsletter field has no label and no action (78–85).

**Home** (`pages/Home.jsx`). Covered above. Headline "Unadulterated. Purest Quality." says nothing specific; the specific, ownable facts (1482 wheat, Sri Ganganagar mustard, Salem turmeric, Jodhpur chilli, Kota coriander: `pages/About.jsx:67,76,85`) are buried on the About page. Trust row items have `cursor-pointer` and hover colour but are not links (105). "Sourced from Best Places" is filler (101). The spinner is the only loading state (143–145).

**Shop** (`pages/shop.jsx`). Whole page replaced by a centred spinner while loading (45–52). Header "The Parosa Store" with a tan 10px subtitle at 0.4em tracking (57–58; tan on white is 2.5:1). Filter is a row of 10px text buttons; active state is red text with underline. Sort is an unstyled native select with `outline-none` (85–93). No product count, no empty-category guidance beyond one italic line. "Animal Feed" and "Graded Wheat" sit as peers of kitchen staples with no B2B/B2C separation.

**ProductCard** (`components/ProductCard.jsx`). See 1.5. Tag chip is `red-700` rather than the `parosa-red` token (47). Discount chip is green-600 on green-50 at 10px (3.15:1). Adding to cart from the card gives no feedback at all: no toast, no state change, only a pulsing badge far away in the nav (27–39). It always adds the first variant silently.

**ProductDetails** (`pages/ProductDetails.jsx`). Reasonable skeleton: image, title, price, description, size chips, quantity + button, three badges. Weaknesses: one image; image hover scale is the only "effect" (107); no saving shown although original price is struck through; size chips do not show per-size price; the action row is `sticky bottom-0` inside the column, not a real mobile buy bar (168); three badges in three unrelated colours (green, blue, amber: 195–197) with 8px labels; toast reads "Added to Cart successfully!" while the button says "Add to Shopping Bag" on desktop and "Add to Cart" on mobile (186–187, 209).

**Cart** (`pages/Cart.jsx`). Clear structure and the mobile sticky bar is the right idea (171–184). Issues: title "Shopping Bag" vs "Cart" elsewhere; empty state text; remove control is a `gray-300` icon (1.47:1) with no label and no undo (74–79, 120–125); quantity buttons are about 26px square (100–114); no progress toward the ₹399 free-shipping threshold, which is the single most useful nudge the brand has; an empty "payment icons" container left in (161–163).

**Checkout** (`pages/Checkout.jsx`). Two columns: form left, summary + payment right; on mobile the payment choice and button come after the whole summary. Labels are not associated with inputs (no `htmlFor`/`id`, 227–271). Phone and pincode are `type="text"` with no `inputMode`, `autocomplete` or pattern (233, 258). Nine `alert()` calls deliver validation, coupon and payment messages. COD is pre-selected and silently adds ₹50; the button reads "Pay ₹…" even for COD (18, 56, 380). Country is a disabled field taking half a row (269–272). Section headings pair an icon with serif text; Razorpay sheet is amber and titled "Dhayal Industries", not Parosa (143, 171).

**Login** (`pages/Login.jsx`). Card with tabs "WhatsApp / Email". Underline-only inputs with `focus:outline-none` and no focus style on the email form (173–182). OTP boxes are `type="text"`, no `inputMode="numeric"` or `autocomplete="one-time-code"` (148–155). "OTP sent to WhatsApp!" arrives as a browser alert (35). No resend, no timer.

**OrderHistory** (`pages/OrderHistory.jsx`). A different product visually (see 1.2 #11). Copy "Track, return, or buy things again." is Amazon's line and promises features that are not there (105). Order status has no visual timeline. Title is hidden under the navbar (98).

**OrderSuccess** (`pages/OrderSuccess.jsx`). Green tick in a circle, raw database id in monospace, one button. "Order ID missing in URL" is shown to customers (44). `Copy` icon imported but no copy action (3). No summary, no delivery expectation, no link to track the order.

**About** (`pages/About.jsx`). The best content on the site, presented in the weakest template: stock-photo hero at 20% opacity, pastel emoji cards, dark "infrastructure" tiles with hover zoom, a "Leadership" block with circular avatars and `shadow-lg`. No navbar offset. Headline "Rooted in Soil, Driven by Trust." is generic; the real story (a farmer who started milling in 2017) is in paragraph three.

**Organic** (`pages/organic.jsx`). A luxury-subscription landing page grafted on. Second nav (D2). 100vh stock hero at 6 MB. Six consecutive scroll-reveal sections. Scarcity meter that defaults to "80 slots left" with a hard-coded 20 accepted before the API answers, and stays that way if the request fails (619–634). Badges "Certified Organic", "Fair Trade", "Zero Pesticide" presented as certifications with a shield icon and no certificate reference (605–609): a credibility and compliance risk for the owner to resolve, not a styling matter. "No cancellation. No monthly billing. Commitment required." (591) with no price shown anywhere.

**WheatIngredient** (`pages/WheatIngredient.jsx`). A 400vh scrollytelling piece around a crude three-path SVG. Not linked from the nav or footer. Text panels alternate left/right and are centred on mobile over the sticky graphic, so text sits on top of the drawing (188–248). `FloatingLabel` renders only a hairline (286–299). CTA is a dead route (257); the product link is hard-coded to `/product/brown-atta` (111).

**StoreFinder** (`pages/StoreFinder.jsx`). Functionally the most complete page (locate, pick city, sorted list). Wrong voice ("Boutique") and a third visual language. Whole store card is one link to Google Maps; the phone number inside it is not a `tel:` link (249). Not linked from nav or footer.

**Distributor** (`pages/Distributor.jsx`). Sensible 4/8 split. Underline inputs with `outline-none`; placeholders double as examples; "Distributor Portal" overstates a single enquiry form; button text "Registering…" while loading (155). Sits at position two in the consumer nav.

**Policies** (`pages/PrivacyPolicy.jsx`, `Terms.jsx`, `RefundPolicy.jsx`, `ShippingPolicy.jsx`). One white card on cream, 896px wide, so line length runs past 100 characters on desktop. Default blue links (`text-blue-600`). Citation markers visible (D1). Refund/Shipping not linked from the footer.

**AdminDashboard** (`pages/AdminDashboard.jsx`). Slate/blue/indigo generic admin; acceptable for an internal tool. Problems are practical: fixed sidebar, tables with horizontal scroll only, `window.confirm` and seven `alert()` calls for every result (61, 78, 81, 102, 121, 133, 135, 149), 10px action text (392). Lowest priority; bring onto shared tokens and components late.

### 1.8 Mobile

- Tap targets well under 44px: nav icons are bare 20px glyphs (`Navbar.jsx:79,137`), menu button `p-1` (46), cart remove `p-1` around a 16px icon (`Cart.jsx:122`), quantity steppers 26–32px (`Cart.jsx:100–114`, `ProductDetails.jsx:172–174`), filter tabs are 10px text with `pb-1` (`Home.jsx:130`, `shop.jsx:73`), footer social icons 34px.
- Text sizes that are illegible on a budget Android phone outdoors: 7px tagline, 8–9px labels, 10px navigation and buttons.
- Category tabs wrap to three centred rows on Home (`flex-wrap justify-center`, `Home.jsx:125`) but scroll horizontally with hidden scrollbar on shop (`shop.jsx:68`): two behaviours for the same control, and no scroll affordance on the second.
- `fixed` full-page background pattern layer (`Home.jsx:37`) and `h-screen` / `h-[80vh]` heroes ignore mobile browser chrome (no `dvh`).
- Sticky filter bar plus fixed nav consume about 150px of a 640px viewport on shop.
- Organic and Wheat pages are very long on mobile (the wheat page is 400vh of scroll plus hero and footer) with overlapping text and art.
- No bottom buy bar on PDP; no safe-area padding on the cart bar (`Cart.jsx:171`).

### 1.9 Motion: what exists, and what is gratuitous

| Motion | Where | Verdict |
|---|---|---|
| CSS `fadeIn` 1s on hero text | `Home.jsx:60`, `tailwind.config.js:28` | Slow; fine as part of one designed load sequence |
| Card image `scale-105` over 700ms + `hover:shadow-xl` | `ProductCard.jsx:42,55` | Generic; scaling a cropped pack shot reveals nothing |
| Navbar padding transition on scroll | `Navbar.jsx:39–41` | Remove: causes layout shift and breaks sticky offsets |
| Cart badge `animate-pulse` forever | `Navbar.jsx:140` | Remove: perpetual motion on a persistent element |
| "Loading…" text with `animate-pulse` | `shop.jsx:49`, `ProductDetails.jsx:71`, `Cart.jsx:12` | Replace with skeletons |
| PDP toast slide | `ProductDetails.jsx:205` | Keep the idea; it is the only add-to-cart feedback on the site |
| Scroll progress bar | `organic.jsx:262–270` | Remove |
| Infinite bouncing chevron/arrow | `organic.jsx:322–328`, `WheatIngredient.jsx:154–160` | Remove |
| `whileInView` fade/slide on every section, including sideways slides | `organic.jsx:341–360,390–393,438–457` | Gratuitous; this is the "every section fades up" tell |
| Story images `hover:scale-105` over 2s, `-rotate-3 → 0` pack, `whileHover y:-5` plan card | `organic.jsx:348,449,558` | Remove |
| Scroll-driven grain | `WheatIngredient.jsx:120–183` | The one idea with a reason to exist, but implemented by calling `setState` on every scroll frame (273–280), which re-renders React continuously; and `useTransform` is called inside JSX (173, 195, 215, 233) |
| Store card lift + shadow on hover | `StoreFinder.jsx:223` | Unnecessary |
| Intended modal/OTP entrance animations | `Login.jsx:146`, `OrderHistory.jsx:273,346`, `AdminDashboard.jsx:635` | Never run (D7) |

There is no `prefers-reduced-motion` handling anywhere except the unused CRA rule in `App.css:10`. framer-motion is imported by only two pages (`organic.jsx:3`, `WheatIngredient.jsx:2`); the shop, card, PDP and cart, where the owner wants "product effects", have none.

### 1.10 Accessibility

- **Contrast failures (WCAG AA, computed).** `gray-400` on white 2.54:1, used for category labels, "Pack Size", form labels, struck prices (`ProductCard.jsx:62,85`; `ProductDetails.jsx:146`; `Distributor.jsx:98`). Tan accent `#C59D5F` on white 2.51:1 as text (`Navbar.jsx:57`, `shop.jsx:58`) and as button hover background under white text. `#B08968` on `#F9F7F2` 2.96:1 for labels across the story pages. `gray-300` icons 1.47:1 (`Cart.jsx:76,122`). `amber-600` text 3.1–3.2:1 (`Home.jsx:119`, `About.jsx:25,162`). `gray-500`/`gray-600` text on the `#1a1a1a` footer 3.6:1 and 2.3:1 (`Footer.jsx:76,81,92`). `white/30` and `white/40` text on the dark membership panel (`organic.jsx:530,551`). `stone-400` inactive tabs 2.41:1 (`Home.jsx:133`). All of these are also at 9–10px, where the requirement is 4.5:1.
- **Focus.** 30 uses of `outline-none`/`focus:outline-none` and zero `focus-visible` styles. Underline inputs change only border colour, some not even that (`Login.jsx:173–182`).
- **Names and labels.** Two `aria-*`/`htmlFor`/`role` attributes in the entire client. Icon-only buttons have no accessible name: menu, search, cart link, logout, remove, quantity ±, modal close (`Navbar.jsx:45,79,137,162`; `Cart.jsx:74,100,109,120`; `organic.jsx:152`). No form label is programmatically tied to its input on Checkout, Login, Distributor or the membership modal.
- **Keyboard.** Account dropdown is hover-only. Modals (`organic.jsx:139–254`, OrderHistory, Admin) have no focus trap, no Escape handling, no `role="dialog"`, no focus return. Mobile drawer stays in the tab order while off-screen (`Navbar.jsx:149`). No skip link.
- **Semantics.** `<button>` nested inside `<Link>` (`Home.jsx:73–77`). Trust items use `h5` after `h1`→`h3` (`Home.jsx:109`); section labels on About are `h2` and the real heading `h3` (`About.jsx:25–26`). Shop has a `<main>` inside the app's `<main>` (`shop.jsx:98`, `App.js:72`). Status messages (toast, errors) have no live region.
- **Alt text.** Product images use the product name (acceptable). Decorative overlays are fine. The hero alt asserts a location the image may not show (`Home.jsx:54`); order thumbnails have empty alt next to no text alternative in one modal (`OrderHistory.jsx:398`).
- **Language.** `<html lang="en">` with romanised Hindi; when Devanagari is added, wrap it in `lang="hi"`.
- **Motion.** Infinite animations and scroll-jacked length with no reduced-motion path (1.9).

### 1.11 UX copy

- Vocabulary drifts for the same thing: Cart / Shopping Bag; Login / Sign In / Login / Register / "Verify & Login"; Shop All / All Products / The Parosa Store; Track Order / My Orders / Your Orders; Wheat Flour / Stone Ground Atta / Premium Atta / Atta.
- Claims are absolute and unsupported in the interface: "100% No Adulteration Policy", "Lab Tested", "Zero Chemicals", "100% Pure", "Certified Organic", "Fair Trade" (`Home.jsx:86,91,102`; `ProductDetails.jsx:195`; `organic.jsx:605`). The packs print "An ISO 9001:2008 & ISO 22000:2005 Certified Company"; the site never mentions it, nor an FSSAI number. Use the claims the business can document, and show the document.
- Errors are browser alerts, some with developer wording: "Razorpay SDK failed to load", "Order Creation Failed: Server Error", "Order ID missing in URL" (`Checkout.jsx:106,118`; `OrderSuccess.jsx:44`).
- Empty states set a mood instead of pointing to an action: "Looks like you haven't added any authentic flavors yet." (`Cart.jsx:24`).
- Button labels do not say what happens: "Submit Partnership Request" then "Registering…"; "Pay ₹X" for cash on delivery; "Close Window".
- `<noscript>` contains a slogan instead of telling the visitor JavaScript is required (`public/index.html:20`).

### 1.12 Design-owned performance

- Images: see 1.6. Target after the image pass: product tile ≤ 40 KB (AVIF, 480px) and ≤ 120 KB for the PDP 1200px image; any hero ≤ 180 KB; favicon ≤ 10 KB.
- Fonts: two families requested twice (1.4). Target: one variable family, self-hosted, Latin subset preloaded, Devanagari subset loaded via `unicode-range`, `font-display: swap`, with size-adjusted fallback to avoid reflow.
- Third-party requests on first paint: Google Fonts, transparenttextures.com, Unsplash/iStock on About, and the Razorpay script on every page (`public/index.html:23`) although Checkout also injects it itself (`Checkout.jsx:34–42`).
- The whole app is one bundle: framer-motion, qrcode and the 40 KB admin page load for a visitor who only wants haldi. Route-level `React.lazy` is cheap and belongs with the page-transition work.
- Layout shift: no image dimensions; navbar height change; content replaced by full-screen spinners then by the page.

---

## 2. DESIGN DIRECTION

### 2.1 Concept: "Pagdi ke Rang" (the colours of the turban)

The brand already owns a colour system and does not know it. Its mark is a Rajasthani pagdi wound from yellow, red, blue and green cloth; its packs are colour-coded the same way (sky-blue atta bag, turmeric-yellow pouch, and by the file names a red chilli line and a mustard line). The direction is to make the website behave like a freshly limewashed kirana shelf stocked with those packs: bright white walls, deep indigo ink like hand-painted shop lettering, and each product standing on a flat field of its own pack colour.

It is premium through precision (exact type, exact alignment, real facts, real photographs), not through beige. It is honest because nothing on screen pretends to be anything other than a packaged staple from Sri Ganganagar district.

What this direction deliberately is not: cream and serif "artisanal", dark-mode luxury, editorial newspaper, or pastel rounded cards.

**Where the boldness is spent:** one place only, the colour-field product tile with a large, clean pack cut-out. Everything around it (navigation, forms, checkout, footer) stays quiet: white, indigo, one typeface.

### 2.2 Palette

Names are Hindi so the team stops saying "gray-400". All text pairings below were computed for contrast.

| Token | Hex | Role | Notes |
|---|---|---|---|
| `neel` (indigo) | `#1D2B4F` | All text, primary buttons, nav text, footer ground | 13.9:1 on white. This replaces every brown/black/slate. |
| `chuna` (limewash) | `#FFFFFF` | Page and surface | Pure white on purpose; no cream. |
| `dhundh` (haze) | `#EEF1F6` | Secondary surface, skeletons, input fill, dividers at 100% | A 6% indigo tint, so neutrals belong to the ink rather than to beige. neel on it 12.3:1. |
| `slate` | `#5B6478` | Secondary text only | 5.9:1 on white, 5.2:1 on dhundh. The only grey. |
| `haldi` (turmeric) | `#F2B705` | Brand accent; spice (haldi) tiles; primary highlight | Text on it is always neel (7.7:1). Never white text on haldi; never haldi text on white. |
| `mirch` (chilli) | `#C4231C` | Chilli tiles; offers and price-drop; errors | White text 5.8:1; as text on white 5.8:1. |
| `aasmani` (sky) | `#3FA4DE` | Atta tiles (matches the bag) | neel text 5.0:1. Fields only, never text. |
| `dhania` (coriander) | `#2F7D4F` | Coriander tiles; veg mark; success | White text 5.0:1. |
| `sarson` (mustard) | `#E08A00` | Mustard oil tiles | neel text 5.2:1. Fields only. |
| `focus` | `#1257D6` | Focus ring only | 6.3:1 on white; 3px ring + 2px white offset. |

Rules:
- A screen uses white + neel + at most the category colours of the products actually shown. Chrome (nav, footer, forms, checkout) is white/neel/dhundh only.
- Category colour is data, not decoration: defined once in `src/data/categories.js` and looked up by product category. Graded wheat and animal feed (B2B) get dhundh tiles, not a colour, so they read as trade goods.
- Sample the exact pack colours from the owner's print files and adjust haldi/aasmani/mirch to match within the contrast limits above.
- No gradients. No opacity-tinted text. No colour outside this table; implement by replacing Tailwind's `theme.colors` rather than extending it, so `gray-400` simply fails to compile.

### 2.3 Typography

**One family, two scripts: Anek Latin + Anek Devanagari** (Ek Type, Google Fonts, open licence; variable with weight and width axes; confirm axis ranges when self-hosting).

Why this and not the obvious choices: it was drawn in India as one design across Indian scripts, so Latin and Devanagari share colour and proportion on the same line; and its width axis gives the look of mandi rate boards and painted shop fascias (condensed, heavy) from the same family that sets comfortable body text at normal width. Hierarchy comes from width and weight, not from switching typeface.

| Role | Setting | Size (mobile → desktop) |
|---|---|---|
| Display (hero, category headers) | wdth 80, wght 750, line-height 0.95, tracking −0.01em | 48 → 96px |
| H1 page title | wdth 85, wght 700, lh 1.05 | 36 → 60px |
| H2 section | wdth 90, wght 700, lh 1.1 | 24 → 36px |
| H3 / product name | wdth 100, wght 600, lh 1.25 | 18 → 21px |
| Body | wdth 100, wght 400, lh 1.55 | 16 → 18px |
| Small / meta | wdth 100, wght 500, lh 1.4 | 14px (12px absolute floor, legal captions only) |
| Price | wdth 85, wght 700, tabular figures | 21px card, 36 → 48px PDP |
| Button | wdth 100, wght 600, sentence case | 16px |

Scale: 12, 14, 16, 18, 21, 24, 36, 48, 60, 72, 96 (the classical typographic scale). Nothing between steps.

Rules:
- Sentence case everywhere. No all-caps labels, no letter-spaced labels. If a label is needed it is 14px medium in slate.
- Devanagari is used where the brand speaks in its own voice: the logotype, "परोसा का भरोसा", "राजस्थान की शान", category names shown bilingually (हल्दी / Turmeric). Set Devanagari 5–8% larger than adjacent Latin and with line-height ≥ 1.5 to clear matras; mark with `lang="hi"`.
- No italic or second colour inside a headline.
- Measure 45–75 characters; legal pages capped at 68ch.
- The pack logotype (heavy calligraphic परोसा) remains the logo and is redrawn as vector; it is never re-typeset in the web font. If the owner wants a display face nearer to it for campaign headlines later, Rozha One is the closest open option, but it is not part of the base system.
- Fallback if Anek body proves too characterful in long legal text: Mukta (same foundry, same scripts) for body only. Decide after seeing the Privacy page set in both.

### 2.4 Grid and spacing

- Spacing scale (px): 4, 8, 12, 16, 24, 32, 48, 64, 96, 128. Section rhythm: 64 mobile / 96 desktop between sections; 24 / 32 inside components.
- Container: 1200px max, gutters 16 (mobile) / 24 (tablet) / 32 (desktop). One container component; no per-page `max-w-*`.
- 12 columns desktop, 4 columns mobile, 16/24px gutters. Product grid: 2 / 3 / 4 columns with 12 / 16 / 24px gaps.
- Left-aligned by default. Centre alignment is reserved for the order-confirmation stamp and empty states.
- Layout asymmetry is allowed and expected: 7/5 and 8/4 splits, product fields bleeding to the viewport edge on mobile.
- Header height is a token (`--header-h: 56px` mobile, `64px` desktop), constant on scroll; the layout shell applies the offset once.

### 2.5 Radii and elevation

- Radii: `0` for colour fields, product tiles, images and page sections; `6px` for controls (buttons, inputs, chips, toasts); full round only for the cart count and the veg mark. Three values, each tied to a kind of object.
- Elevation: none on in-flow elements. Separation is by colour field or a 1px dhundh rule. One shadow token for things that float above the page (drawer, sheet, toast, sticky buy bar): `0 8px 24px rgba(29,43,79,0.14)` (indigo-tinted, not grey).
- The only "shadow" on products is a soft contact shadow under the pack, baked into the tile as a blurred ellipse so the pack sits on the field.

### 2.6 Photography and illustration

- **Packs:** real photographs of the real packs, front-on, same camera height and scale rule (pack height = 78% of tile height, baseline aligned), cut out, placed on the category colour field with the contact shadow. Square 1:1 tiles in grids; 4:5 on the PDP gallery. Back-of-pack and a pour/texture shot per product in the gallery.
- **Ingredient:** top-down macro of the actual contents (haldi powder, wheat grain, mustard seed, oil in a steel katori) on the same colour field. These are used as the second gallery image and as full-bleed bands.
- **Place and people:** the mill, the packing line, the lab, the two directors, the mandi. Shot in daylight, uncropped faces, no stock. Treated full colour at 100% opacity with a caption stating what and where ("Packing line, Sri Vijaynagar unit"). No dark overlays, no hover zoom.
- **Illustration:** one motif only, the leheriya (diagonal tie-dye stripe of the pagdi) in haldi/mirch/aasmani/dhania, used as an 8px band in exactly three places: under the header, at the top of the footer, across the order-confirmation stamp. No other pattern, no mandala, no paisley, no arabesque texture.
- **No sunset wheat fields** unless it is the owner's own field, in which case it is captioned.

### 2.7 Iconography

- lucide-react stays for interface actions only (menu, search, cart, account, close, chevrons, plus/minus, trash, truck for delivery). Stroke 1.75, 20px in 44px hit areas, colour neel.
- No emoji. No icon-in-circle feature rows. Trust statements become a typeset "back of pack" table: FSSAI licence no., ISO certifications as printed on the pack, origin, mill date/batch if available, lab report link.
- Indian regulatory marks drawn properly as SVG: the green veg mark, and the FSSAI logo with licence number in the footer and on the PDP.

### 2.8 Rules that keep it from looking templated

1. Every product-category colour comes from a pack. If a colour is on screen, a pack of that colour is on screen.
2. No eyebrow labels, no all-caps, no tracking utilities, no italic accent words, no "→" appended to links.
3. No centred label-heading-paragraph-button stacks. Each section has a different job and a different layout: shelf, proof table, origin map, story.
4. No box-shadows or borders around cards; products sit on fields.
5. Numbers are real and specific: "1482 wheat", "Milled in Sri Vijaynagar", "₹399 for free delivery", not "Premium Quality".
6. Hindi where the brand speaks, English where the interface instructs. Never romanised Hindi in caps.
7. One orchestrated entrance per page at most (section 3). Motion otherwise answers a user action.
8. Copy is written in a shopkeeper's voice: short, concrete, a little proud. "Haldi from Salem. Nothing added." not "Experience ancestral purity".
9. Nothing borrowed: no stock photo, no hot-linked asset, no texture from a pattern site.
10. One name for each thing (see glossary in 5, Phase 0).

### 2.9 Page concepts in brief

```
HOME (mobile)                          HOME (desktop, 12 col)
+----------------------------+         +--------------------------------------------------+
| logo        search  cart   |         | परोसा logo   Atta Spices Oil  Our mill    search cart |
|=== leheriya band ==========|         |=== leheriya band ================================|
| परोसा का भरोसा               |         | परोसा का            |  [atta bag]  [haldi]  [oil]     |
| (display, neel on haldi)   |         | भरोसा               |   on aasmani  on haldi on sarson|
| Atta, masale and sarson    |         | Atta, masale, oil  |   (three colour fields, packs  |
| tel from our own mill.     |         | from our own mill. |    rise into place on load)    |
| [ Shop staples ]           |         | [Shop staples]     |                                |
| [atta][haldi]  <- 2 tiles  |         +--------------------------------------------------+
| peek, swipeable            |         | Atta ------------------------------ See all atta |
+----------------------------+         | [tile][tile][tile][tile]                         |
| Atta            See all    |         | Spices ---------------------------- See all      |
| [tile][tile] ->            |         | [tile][tile][tile][tile]                         |
| Spices          See all    |         +--------------------------------------------------+
| [tile][tile] ->            |         | Where it comes from: 5/7 split, origin list with  |
+----------------------------+         | real photo: Salem haldi, Jodhpur mirch, Kota...  |
| Where it comes from        |         +--------------------------------------------------+
| Proof (FSSAI, ISO, lab)    |         | Proof table  |  Founder note + portrait          |
+----------------------------+         +--------------------------------------------------+
```

```
PRODUCT TILE                    PDP (mobile)
+--------------------+          +----------------------------+
|                    |          | [gallery on colour field]  |
|   [pack cut-out]   | field    |  o o o   (snap, pinch zoom)|
|   ___shadow___     | colour   +----------------------------+
+--------------------+          | हल्दी  Turmeric powder       |
| Turmeric powder    |          | ₹120  ₹150  Save ₹30       |
| 500 g              |          | [200 g][500 g][1 kg]       |
| ₹120  ₹150    [+]  |          | Free delivery over ₹399    |
+--------------------+          | Back of pack (table)       |
                                | Where it comes from        |
                                +----------------------------+
                                | ₹120 · 500 g   [Add to cart]|  <- sticky buy bar
                                +----------------------------+
```

- **Shop:** page title + count ("24 products"), category chips that show their colour as a small swatch, sort as a proper control, tiles. Category pages get a short origin line under the title. Filter state lives in the URL (`?cat=`) so footer links work.
- **Cart / Checkout:** white and neel only. Free-delivery progress line. Checkout becomes a single column on mobile in the order: contact, address, payment, summary, pay; summary collapses to a tappable total at the top.
- **Order success:** a rubber-stamp style "Order placed" mark with the leheriya band, short order number, what happens next, track-order link.
- **About ("Our mill"):** opens with the founder portrait and the 2017 fact, then mill/packing/lab photographs at full size with captions, then origins, then proof.
- **Organic membership and Wheat ingredient:** fold into the system (same nav, same type, same palette). Recommend the owner decide whether the membership programme is live; if it is, it becomes a plain, well-set product page with a real price and real availability. The wheat anatomy becomes a section inside the atta category/PDP rather than an orphan page.
- **StoreFinder ("Find a shop near you"), Distributor ("Stock Parosa"), policies:** shared form and list components; policies as plain long-form text at 68ch.
- **Admin:** same tokens and controls, dense tables, no brand decoration.

---

## 3. MOTION AND PRODUCT EFFECTS SPEC

### 3.1 Motion tokens (one file: `src/lib/motion.js` + CSS variables)

| Token | Value | Use |
|---|---|---|
| `dur-1` | 120ms | press, colour, small state |
| `dur-2` | 200ms | chips, toasts, crossfades |
| `dur-3` | 320ms | sheets, drawers, layout moves |
| `dur-4` | 480ms | the hero sequence, fly-to-cart |
| `ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` | anything entering or responding |
| `ease-in` | `cubic-bezier(0.5, 0, 0.75, 0)` | anything leaving |
| `spring-press` | stiffness 420, damping 32 | button press, badge bump |
| `spring-settle` | stiffness 220, damping 26 | packs settling, tilt return |

Only `transform` and `opacity` are animated (plus `clip-path` for the field wipe). Wrap the app in framer-motion's `<MotionConfig reducedMotion="user">` and add a global CSS guard:
`@media (prefers-reduced-motion: reduce) { *, ::before, ::after { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; scroll-behavior: auto !important; } }`
Hover effects are gated with `@media (hover: hover) and (pointer: fine)`.

### 3.2 Effects

| # | Effect | Where | Technique | Timing | Reduced motion |
|---|---|---|---|---|---|
| 1 | **Shelf arrival** (the one orchestrated moment) | Home hero, first visit of the session | Colour fields wipe up via `clip-path: inset()`; then each pack translates from y+40 with 2° rotation to rest, staggered; headline is static from first paint (it is the LCP element) | Fields 320ms ease-out, stagger 60ms; packs 480ms spring-settle, stagger 80ms; total under 900ms | Everything rendered in final position; no wipe |
| 2 | **Tile lift** | ProductTile on hover/focus (pointer devices) | CSS: pack `translateY(-6px) rotate(-1.5deg)`; contact shadow scales to 0.85 and fades to 60%; quick-add button fades in. The field does not scale, nothing gets a box-shadow | 200ms ease-out in, 160ms out | Only the quick-add appears (opacity) |
| 3 | **Pack tilt** | PDP main image only, desktop pointer | framer-motion `useMotionValue` for pointer x/y → `rotateX/rotateY` max 6°, `perspective: 900px`, spring-settle on leave | follows pointer; return 320ms | Disabled |
| 4 | **Gallery** | PDP | Mobile: native CSS scroll-snap carousel with dot indicators and pinch-zoom in a full-screen sheet. Desktop: thumbnail rail; main image crossfades; active thumbnail marker moves with `layoutId` | crossfade 200ms; marker 320ms | Instant swap |
| 5 | **Inspect zoom** | PDP main image, desktop hover/click | CSS: 2× image in an overflow-hidden frame, `transform-origin` bound to pointer position via CSS variables; click toggles for keyboard/touch | zoom in 200ms ease-out | Click-to-open static large image; no pointer tracking |
| 6 | **Size switch** | PDP variant chips | Selected-chip background slides with `layoutId`; price digits roll vertically (old up and out, new in); pack scales between sizes (e.g. 0.88 for 200 g, 1.0 for 1 kg) so size difference is felt | chip 200ms; price 200ms; pack 320ms spring-settle | Chip and price swap instantly; pack does not scale |
| 7 | **Add to cart confirmation** | Tile quick-add, PDP button, sticky buy bar | Button label morphs: "Add to cart" → tick + "Added" → "View cart" (AnimatePresence, `mode="wait"`). A 56px clone of the pack image travels on a shallow arc to the header cart icon (measure both rects, animate x/y/scale 1→0.3, opacity out in the last 20%). Cart count bumps scale 1→1.25→1 on arrival. A polite live region announces "Turmeric powder 500 g added to cart" | press 120ms; label 200ms each; flight 480ms ease-out; bump spring-press. "Added" holds 1.6s | No flight, no bump; label change and live-region announcement only |
| 8 | **Mini cart sheet** | Opens from the cart icon; on mobile after the first add in a session | Sheet from right (desktop) or bottom (mobile), scrim fades; focus trapped; Escape closes; line items animate height on add/remove with undo | 320ms ease-out in, 200ms ease-in out | Fade only |
| 9 | **Free-delivery meter** | Cart, mini cart, sticky bar | 4px line whose `scaleX` tracks subtotal ÷ 399; text "₹74 more for free delivery" → "Free delivery unlocked"; turns dhania at 100% | 320ms ease-out on change | Width updates instantly |
| 10 | **Sticky buy bar** | PDP mobile (and desktop when the main button scrolls out) | IntersectionObserver on the main CTA; bar slides up from the bottom edge with safe-area padding; shows size, price, button | 200ms ease-out in, 160ms ease-in out | Appears without slide |
| 11 | **Filter and sort reflow** | Shop grid | framer-motion `layout` on tiles with `AnimatePresence mode="popLayout"`; exiting tiles fade, remaining tiles glide. Skip when more than 24 tiles change | 200ms fade, 320ms layout | Instant re-render |
| 12 | **Tile to PDP continuity** | Shop/Home → PDP | Preferred: View Transitions API with `view-transition-name` on the pack image and colour field. react-router v7 exposes this as a `viewTransition` prop on `Link`, but only under a data router, so it requires moving from `<BrowserRouter>` (`App.js:106`) to `createBrowserRouter`; confirm in engineering. Fallback: plain 160ms crossfade of the route outlet. Do not build a framer-motion shared-layout router for this | 320ms ease-out | Browser skips the transition |
| 13 | **Skeletons** | Shop, Home rails, PDP, Cart, Orders | Tile-shaped dhundh blocks at the exact final dimensions (no layout shift); a single diagonal sheen via CSS `background-position` animation. Shown only if loading exceeds 150ms, then for at least 300ms to avoid flicker. Replaces every spinner and "Loading…" text | sheen 1.4s linear loop | Static blocks, no sheen |
| 14 | **Origin strip** | Home "Where it comes from", PDP origin section | The only scroll-linked piece on shopping pages: as the section passes, the place name and ingredient photo for each origin crossfade (scroll progress → motion values → opacity/transform; no React state per frame). Height ≤ 150vh | scroll-driven | Rendered as a normal stacked list |
| 15 | **Grain anatomy (rebuild)** | Atta category/PDP section replacing `WheatIngredient.jsx` | Redrawn grain illustration; three layers driven directly by `useTransform` on `scrollYProgress` (no `setState`); text beside the art on desktop, below it on mobile; ≤ 200vh | scroll-driven with `useSpring` damping 30 | Static labelled diagram |
| 16 | **Order stamp** | OrderSuccess | "Order placed" stamp scales 1.15→1 with 4° rotation settle; leheriya band wipes in beneath. One shot. No confetti | 320ms spring-settle; band 320ms | Static |
| 17 | **Form feedback** | Checkout, Login, Distributor, StoreFinder | Inline error text fades in under the field; payment-method panel expands by height; submit button shows inline progress and keeps its width; OTP boxes advance focus | 120–200ms | Instant |
| 18 | **Navigation** | Header, mobile menu | Header never changes size. Mobile menu is a full-height sheet (320ms). Account menu opens on click with 120ms fade/4px offset | as stated | Fade only |

### 3.3 What not to animate

- Text blocks, headings and sections on scroll. No fade-up-on-enter anywhere outside items 1, 14, 15.
- Prices on page load, discount chips, or any "attention" wiggle. Offers are static.
- Anything infinite: no pulsing badge, no bouncing scroll hints, no looping shimmer once content is loaded.
- Checkout fields, legal pages, admin tables.
- Header size, background or position.
- Background images (no parallax, no Ken Burns).
- Story photographs on hover.
- Scroll itself: no smooth-scroll libraries, no scroll progress bars, no scroll-jacking beyond the two bounded sticky sections.
- Page transitions longer than 320ms, and no transition at all into Cart or Checkout.

---

## 4. HUGGING FACE USAGE PLAN

Hugging Face is the right tool for cleaning and unifying the product imagery, which is the largest single lever on how "designed" the shop looks. It is the wrong tool for inventing the product. The plan below keeps those apart.

Models and Spaces checked on the Hub on 2026-11-12 through the connector (licences as listed on the model cards; re-check before use because licences change):

| Purpose | Model / Space | Licence shown | Use |
|---|---|---|---|
| Background removal | `ZhengPeng7/BiRefNet` (model, MIT); Space `not-lain/background-removal` (tagged as an MCP server) and `ZhengPeng7/BiRefNet_demo` | MIT | Default for all pack cut-outs |
| Background removal (alternative) | `briaai/RMBG-2.0`, Space `briaai/BRIA-RMBG-2.0` | "other", gated | Do not use for the shop without confirming commercial terms |
| Texture / backdrop generation | `black-forest-labs/FLUX.1-schnell` (model + official Space) | Apache-2.0 | Abstract ingredient textures and backdrops |
| Same, alternative | `Qwen/Qwen-Image` (model + Space) | Apache-2.0 | Alternative if results suit better |
| Not for commercial output | `black-forest-labs/FLUX.1-dev` | "other" | Avoid for site assets unless a licence is obtained |
| Relighting | Space `lllyasviel/IC-Light` | not shown on the Hub entry | Experiments only; see limits |
| Upscaling | Real-ESRGAN-class Spaces (several exist; quality and licences vary) | check per Space | Last resort for low-resolution sources |

### 4.1 Pipeline

**Step A: inventory and triage (no AI).** List every product image with pixel size, kind (photo vs flat mock-up) and whether the label is legible at 1200px. From what was seen: turmeric is a 1560px flat mock-up; the atta bag is a 500px photograph.

**Step B: cut-outs (HF, BiRefNet).** Run each pack image through background removal to get an alpha mask. Keep the original pixels inside the mask untouched. Review every edge at 200%: glossy pouches and white bags on white backgrounds are where masks fail; fix by hand in an editor where needed. Output: transparent PNG masters at source resolution, stored outside `public/`.

**Step C: normalise (no AI; a script with `sharp`).** Trim, place on a square canvas, pack height = 78% of canvas, baseline aligned, add the generated contact-shadow ellipse, composite onto the category colour for previews. Export AVIF + WebP at 480/800/1200 with a PNG fallback only if needed. This step, not HF, is what makes the grid look consistent, and it is also where the 10 MB of PNG becomes a few hundred KB. Format conversion is not a Hugging Face task.

**Step D: upscaling (HF, only if a re-shoot or print file is impossible).** A 500px atta photo cannot fill a 1200px PDP image. A super-resolution model will sharpen edges but will also redraw small type; on a food pack that means invented letters in the ingredient list, the FSSAI number or the net weight. Rule: upscale at most 2×, compare every text area against the original, and never ship an upscaled image whose regulatory text has changed. The better fix is in 4.3.

**Step E: ingredient textures and backdrops (HF, FLUX.1-schnell or Qwen-Image).** Suitable AI-made assets, because they depict a generic material rather than the product: top-down turmeric powder texture, wheat grain, mustard seed, coarse chilli flakes, a limewashed wall, a steel thali surface. Used as full-bleed bands, behind text, or as the second-level visual on category headers. Generate at 2048px, colour-match to the palette, review for artefacts. Even here, a phone photograph of the owner's real haldi on a steel plate is preferable; generate only what cannot be shot.

**Step F: consistency checks (optional HF).** A captioning/vision model can be used offline to flag images whose background is not pure, whose pack is cropped, or whose label is unreadable, as a QA pass over the folder. This is tooling, not site content.

### 4.2 Limits (non-negotiable)

1. **Never generate, repaint or "enhance" a pack.** No text-to-image or image-to-image output may be presented as the product: not the pack, not the label, not the contents shown as "what you get". The pack image a customer buys from must be a photograph or the printer's artwork of the real pack.
2. **No relighting of packs for production.** Relighting models re-render the whole surface and will alter label colour and type. Usable only to explore lighting direction for a brief to a photographer.
3. **No synthetic people or places presented as real.** No generated farmers, families, founders, fields, mill or lab. The About page shows the real unit and the real directors or shows nothing.
4. **No generated certification marks, lab reports, reviews or badges.**
5. **Label every AI-made asset.** Keep `docs/asset-provenance.csv` (file, source, model/Space, prompt, date, licence, approved by). Each generated lifestyle or texture image is shown to the owner for an explicit yes/no before it goes live. Recommend alt text and, for anything that could be mistaken for a photograph of the product in use, a visible "Illustrative image" caption.
6. **Licence check per model before use.** Commercial use is the test; "other"/non-commercial licences (FLUX.1-dev, RMBG-2.0 without a licence) are out.
7. **Privacy.** Send only product and material images to public Spaces. Do not upload customer data, invoices, or unreleased packaging the owner considers confidential. Public Spaces run on shared queues and can be slow or unavailable; for a batch of ~20 images that is acceptable, and for repeatable runs duplicate the Space or run the MIT model locally.
8. **Keep originals.** Nothing is overwritten; AI outputs live beside sources with the provenance record.

### 4.3 What HF cannot fix, and the cheaper answer

The real constraint is source material. Two inexpensive routes beat any model:
- **Print-ready pack artwork** (the PDF/AI files from the packaging printer). These give razor-sharp, accurate fronts and backs at any size.
- **One afternoon of phone photography** by the window: each pack front, back, and its contents on a steel plate, on a white sheet. Background removal then does the rest reliably.

---

## 5. IMPLEMENTATION PLAN

Ordered so that each phase is shippable and nothing is restyled twice. File paths are under `client/`. New files are marked (new).

### Phase 0: Decisions and hygiene (before any design work)

Owner decisions and inputs (blocking):
1. **Brand name.** Customer-facing name is Parosa (packs, logo, domain `parosa.co.in`); the repo, package and CSS variables say Kesvi. Confirm "Parosa by Dhayal Industries" for everything visible and treat "kesvi" as an internal repo name, or say otherwise.
2. **Logo source.** Vector artwork of the Devanagari परोसा logotype and the pagdi. If none exists, approve a clean vector redraw of both (a design task, not AI generation).
3. **Product imagery.** Printer artwork files and/or a re-shoot (4.3). Without this the tile system cannot reach the intended quality.
4. **Facts.** One support phone number, one registered address (Sri Vijaynagar vs Sri Ganganagar), correct director emails, FSSAI licence number, GSTIN, which ISO certificates are current, whether any organic certification exists and its number, wheat variety for the organic line (1482 or Sharbati).
5. **Claims.** Which of "lab tested", "no adulteration", "zero chemicals", "certified organic", "fair trade" can be evidenced; the rest are removed.
6. **Programmes.** Is the 100-family organic membership live, with what price and what real availability? Is the wheat-anatomy page wanted?
7. **Languages.** Approve bilingual Hindi/English brand moments; decide whether a full Hindi interface is a later phase.
8. **Real photographs** of the mill, packing line, lab and directors, with consent to publish.
9. **Approval of the direction** in section 2 on the basis of the Phase 1 prototype (home hero, one tile row, one PDP) before roll-out.

Hygiene tasks (no visual redesign; can ship immediately):

| Task | Files |
|---|---|
| Strip all `[cite_start]` / `[cite: n]` markers; correct the "flowers" clause with the owner | `src/pages/PrivacyPolicy.jsx`, `Terms.jsx`, `RefundPolicy.jsx`, `ShippingPolicy.jsx` |
| Remove the duplicate "BRAND." nav and the pasted chat comment | `src/pages/organic.jsx:258–259,645–657` |
| Remove placeholder and hot-linked image URLs; host or drop | `src/pages/organic.jsx:27,447`; `Cart.jsx:59`; `About.jsx:9,41`; `Home.jsx:37–38` |
| Fix or remove dead links and controls; add a 404 route | `src/components/Footer.jsx`, `Navbar.jsx:79`, `src/pages/WheatIngredient.jsx:257`, `shop.jsx:126`, `src/App.js` |
| Reconcile phone, address, emails, typo, harvest year | `Navbar.jsx:192`, `Footer.jsx:62–70`, `About.jsx:163–193`, `organic.jsx:236,461,494,552,570` |
| Replace CRA meta description, theme colour, noscript; delete CRA leftovers | `public/index.html`, `public/manifest.json`, `src/App.css`, `src/logo.svg`, `src/App.test.js`, `src/index.js` |
| Confirm the four images missing from the inventory exist | `public/farmer-background.jpg`, `mustardlab.jpeg`, `vikas.jpeg`, `sunil.jpeg` |
| Agree the glossary: Cart; Add to cart; Sign in; Orders; Atta / Spices / Mustard oil; Find a shop; Stock Parosa | all pages (applied in later phases) |

### Phase 1: Tokens and foundations

| Task | Files |
|---|---|
| Replace (not extend) Tailwind `colors`, `fontFamily`, `fontSize`, `spacing` additions, `borderRadius`, `boxShadow`, `transitionTimingFunction`, `transitionDuration` with the section 2 tokens; remove `letterSpacing` extras and the `fadeIn` keyframe | `tailwind.config.js` |
| CSS variables for the same tokens, `--header-h`, focus-visible ring, reduced-motion guard, base type styles; remove `--kesvi-*`, the global `h1,h2,h3` font rule and the `@import` | `src/index.css`, `src/styles/tokens.css` (new) |
| Self-host Anek Latin + Anek Devanagari variable fonts with `unicode-range`, preload Latin; remove Google Fonts links | `public/fonts/*` (new), `public/index.html`, `src/styles/fonts.css` (new) |
| Category registry: slug, English and Hindi names, colour token, text-on-colour, B2B flag | `src/data/categories.js` (new) |
| Motion tokens and shared variants; `MotionConfig` at the root | `src/lib/motion.js` (new), `src/App.js` |
| Image pipeline script and HF cut-out run for the first three hero products; provenance sheet | `scripts/images/*` (new), `docs/asset-provenance.csv` (new), `public/products/*` |
| Logo: vector logotype + pagdi, favicon set, manifest icons at true sizes | `public/logo.svg` (new), `public/favicon.*`, `public/logo192.png`, `public/logo512.png`, `public/manifest.json` |
| Prototype for owner sign-off: home hero, one tile row, one PDP | throwaway branch |

### Phase 2: Shared components

All under `src/components/ui/` (new) unless noted. Each ships with focus, disabled, loading and error states, 44px minimum targets and accessible names.

| Component | Replaces |
|---|---|
| `Container`, `Section`, `PageShell` (applies header offset once) | per-page `max-w-*`, `pt-*` magic numbers |
| `Button` (primary neel, secondary outline, quiet text; loading state) | about 25 hand-written button class strings |
| `Field`, `Select`, `Textarea`, `OtpInput` with linked labels, hints, inline errors | underline inputs on Login/Distributor, boxed inputs on Checkout/organic |
| `Price` (tabular, struck MRP, saving) and `VegMark` | ad hoc price rows |
| `Chip` (filter, size) and `QtyStepper` | 10px text tabs, 26px steppers |
| `PackImage` (responsive `<picture>`, dimensions, lazy, colour field, contact shadow) | raw `<img>` for products |
| `ProductTile` | `src/components/ProductCard.jsx` (rewrite) |
| `Skeleton` variants | spinners and "Loading…" |
| `Toast` + live region; `Dialog`/`Sheet` with focus trap | 20 `alert()`/`confirm()` calls, three hand-rolled modals |
| `LeheriyaBand` | decorative bars and rules |
| `Header` + mobile menu sheet + account menu (click) + working search or no search | `src/components/Navbar.jsx` (rewrite) |
| `Footer` with FSSAI/GST line, all policy links, `tel:`/`mailto:`, real newsletter or none | `src/components/Footer.jsx` (rewrite) |
| `MiniCart` sheet, `FreeDeliveryMeter`, `AddToCartButton` (effect 7) | new; touches `src/context/CartContext.js` only to expose an "item added" event |

### Phase 3: Shopping path (highest commercial value first)

| Order | Page | Files | Notes |
|---|---|---|---|
| 3.1 | Shop | `src/pages/shop.jsx` | Title + count, URL-driven category chips, sort control, tile grid, skeletons, filter reflow (effect 11) |
| 3.2 | Product details | `src/pages/ProductDetails.jsx` | Gallery, zoom, tilt, size switch, back-of-pack table, origin, sticky buy bar (effects 3–7, 10). Needs product fields from the back end: gallery images, ingredients, shelf life, origin; coordinate with the back-end lead |
| 3.3 | Cart | `src/pages/Cart.jsx` | Line items with undo, free-delivery meter, summary |
| 3.4 | Checkout | `src/pages/Checkout.jsx` | Single column on mobile, labelled fields with correct input modes, inline errors, honest COD fee and button label, no alerts, Razorpay theme colour = neel, merchant display name per owner |
| 3.5 | Order success | `src/pages/OrderSuccess.jsx` | Stamp, short order number, next steps, link to orders |
| 3.6 | Sign in | `src/pages/Login.jsx` | One card, phone-first, OTP input, resend timer |
| 3.7 | Orders | `src/pages/OrderHistory.jsx` | Same system; status timeline; dialog component |

### Phase 4: Home

| Task | Files |
|---|---|
| Shelf hero with real packs and Devanagari headline (effect 1), category rails linking into Shop, origin strip (effect 14), proof table, founder note | `src/pages/Home.jsx` (rewrite) |
| Offer line becomes part of the header system, not a page element | `src/components/ui/Header.jsx` |

Home is built after the shopping path on purpose: it is assembled from the tile, rail and proof components that Phase 3 has already tested, and it depends most on the new photography.

### Phase 5: Story and trade pages

| Page | Files | Notes |
|---|---|---|
| Our mill (About) | `src/pages/About.jsx` | Real photographs, captions, origins, proof; no stock |
| Organic programme | `src/pages/organic.jsx` | Rebuild inside the system or retire, per owner decision 6; real availability only |
| Wheat anatomy | `src/pages/WheatIngredient.jsx` | Rebuild as a section component used on atta pages (effect 15), or retire the route |
| Find a shop | `src/pages/StoreFinder.jsx` | Copy, list component, `tel:` links, link from header/footer |
| Stock Parosa (distributor) | `src/pages/Distributor.jsx` | Shared form components; move out of primary consumer nav into footer + a home trade block |
| Policies | `src/pages/PrivacyPolicy.jsx`, `Terms.jsx`, `RefundPolicy.jsx`, `ShippingPolicy.jsx` | One `LegalPage` layout (new) at 68ch; contents list; plain links |

### Phase 6: Admin

| Task | Files |
|---|---|
| Move to shared tokens and controls; collapsible sidebar; toasts and dialogs instead of alerts; responsive tables | `src/pages/AdminDashboard.jsx` (split into `src/pages/admin/*`) |

### Phase 7: Quality pass

- Accessibility: keyboard walk-through of the whole purchase path, screen-reader check of add-to-cart and checkout errors, contrast re-check of every token pairing, 200% zoom, reduced-motion run.
- Devices: 360px Android in bright light, iPhone with safe areas, 1280 and 1920 desktop.
- Motion: every effect in 3.2 checked against its reduced-motion column; nothing infinite.
- Performance budget: home LCP image ≤ 180 KB, tile ≤ 40 KB, fonts ≤ 2 files on first paint, no third-party request before interaction except analytics if any.
- Content: every claim on the site matched to a document from the owner; provenance sheet complete; glossary applied.
- Lint rule or CI grep that fails on arbitrary hex colours, `text-[`, `tracking-`, `uppercase`, `shadow-` outside the token set, and emoji in JSX, so the system cannot drift back.

### Risks and dependencies

- The direction depends on real pack imagery. If only the current files are available, Phase 3 can ship with cut-outs of existing images, but mixed photo/mock-up quality will show; treat the re-shoot as the critical path.
- Devanagari rendering must be tested on low-end Android (font file size, matra clipping).
- View Transitions (effect 12) depend on a router change; if engineering declines, use the crossfade fallback and lose nothing essential.
- PDP "back of pack" content requires new product fields and accurate data from the owner.
- The organic and certification claims are a business and compliance decision; design will not style claims that cannot be evidenced.
