// Seeds categories and products for a fresh database (idempotent: skips existing slugs).
// Usage: npm run seed:catalogue            (stock 0 — set real stock in Admin → Inventory)
//        npm run seed:catalogue -- --stock=50   (development only)
//
// OWNER CHECK BEFORE LAUNCH: pack weights, HSN codes, GST rates, shelf life and every
// origin claim below came from the old website and must be confirmed against your
// labels and business documents. Health claims from the old site were removed because
// FSSAI advertising rules require evidence for them.
import { fileURLToPath } from 'node:url';
import config from '../config.js';
import { Category, Product, ProductImage, Variant, sequelize } from '../models/index.js';
import { createMigrator } from './migrator.js';

export const CATEGORIES = [
  { slug: 'spices', name: 'Spices', color: 'haldi', sort_order: 1, description: 'Ground spices, milled and packed at our unit in Rajasthan.' },
  { slug: 'atta', name: 'Atta', color: 'aasmani', sort_order: 2, description: 'Chakki-ground wheat and multigrain flour.' },
  { slug: 'mustard-oil', name: 'Mustard Oil', color: 'sarson', sort_order: 3, description: 'Kachi ghani (cold-pressed) mustard oil.' },
];

const g = (label, grams, mrp, price, sort, extra = {}) => ({ label, grams, mrp, price, sort, ...extra });

