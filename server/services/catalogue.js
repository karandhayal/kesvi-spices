import { Op } from 'sequelize';
import { Category, Order, OrderItem, Product, ProductImage, Variant, sequelize } from '../models/index.js';

// ---- Popularity: units sold per product over the last 90 days (cached 10 minutes) ----------
const SOLD_STATUSES = ['placed', 'confirmed', 'packed', 'shipped', 'out_for_delivery', 'delivered'];
let popularity = { at: 0, units: new Map(), bestsellers: new Set() };

export async function popularityIndex({ fresh = false } = {}) {
  if (!fresh && Date.now() - popularity.at < 10 * 60e3) return popularity;
  const since = new Date(Date.now() - 90 * 86400e3);
  const rows = await OrderItem.findAll({
    attributes: ['product_id', [sequelize.fn('SUM', sequelize.col('quantity')), 'units']],
    where: { product_id: { [Op.ne]: null } },
    include: [{ model: Order, as: 'order', attributes: [], where: { status: { [Op.in]: SOLD_STATUSES }, created_at: { [Op.gte]: since } } }],
    group: ['product_id'],
    raw: true,
  });
  const units = new Map(rows.map((r) => [Number(r.product_id), Number(r.units)]));
  // Bestseller = top 3 by units, with at least 5 sold, so a single order does not earn the badge.
  const bestsellers = new Set([...units.entries()].filter(([, n]) => n >= 5).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id]) => id));
  popularity = { at: Date.now(), units, bestsellers };
  return popularity;
}
export const resetPopularityCache = () => { popularity = { at: 0, units: new Map(), bestsellers: new Set() }; };

export const available = (v) => Math.max(0, (v.stock_on_hand ?? 0) - (v.stock_reserved ?? 0));

function readNote(v) {
  if (!v.pricing_note) return null;
  try {
    return JSON.parse(v.pricing_note);
  } catch {
    return null;
  }
}
const comboNote = (v) => {
  const n = readNote(v);
  return n?.separatePaise ? n : null;
};

/** Net contents in grams (ml counted as g), for price per kg / litre. */
function netGramsOf(v) {
  const n = Number(v.net_qty_value);
  const unit = String(v.net_qty_unit || '').toLowerCase();
  if (!Number.isFinite(n) || n <= 0) return null;
  if (unit === 'kg' || unit === 'l') return n * 1000;
  if (unit === 'g' || unit === 'ml') return n;
  return null;
}

export function serializeVariant(v) {
  const stock = available(v);
  const combo = comboNote(v);
  const grams = combo?.netGrams || netGramsOf(v);
  return {
    id: v.id,
    sku: v.sku,
    label: v.label,
    mrpPaise: v.mrp_paise,
    pricePaise: v.price_paise,
    discountPercent: v.mrp_paise > v.price_paise ? Math.round(((v.mrp_paise - v.price_paise) / v.mrp_paise) * 100) : 0,
    netQtyValue: v.net_qty_value != null ? Number(v.net_qty_value) : null,
    netQtyUnit: v.net_qty_unit,
    inStock: stock > 0,
    lowStock: stock > 0 && stock <= (v.low_stock_threshold ?? 5),
    maxQty: Math.min(stock, 20),
    isDefault: Boolean(v.is_default),
    // Price per kg (or litre), for comparing value across pack sizes and combos.
    perKgPaise: grams ? Math.round((v.price_paise * 1000) / grams) : null,
    netGrams: grams ? Math.round(grams) : null,
    // Combos made from costs: what the same packs cost bought one by one.
    separatePaise: combo?.separatePaise ?? null,
    comboSavingPaise: combo ? Math.max(0, combo.separatePaise - v.price_paise) : null,
    // False for a pack that cannot cover its delivery at today's price (kept out of the value spotlight).
    valuePick: readNote(v)?.status !== 'above_mrp',
  };
}

export function serializeImage(img) {
  return { path: img.path, alt: img.alt, width: img.width, height: img.height };
}

function sortedVariants(p) {
  return (p.variants || [])
    .filter((v) => v.is_active)
    .sort((a, b) => a.sort_order - b.sort_order || a.price_paise - b.price_paise);
}

