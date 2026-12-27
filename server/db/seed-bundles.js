// Ad-campaign bundles (migration 0005). Idempotent: skips slugs that exist.
// Stock starts at 0 and is set by the owner in Admin → Inventory. A bundle has its own stock;
// it does not reduce the stock of the single products inside it, so pack bundles in advance.
// GST: every item inside is 5%, so the bundle is 5% (a mixed supply takes the highest rate).
import { Category, Product, ProductImage, Variant } from '../models/index.js';

const IMAGE_ALT = {
  mustard: 'Kachi ghani mustard oil',
  chilli: 'Red chilli powder pack',
  turmeric: 'Turmeric powder pack',
  coriander: 'Coriander powder pack',
  'chakki-fresh-atta': 'Chakki Fresh Atta pack',
};

const BUNDLES = [
  {
    slug: 'kitchen-box', name: 'Rajasthani Kitchen Box', name_hi: 'राजस्थानी किचन बॉक्स', subtitle: 'Mustard oil 2 L + 3 spices',
    short_description: 'Kachi ghani mustard oil 2 L with red chilli, turmeric and coriander powder, 500 g each.',
    description:
      'Everything for everyday tadka in one box: 2 litres of our kachi ghani mustard oil and 500 g each of red chilli powder, turmeric powder and coriander powder, milled and packed at our unit in Rajasthan. Costs less than buying the four separately.',
    highlights: ['Kachi ghani mustard oil, 2 L', 'Red chilli powder, 500 g', 'Turmeric powder, 500 g', 'Coriander powder, 500 g'],
    ingredients: 'Mustard oil (100%); red chilli (100%); turmeric (100%); coriander (100%)',
    storage: 'Store in a cool, dry place away from sunlight. Close each pack after use.', shelf: 270,
    hsn: '15149120', sku: 'BOX-KITCHEN', images: ['mustard', 'chilli', 'turmeric', 'coriander'],
    label: 'Box', mrp: 2065, price: 1399, weight: 3800, dims: [30, 20, 25], reorderDays: 45,
  },
  {
    slug: 'family-box', name: 'Monthly Family Box', name_hi: 'मंथली फ़ैमिली बॉक्स', subtitle: 'Atta 10 kg + mustard oil 2 L + 3 spices',
    short_description: 'Chakki Fresh Atta 10 kg, kachi ghani mustard oil 2 L and red chilli, turmeric and coriander powder, 500 g each.',
    description:
      'A month of staples for a family in one delivery: 10 kg of Chakki Fresh Atta, 2 litres of kachi ghani mustard oil and 500 g each of red chilli, turmeric and coriander powder. Costs less than buying them separately.',
    highlights: ['Chakki Fresh Atta, 10 kg', 'Kachi ghani mustard oil, 2 L', 'Red chilli, turmeric and coriander powder, 500 g each'],
    ingredients: 'Whole wheat flour (100%); mustard oil (100%); red chilli (100%); turmeric (100%); coriander (100%)',
    storage: 'Store in a cool, dry place away from sunlight. Close each pack after use.', shelf: 90,
    hsn: '11010000', sku: 'BOX-FAMILY', images: ['chakki-fresh-atta', 'mustard', 'chilli', 'turmeric', 'coriander'],
    label: 'Box', mrp: 3064, price: 2199, weight: 14000, dims: [45, 30, 25], reorderDays: 30,
  },
];

// Runs inside migration 0005, before later migrations add columns: write only these columns.
const PRODUCT_FIELDS = [
  'category_id', 'slug', 'name', 'name_hi', 'subtitle', 'color', 'short_description', 'description', 'highlights', 'ingredients',
  'storage_instructions', 'shelf_life_days', 'hsn_code', 'gst_rate_bp', 'is_featured', 'sort_order', 'reorder_days', 'seo_title',
  'seo_description', 'is_active', 'country_of_origin', 'created_at', 'updated_at',
];
const VARIANT_FIELDS = [
  'product_id', 'sku', 'label', 'net_qty_value', 'net_qty_unit', 'mrp_paise', 'price_paise', 'weight_grams', 'length_cm', 'breadth_cm',
  'height_cm', 'stock_on_hand', 'stock_reserved', 'low_stock_threshold', 'is_default', 'is_active', 'sort_order', 'created_at', 'updated_at',
];

export async function seedBundles(sequelize) {
  const [category] = await Category.findOrCreate({
    where: { slug: 'combos' },
    defaults: { slug: 'combos', name: 'Combos', color: 'sarson', sort_order: 0, description: 'Boxes of our staples, priced lower than buying each one.' },
  });
  let created = 0;

  for (const [i, b] of BUNDLES.entries()) {
    if (await Product.findOne({ where: { slug: b.slug }, attributes: ['id'] })) continue;
    await sequelize.transaction(async (transaction) => {
      const product = await Product.create(
        {
          category_id: category.id, slug: b.slug, name: b.name, name_hi: b.name_hi, subtitle: b.subtitle, color: 'sarson',
          short_description: b.short_description, description: b.description, highlights: b.highlights, ingredients: b.ingredients,
          storage_instructions: b.storage, shelf_life_days: b.shelf, hsn_code: b.hsn, gst_rate_bp: 500, is_featured: true, sort_order: -10 + i,
          reorder_days: b.reorderDays,
          seo_title: `${b.name} | Parosa`.slice(0, 70),
          seo_description: `${b.short_description} Delivered by Parosa.`.slice(0, 170),
        },
        { transaction, fields: PRODUCT_FIELDS },
      );
      for (const [j, img] of b.images.entries()) {
        await ProductImage.create({ product_id: product.id, path: `/media/products/${img}`, alt: `${b.name}: ${IMAGE_ALT[img]}`, width: 1200, height: 1200, sort_order: j }, { transaction });
      }
      await Variant.create(
        {
          product_id: product.id, sku: b.sku, label: b.label, net_qty_value: 1, net_qty_unit: 'pc',
          mrp_paise: b.mrp * 100, price_paise: b.price * 100, weight_grams: b.weight,
          length_cm: b.dims[0], breadth_cm: b.dims[1], height_cm: b.dims[2],
          stock_on_hand: 0, is_default: true, sort_order: 0,
        },
        { transaction, fields: VARIANT_FIELDS },
      );
    });
    created += 1;
  }
  return created;
}
