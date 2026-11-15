import { Op } from 'sequelize';
import { Category, Product, ProductImage, Variant } from '../models/index.js';

export const available = (v) => Math.max(0, (v.stock_on_hand ?? 0) - (v.stock_reserved ?? 0));

export function serializeVariant(v) {
  const stock = available(v);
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

export function serializeProductCard(p) {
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

export async function listProducts({ category, q, sort = 'featured', featured } = {}) {
  const where = { is_active: true };
  if (featured) where.is_featured = true;
  if (q) where.name = { [Op.like]: `%${String(q).replace(/[%_\\]/g, (m) => `\\${m}`).slice(0, 60)}%` };
  const catInclude = { model: Category, as: 'category', where: { is_active: true } };
  if (category) catInclude.where.slug = category;
  const rows = await Product.findAll({
    where,
    include: [catInclude, include[1], include[2]],
    order: [['sort_order', 'ASC'], ['id', 'ASC']],
  });
  let cards = rows.map(serializeProductCard).filter((c) => c.defaultVariant);
  if (sort === 'price-asc') cards.sort((a, b) => a.defaultVariant.pricePaise - b.defaultVariant.pricePaise);
  if (sort === 'price-desc') cards.sort((a, b) => b.defaultVariant.pricePaise - a.defaultVariant.pricePaise);
  if (sort === 'name') cards.sort((a, b) => a.name.localeCompare(b.name));
  // Out-of-stock items sink to the end without being hidden.
  cards = [...cards.filter((c) => c.inStock), ...cards.filter((c) => !c.inStock)];
  return cards;
}

export async function getProductBySlug(slug) {
  const p = await Product.findOne({ where: { slug, is_active: true }, include });
  if (!p || !p.category?.is_active) return null;
  return serializeProductDetail(p);
}

export async function relatedProducts(product, limit = 4) {
  const all = await listProducts({ category: product.category?.slug });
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
