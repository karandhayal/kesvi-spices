// Words the shop uses about each category. Every sentence here restates the product
// data (ingredients, grind, pack sizes); nothing is claimed that is not on the pack.
export const CATEGORY_COPY = {
  combos: {
    hi: 'कॉम्बो',
    noun: 'boxes',
    title: 'Combo boxes',
    intro:
      'Our staples packed together and priced lower than buying each one: mustard oil with the three everyday spices, or a month of atta, oil and spices for the family.',
    seo: 'Combo boxes from Parosa: kachi ghani mustard oil with chilli, turmeric and coriander powder, and a monthly family box with chakki atta. Delivered across India.',
  },
  spices: {
    hi: 'मसाले',
    noun: 'spices',
    title: 'Ground spices',
    intro:
      'Single-ingredient spices: haldi, dhania and three red chillies. Nothing is added to any of them. Pick red chilli for colour with moderate heat, Jodhpuri for everyday Rajasthani cooking, and Teja when you want it properly hot.',
    seo: 'Turmeric, coriander and red chilli powders with nothing added. Single-ingredient spices from Parosa, packed in Rajasthan, delivered across India.',
  },
  atta: {
    hi: 'आटा',
    noun: 'atta',
    title: 'Chakki atta',
    intro:
      'Whole wheat ground on a stone chakki, so the bran and germ stay in the flour. Chakki fresh atta for everyday rotis, brown atta for a coarser grind with more bran, Panchrattan for wheat blended with other grains and pulses.',
    seo: 'Stone-ground chakki atta, brown atta and Panchrattan atta in 5 kg and 10 kg bags. Whole wheat with the bran and germ kept in. Delivered across India.',
  },
  'mustard-oil': {
    hi: 'सरसों तेल',
    noun: 'oils',
    title: 'Kachi ghani mustard oil',
    intro:
      'Pressed cold from mustard seed and filtered, not refined, so it keeps its sharp smell and bite. Sold from a 500 ml bottle up to a 15 litre tin.',
    seo: 'Kachi ghani (cold-pressed) mustard oil, filtered not refined. Bottles, 5 litre cans and 15 litre tins from Parosa, delivered across India.',
  },
};

export const categoryHi = (slug) => CATEGORY_COPY[slug]?.hi;

export function shelfLife(days) {
  if (!days) return null;
  if (days % 365 === 0) return `${days / 365} year${days === 365 ? '' : 's'} from manufacture`;
  const months = Math.round(days / 30);
  return months >= 2 ? `${months} months from manufacture` : `${days} days from manufacture`;
}

export const sentence = (s = '') => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
