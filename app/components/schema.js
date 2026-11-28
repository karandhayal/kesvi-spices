// JSON-LD builders. Values always come from the same data the page shows.
import { jsonLd } from '../lib/seo.js';

export function rootFromMatches(matches) {
  const root = matches?.find((m) => m.id === 'root');
  return root?.data || root?.loaderData || {};
}

export function organizationLd(settings, appUrl) {
  const s = settings?.store || {};
  const org = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${appUrl}/#organization`,
    name: 'Parosa',
    url: `${appUrl}/`,
    logo: `${appUrl}/brand/icon-512.png`,
    slogan: 'परोसा का भरोसा',
  };
  if (s.legalName) org.legalName = s.legalName;
  if (s.addressLine) {
    org.address = {
      '@type': 'PostalAddress',
      streetAddress: s.addressLine,
      addressLocality: s.city || undefined,
      addressRegion: s.state || undefined,
      postalCode: s.pincode || undefined,
      addressCountry: 'IN',
    };
  }
  if (s.supportPhone || s.supportEmail) {
    org.contactPoint = {
      '@type': 'ContactPoint',
      contactType: 'customer support',
      areaServed: 'IN',
      ...(s.supportPhone ? { telephone: s.supportPhone } : {}),
      ...(s.supportEmail ? { email: s.supportEmail } : {}),
    };
  }
  const same = [s.instagramUrl, s.facebookUrl].filter(Boolean);
  if (same.length) org.sameAs = same;
  return jsonLd(org);
}

export function websiteLd(appUrl) {
  return jsonLd({
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'Parosa',
    url: `${appUrl}/`,
    publisher: { '@id': `${appUrl}/#organization` },
    potentialAction: {
      '@type': 'SearchAction',
      target: { '@type': 'EntryPoint', urlTemplate: `${appUrl}/products?q={search_term_string}` },
      'query-input': 'required name=search_term_string',
    },
  });
}

export function breadcrumbLd(items, appUrl) {
  return jsonLd({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, item: `${appUrl}${it.to}` })),
  });
}

export const imageUrl = (image, appUrl) => (image?.path ? `${appUrl}${image.path}-1200.webp` : `${appUrl}/media/og-default.jpg`);

export function productLd(p, appUrl, reviews = []) {
  const url = `${appUrl}/products/${p.slug}`;
  // Ratings only from approved, verified-purchase reviews shown on this page.
  const rated = p.rating?.count
    ? {
        aggregateRating: { '@type': 'AggregateRating', ratingValue: p.rating.average.toFixed(1), reviewCount: p.rating.count, bestRating: 5, worstRating: 1 },
        review: reviews.slice(0, 5).map((r) => ({
          '@type': 'Review',
          reviewRating: { '@type': 'Rating', ratingValue: r.rating, bestRating: 5, worstRating: 1 },
          author: { '@type': 'Person', name: r.name },
          datePublished: String(r.createdAt).slice(0, 10),
          ...(r.title ? { name: r.title } : {}),
          ...(r.body ? { reviewBody: r.body } : {}),
        })),
      }
    : {};
  return jsonLd({
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: p.name,
    description: p.description || p.shortDescription,
    image: (p.images?.length ? p.images : [p.image]).filter(Boolean).map((im) => imageUrl(im, appUrl)),
    sku: p.defaultVariant?.sku,
    brand: { '@type': 'Brand', name: 'Parosa' },
    category: p.category?.name,
    url,
    offers: p.variants.map((v) => ({
      '@type': 'Offer',
      sku: v.sku,
      name: `${p.name} ${v.label}`,
      price: (v.pricePaise / 100).toFixed(2),
      priceCurrency: 'INR',
      availability: v.inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      itemCondition: 'https://schema.org/NewCondition',
      url,
      seller: { '@id': `${appUrl}/#organization` },
    })),
    ...rated,
  });
}
