// Per-route <head> metadata. Every indexable page gets its own title, description,
// canonical URL and Open Graph tags; private pages are noindex.
export function seo({ title, description, path, appUrl, image, type = 'website', noindex = false }) {
  const url = `${appUrl}${path}`;
  const full = title.includes('Parosa') ? title : `${title} | Parosa`;
  const tags = [
    { title: full },
    { name: 'description', content: description },
    { tagName: 'link', rel: 'canonical', href: url },
    { property: 'og:site_name', content: 'Parosa' },
    { property: 'og:type', content: type },
    { property: 'og:title', content: full },
    { property: 'og:description', content: description },
    { property: 'og:url', content: url },
    { property: 'og:locale', content: 'en_IN' },
    { name: 'twitter:card', content: image ? 'summary_large_image' : 'summary' },
  ];
  const img = image || '/media/og-default.jpg';
  tags.push({ property: 'og:image', content: img.startsWith('http') ? img : `${appUrl}${img}` });
  if (noindex) tags.push({ name: 'robots', content: 'noindex, nofollow' });
  return tags;
}

export const noindex = (title) => [{ title: `${title} | Parosa` }, { name: 'robots', content: 'noindex, nofollow' }];

export const jsonLd = (data) => ({ 'script:ld+json': data });