export function serializeProductCard(p, pop = popularity) {
  const variants = sortedVariants(p);
  const def = variants.find((v) => v.is_default) || variants[0];
  const images = (p.images || []).sort((a, b) => a.sort_order - b.sort_order);
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    nameHi: p.name_hi,
    subtitle: p.subtitle,
    shortDescription: p.short_description,
    category: p.category ? { slug: p.category.slug, name: p.category.name, color: p.category.color } : null,
    color: p.color || p.category?.color || 'haze',
    image: images[0] ? serializeImage(images[0]) : null,
    defaultVariant: def ? serializeVariant(def) : null,
    variants: variants.map(serializeVariant),
    inStock: variants.some((v) => available(v) > 0),
    isFeatured: Boolean(p.is_featured),
    rating: p.rating_count ? { average: Number(p.rating_avg), count: p.rating_count } : null,
    isBestseller: pop.bestsellers.has(p.id),
    isCombo: Boolean(p.is_auto_bundle) || p.category?.slug === 'combos',
  };
}

export function serializeProductDetail(p) {
  return {
    ...serializeProductCard(p),
    description: p.description,
    highlights: Array.isArray(p.highlights) ? p.highlights : p.highlights ? JSON.parse(p.highlights) : [],
    ingredients: p.ingredients,
    storageInstructions: p.storage_instructions,
    shelfLifeDays: p.shelf_life_days,
    countryOfOrigin: p.country_of_origin,
    seoTitle: p.seo_title,
    seoDescription: p.seo_description,
    images: (p.images || []).sort((a, b) => a.sort_order - b.sort_order).map(serializeImage),
    updatedAt: p.updated_at,
  };
}

const include = [
  { model: Category, as: 'category' },
  { model: ProductImage, as: 'images' },
  { model: Variant, as: 'variants' },
];

export async function listCategories() {
  const rows = await Category.findAll({ where: { is_active: true }, order: [['sort_order', 'ASC'], ['name', 'ASC']] });
  return rows.map((c) => ({ id: c.id, slug: c.slug, name: c.name, description: c.description, color: c.color }));
}

const escapeLike = (q) => String(q).replace(/[%_\\]/g, (m) => `\\${m}`).slice(0, 60);

// Everyday Hindi and Hinglish words people type for what we sell → the English words in our names.
const SYNONYMS = {
  haldi: 'turmeric', mirch: 'chilli', mirchi: 'chilli', lal: 'red', dhaniya: 'coriander', dhania: 'coriander',
  aata: 'atta', ata: 'atta', gehu: 'wheat', gehun: 'wheat', tel: 'oil', sarson: 'mustard', sarso: 'mustard', masala: 'powder', masale: 'powder',
  chili: 'chilli', chilly: 'chilli', tumeric: 'turmeric', corriander: 'coriander',
};
const expandTerms = (q) => {
  const words = String(q).toLowerCase().trim().split(/\s+/).filter(Boolean);
  const alt = words.map((w) => SYNONYMS[w] || w).join(' ');
  return [...new Set([String(q).trim(), alt])];
};

export const SORTS = ['featured', 'popular', 'rating', 'newest', 'price-asc', 'price-desc', 'name'];

export async function listProducts({ category, q, sort = 'featured', featured, minPrice, maxPrice, inStock, slugs } = {}) {
  const where = { is_active: true };
  if (featured) where.is_featured = true;
  if (slugs) where.slug = { [Op.in]: slugs };
  if (q) {
    // Name (English or Hindi), subtitle, short description or category name; Hindi words mapped too.
    where[Op.or] = expandTerms(q).flatMap((term) => {
      const like = { [Op.like]: `%${escapeLike(term)}%` };
      return [{ name: like }, { name_hi: like }, { subtitle: like }, { short_description: like }, { '$category.name$': like }];
    });
  }
  const catInclude = { model: Category, as: 'category', where: { is_active: true } };
  if (category) catInclude.where.slug = category;
  const [rows, pop] = await Promise.all([
    Product.findAll({ where, include: [catInclude, include[1], include[2]], order: [['sort_order', 'ASC'], ['id', 'ASC']] }),
    popularityIndex(),
  ]);
  let cards = rows.map((p) => ({ card: serializeProductCard(p, pop), createdAt: p.created_at })).filter((c) => c.card.defaultVariant);
  // Price filter: a product matches if any of its pack sizes is in the range.
  if (minPrice != null || maxPrice != null) {
    const lo = minPrice ?? 0, hi = maxPrice ?? Infinity;
    cards = cards.filter(({ card }) => card.variants.some((vr) => vr.pricePaise >= lo && vr.pricePaise <= hi));
  }
  if (inStock) cards = cards.filter(({ card }) => card.inStock);
  const price = (c) => c.card.defaultVariant.pricePaise;
  const units = (c) => pop.units.get(c.card.id) || 0;
  if (sort === 'price-asc') cards.sort((a, b) => price(a) - price(b));
  if (sort === 'price-desc') cards.sort((a, b) => price(b) - price(a));
  if (sort === 'name') cards.sort((a, b) => a.card.name.localeCompare(b.card.name));
  if (sort === 'popular') cards.sort((a, b) => units(b) - units(a));
  if (sort === 'newest') cards.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  if (sort === 'rating') cards.sort((a, b) => (b.card.rating?.average || 0) - (a.card.rating?.average || 0) || (b.card.rating?.count || 0) - (a.card.rating?.count || 0));
  cards = cards.map((c) => c.card);
  // Out-of-stock items sink to the end without being hidden.
  return [...cards.filter((c) => c.inStock), ...cards.filter((c) => !c.inStock)];
}