export const PRODUCTS = [
  {
    slug: 'turmeric-powder', category: 'spices', color: 'haldi', name: 'Turmeric Powder', name_hi: 'हल्दी पाउडर', subtitle: 'Haldi',
    short_description: 'Stone-ground turmeric with a deep golden colour. No added colour.',
    description: 'Our turmeric is cleaned, dried and stone-ground in small batches so it keeps its natural oils and earthy aroma. Nothing is added: no colour, no starch, no fillers. Use it in dals, sabzis, pickles and haldi doodh.',
    highlights: ['Single ingredient: turmeric', 'No added colour or fillers', 'Stone-ground in small batches'],
    ingredients: 'Turmeric (100%)', storage: 'Store in a cool, dry place in an airtight container, away from sunlight.', shelf: 365,
    hsn: '09103030', image: 'turmeric', sku: 'TUR',
    variants: [g('100 g', 100, 54, 38, 0), g('200 g', 200, 106, 74, 1), g('500 g', 500, 263, 184, 2, { def: true }), g('1 kg', 1000, 524, 367, 3)],
  },
  {
    slug: 'red-chilli-powder', category: 'spices', color: 'mirch', name: 'Red Chilli Powder', name_hi: 'लाल मिर्च पाउडर', subtitle: 'Lal mirch · bright colour, moderate heat',
    short_description: 'Deep red chilli powder for colour and balanced heat.',
    description: 'Ground from sun-dried red chillies selected for colour, this powder gives curries a rich red without overpowering heat. Nothing is added.',
    highlights: ['Single ingredient: red chilli', 'Rich colour, moderate heat', 'No added colour'],
    ingredients: 'Red chilli (100%)', storage: 'Store in a cool, dry place in an airtight container.', shelf: 365,
    hsn: '09042211', image: 'chilli', sku: 'RCP',
    variants: [g('100 g', 100, 53, 37, 0), g('200 g', 200, 103, 72, 1), g('500 g', 500, 256, 179, 2, { def: true }), g('1 kg', 1000, 511, 358, 3)],
  },
  {
    slug: 'jodhpuri-chilli-powder', category: 'spices', color: 'mirch', name: 'Jodhpuri Chilli Powder', name_hi: 'जोधपुरी मिर्च पाउडर', subtitle: 'Mathania-style · deep red, everyday heat',
    short_description: 'Rajasthani red chilli for everyday cooking.',
    description: 'Chillies from the Jodhpur region, known for their deep red colour and steady heat. A good everyday chilli for Rajasthani and North Indian cooking.',
    highlights: ['Single ingredient: red chilli', 'From the Jodhpur region', 'No added colour'],
    ingredients: 'Red chilli (100%)', storage: 'Store in a cool, dry place in an airtight container.', shelf: 365,
    hsn: '09042211', image: 'jodhpuri-chilli', sku: 'JCP',
    variants: [g('100 g', 100, 57, 40, 0), g('200 g', 200, 111, 78, 1), g('500 g', 500, 279, 195, 2, { def: true }), g('1 kg', 1000, 556, 389, 3)],
  },
  {
    slug: 'teja-chilli-powder', category: 'spices', color: 'mirch', name: 'Teja Chilli Powder', name_hi: 'तेजा मिर्च पाउडर', subtitle: 'Hot · for those who like it spicy',
    short_description: 'High-heat Teja chilli powder for spicy curries and masalas.',
    description: 'Teja chillies are among the hottest commonly used in Indian kitchens. Use a little for strong heat in curries, chutneys and masalas.',
    highlights: ['Single ingredient: Teja red chilli', 'High heat', 'No added colour'],
    ingredients: 'Red chilli, Teja variety (100%)', storage: 'Store in a cool, dry place in an airtight container.', shelf: 365,
    hsn: '09042211', image: 'teja-chilli', sku: 'TCP',
    variants: [g('100 g', 100, 54, 38, 0), g('200 g', 200, 106, 74, 1), g('500 g', 500, 263, 184, 2, { def: true }), g('1 kg', 1000, 526, 368, 3)],
  },
  {
    slug: 'coriander-powder', category: 'spices', color: 'dhania', name: 'Coriander Powder', name_hi: 'धनिया पाउडर', subtitle: 'Dhaniya',
    short_description: 'Roasted coriander seed powder with a fresh, citrusy aroma.',
    description: 'Made from coriander seeds that are lightly roasted before grinding to bring out their citrusy, nutty aroma. Thickens gravies and rounds out every masala.',
    highlights: ['Single ingredient: coriander seed', 'Lightly roasted before grinding', 'No fillers'],
    ingredients: 'Coriander seed (100%)', storage: 'Store in a cool, dry place in an airtight container.', shelf: 270,
    hsn: '09092219', image: 'coriander', sku: 'COR',
    variants: [g('100 g', 100, 41, 29, 0), g('200 g', 200, 79, 55, 1), g('500 g', 500, 196, 137, 2, { def: true }), g('1 kg', 1000, 392, 274, 3)],
  },
  {
    slug: 'chakki-fresh-atta', category: 'atta', color: 'dhania', name: 'Chakki Fresh Atta', name_hi: 'चक्की फ्रेश आटा', subtitle: 'Whole wheat flour',
    short_description: 'Whole wheat atta, stone-ground so the bran and germ stay in.',
    description: 'Whole wheat ground on a stone chakki so the bran and germ stay in the flour. Makes soft rotis and parathas with a full wheat taste.',
    highlights: ['100% whole wheat', 'Stone-ground (chakki)', 'Bran and germ retained'],
    ingredients: 'Whole wheat (100%)', storage: 'Store in a cool, dry place. Use within 3 months of opening.', shelf: 120,
    hsn: '11010000', image: 'chakki-fresh-atta', sku: 'ATA',
    variants: [g('5 kg', 5000, 499, 449, 0, { def: true, weight: 5150 }), g('10 kg', 10000, 999, 810, 1, { weight: 10250 })],
  },
  {
    slug: 'brown-atta', category: 'atta', color: 'sarson', name: 'Brown Atta', name_hi: 'ब्राउन आटा', subtitle: 'High-fibre whole wheat flour',
    short_description: 'Coarser whole wheat flour that keeps more of the bran.',
    description: 'A coarser grind of whole wheat that keeps more of the bran for extra fibre and a nuttier roti.',
    highlights: ['Whole wheat', 'Coarser grind with more bran', 'Stone-ground'],
    ingredients: 'Whole wheat (100%)', storage: 'Store in a cool, dry place. Use within 3 months of opening.', shelf: 120,
    hsn: '11010000', image: 'brown-atta', sku: 'BRA',
    variants: [g('5 kg', 5000, 599, 499, 0, { def: true, weight: 5150 }), g('10 kg', 10000, 1199, 850, 1, { weight: 10250 })],
  },
  {
    slug: 'panchrattan-atta', category: 'atta', color: 'aasmani', name: 'Panchrattan Atta', name_hi: 'पंचरत्न आटा', subtitle: 'Fibre with protein',
    short_description: 'Whole wheat atta blended with other grains for more fibre and protein.',
    description: 'Our Panchrattan atta blends whole wheat with other grains and pulses, stone-ground together for everyday rotis with more fibre and protein than plain atta.',
    highlights: ['Wheat with other grains and pulses', 'Stone-ground', 'For everyday rotis'],
    ingredients: 'Whole wheat and other grains/pulses (owner to confirm the exact list and proportions printed on the pack)', storage: 'Store in a cool, dry place. Use within 3 months of opening.', shelf: 120,
    hsn: '11029090', image: 'panchrattan-atta', sku: 'PRA',
    variants: [g('5 kg', 5000, 850, 699, 0, { def: true, weight: 5150 })],
  },
  {
    slug: 'kachi-ghani-mustard-oil', category: 'mustard-oil', color: 'sarson', name: 'Kachi Ghani Mustard Oil', name_hi: 'कच्ची घानी सरसों तेल', subtitle: 'Cold-pressed',
    short_description: 'Cold-pressed mustard oil with the sharp pungency of kachi ghani.',
    description: 'Pressed from mustard seed in a kachi ghani (cold press) and filtered, not refined, so it keeps its strong aroma and pungency. For tadka, pickles and everyday cooking.',
    highlights: ['Kachi ghani (cold-pressed)', 'Unrefined, filtered', 'Strong natural pungency'],
    ingredients: 'Mustard oil (100%)', storage: 'Store in a cool, dry place away from sunlight. Close the cap after use.', shelf: 270,
    hsn: '15149120', image: 'mustard', sku: 'MOL',
    variants: [g('500 ml', 500, 347, 270, 0, { unit: 'ml', weight: 520 }), g('1 litre', 1, 695, 520, 1, { def: true, unit: 'l', weight: 1000 }), g('2 litre', 2, 1350, 999, 2, { unit: 'l', weight: 1950 })],
  },
  {
    slug: 'kachi-ghani-mustard-oil-5l', category: 'mustard-oil', color: 'sarson', name: 'Kachi Ghani Mustard Oil, 5 L', name_hi: 'कच्ची घानी सरसों तेल 5 लीटर', subtitle: 'Family pack',
    short_description: 'The 5 litre family pack of our cold-pressed mustard oil.',
    description: 'Our kachi ghani mustard oil in a 5 litre can for larger families.',
    highlights: ['Kachi ghani (cold-pressed)', 'Unrefined, filtered', '5 litre can'],
    ingredients: 'Mustard oil (100%)', storage: 'Store in a cool, dry place away from sunlight.', shelf: 270,
    hsn: '15149120', image: 'mustard5', sku: 'MOL5',
    variants: [g('5 litre', 5, 1400, 999, 0, { def: true, unit: 'l', weight: 4800 })],
  },
  {
    slug: 'kachi-ghani-mustard-oil-15l', category: 'mustard-oil', color: 'sarson', name: 'Kachi Ghani Mustard Oil, 15 L', name_hi: 'कच्ची घानी सरसों तेल 15 लीटर', subtitle: 'Bulk tin',
    short_description: '15 litre tin for large households and kitchens.',
    description: 'Our kachi ghani mustard oil in a 15 litre tin for large households, dhabas and commercial kitchens.',
    highlights: ['Kachi ghani (cold-pressed)', 'Unrefined, filtered', '15 litre tin'],
    ingredients: 'Mustard oil (100%)', storage: 'Store in a cool, dry place away from sunlight.', shelf: 270,
    hsn: '15149120', image: 'mustard15', sku: 'MOL15',
    variants: [g('15 litre', 15, 3800, 2950, 0, { def: true, unit: 'l', weight: 14200 })],
  },
];

