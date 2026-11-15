# Owner checklist

Things only the owner can confirm before launch. Other teams may append sections.

## Confirm these photos are your own
These came from the old website and their source is unknown (they may be stock or AI-made). They are used on
`/about` (all five) and the home page mill teaser (oil mill). Replace any that are not yours with your own
daylight photos at the same file names, or tell the storefront team to remove them.

- `public/media/story/oil-mill-*` — captioned "The oil mill." (home page and /about)
- `public/media/story/packing-line-*` — **not shown on the site.** The original has a four-point sparkle mark in the corner,
  the kind AI image tools add. It will not be used (or cropped to hide the mark) unless you confirm it is a real photo of your
  unit; better, replace it with your own photo of the packing line.
- `public/media/story/lab-*` — captioned "The lab at the unit."
- `public/media/story/vikas-480.*` — Vikas, director (small original, 240 px; a larger portrait would look better)
- `public/media/story/sunil-480.*` — Sunil, director

## Confirm these statements (storefront copy)
- /about and the home page say everything is made at your own unit in Rajasthan, and that you grind the spices, mill the
  atta, press the mustard oil and pack it all yourselves.
- /organic-atta describes organic atta as a small, separate run sold by waitlist. It makes no certification claim; add the
  certificate details if you have them.

## Settings to fill in (Admin → Settings → Store)
Legal name, address line, city, pincode, support phone, WhatsApp, FSSAI licence number, GSTIN, grievance officer name and
email. Each of these is hidden on the site until it is filled in (footer, contact page, product "back of pack" table,
policies, Organization structured data).

## Policies
Have /privacy, /terms, /refunds and /shipping reviewed by a lawyer and give an effective date.

## Catalogue facts (Admin → Products)
Seeded from the old website; confirm each against your packs and documents before launch:
- Pack weights for shipping (`weightGrams`), MRP and selling price of every pack size.
- HSN codes and GST rates (seeded: spices 0910/0904/0909, atta 1101/1102, mustard oil 1514, all at 5%). Ask your CA.
- Shelf life, ingredients and the Panchrattan atta grain list (the pack says "Fibre with Protein"; the exact grains are not known).
- Origin claims removed from the old copy (Salem turmeric, Sharbati wheat) are not on the site; add them back only if true.
- Health claims from the old site ("diabetic friendly", "immunity booster", "heart healthy", "low GI") were removed: FSSAI
  advertising rules require evidence for them.
- Your packs print "ISO 9001:2008 & ISO 22000:2005 Certified". The site does not repeat this. Both standard versions have been
  superseded; if you hold current certificates, give the numbers and they can be added.

## Accounts and keys (see DEPLOY.md)
- Rotate Razorpay keys, the MySQL password and revoke the old Gmail app password (they were in the old repository).
- Razorpay webhook, Meta WhatsApp templates (login code + order updates), Shiprocket API user + webhook, SMTP mailbox.
- Run `create-admin` and set up the authenticator app; add staff accounts with `--role staff`.
- Enter real stock in Admin → Inventory; add your shops in Admin → Stores.
- Re-shoot product photos (same file names in `assets-src/products/`, then `npm run images`), a vector logo (SVG), and real
  photos of the unit and the packing line.
- After launch: Search Console + sitemap, a ₹1 live payment and refund, retire the two old hostingersite.com sites, Firebase and EmailJS.