/** Search-as-you-type: up to 6 products and any matching categories. */
export async function suggest(q) {
  const term = String(q || '').trim();
  if (term.length < 2) return { products: [], categories: [] };
  const like = { [Op.like]: `%${escapeLike(term)}%` };
  const [products, categories] = await Promise.all([
    listProducts({ q: term, sort: 'popular' }),
    Category.findAll({ where: { is_active: true, name: like }, attributes: ['slug', 'name'], limit: 3 }),
  ]);
  return {
    products: products.slice(0, 6).map((p) => ({ slug: p.slug, name: p.name, subtitle: p.subtitle, image: p.image, pricePaise: p.defaultVariant?.pricePaise, inStock: p.inStock })),
    categories: categories.map((c) => ({ slug: c.slug, name: c.name })),
  };
}

/** Cards for a list of slugs, in the order given (recently viewed). */
export async function productsBySlugs(slugs) {
  const list = [...new Set(slugs)].slice(0, 12);
  if (!list.length) return [];
  const cards = await listProducts({ slugs: list });
  const bySlug = new Map(cards.map((c) => [c.slug, c]));
  return list.map((s) => bySlug.get(s)).filter(Boolean);
}

export async function getProductBySlug(slug) {
  const p = await Product.findOne({ where: { slug, is_active: true }, include });
  if (!p || !p.category?.is_active) return null;
  await popularityIndex();
  return serializeProductDetail(p);
}

export async function relatedProducts(product, limit = 4) {
  const all = await listProducts({ category: product.category?.slug, sort: 'popular' });
  return all.filter((p) => p.slug !== product.slug).slice(0, limit);
}

export async function sitemapEntries() {
  const [cats, products] = await Promise.all([
    Category.findAll({ where: { is_active: true }, attributes: ['slug', 'updated_at'] }),
    Product.findAll({
      where: { is_active: true },
      attributes: ['slug', 'updated_at'],
      include: [{ model: Category, as: 'category', where: { is_active: true }, attributes: [] }],
    }),
  ]);
  return {
    categories: cats.map((c) => ({ slug: c.slug, updatedAt: c.updated_at })),
    products: products.map((p) => ({ slug: p.slug, updatedAt: p.updated_at })),
  };
}

/**
 * "Often bought together": products most often in the same order as this one. While order
 * history is thin, completes the basket with popular picks from the other shelves.
 */
export async function boughtTogether(product, limit = 3) {
  const { boughtTogetherIds } = await import('./analytics.js');
  const ids = await boughtTogetherIds(product.id, limit);
  const all = await listProducts({ sort: 'popular' });
  const byId = new Map(all.map((p) => [p.id, p]));
  const picks = ids.map((id) => byId.get(id)).filter((p) => p?.inStock);
  for (const p of all) {
    if (picks.length >= limit) break;
    if (p.id !== product.id && p.inStock && p.category?.slug !== product.category?.slug && !picks.some((x) => x.id === p.id || x.category?.slug === p.category?.slug)) picks.push(p);
  }
  return { products: picks.slice(0, limit), fromOrders: ids.length > 0 };
}