export async function seedCatalogue({ stock = 0 } = {}) {
  const cats = {};
  for (const c of CATEGORIES) {
    const [row] = await Category.findOrCreate({ where: { slug: c.slug }, defaults: c });
    cats[c.slug] = row;
  }
  let created = 0;
  for (const [i, p] of PRODUCTS.entries()) {
    if (await Product.findOne({ where: { slug: p.slug } })) continue;
    await sequelize.transaction(async (transaction) => {
      const product = await Product.create(
        {
          category_id: cats[p.category].id, slug: p.slug, name: p.name, name_hi: p.name_hi, subtitle: p.subtitle, color: p.color,
          short_description: p.short_description, description: p.description, highlights: p.highlights, ingredients: p.ingredients,
          storage_instructions: p.storage, shelf_life_days: p.shelf, hsn_code: p.hsn, gst_rate_bp: 500, is_featured: i < 6, sort_order: i,
          seo_title: `${p.name}${p.name_hi ? ` (${p.subtitle?.split(' ·')[0] || ''})` : ''} | Parosa`.replace(' ()', '').slice(0, 70),
          seo_description: `${p.short_description} Buy online from Parosa with delivery across India and cash on delivery.`.slice(0, 170),
        },
        { transaction },
      );
      await ProductImage.create({ product_id: product.id, path: `/media/products/${p.image}`, alt: `${p.name} pack`, width: 1200, height: 1200, sort_order: 0 }, { transaction });
      for (const vr of p.variants) {
        const unit = vr.unit || 'g';
        await Variant.create(
          {
            product_id: product.id,
            sku: `${p.sku}-${vr.label.replace(/\s+/g, '').toUpperCase()}`,
            label: vr.label,
            net_qty_value: unit === 'g' ? vr.grams : vr.grams,
            net_qty_unit: unit === 'g' ? 'g' : unit,
            mrp_paise: vr.mrp * 100,
            price_paise: vr.price * 100,
            weight_grams: vr.weight || Math.round(vr.grams * 1.1 + 20),
            length_cm: 20, breadth_cm: 15, height_cm: vr.grams >= 5000 || unit !== 'g' ? 25 : 6,
            stock_on_hand: stock,
            is_default: Boolean(vr.def),
            sort_order: vr.sort,
          },
          { transaction },
        );
      }
    });
    created += 1;
  }
  return created;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const stockArg = process.argv.find((a) => a.startsWith('--stock='));
  const stock = stockArg ? Number(stockArg.split('=')[1]) : 0;
  if (config.isProd && stock > 0) throw new Error('Refusing to seed stock in production. Set stock in Admin → Inventory.');
  await createMigrator().up();
  const n = await seedCatalogue({ stock });
  console.log(`Seeded ${n} products.`);
  await sequelize.close();
}
