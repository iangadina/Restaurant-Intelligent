import type { City, RestaurantCategory } from '../types';
import { CITIES } from '../types';

/**
 * Google Maps returns every kind of business for a free-text query. These
 * patterns keep hardware stores, schools and hotels out of restaurant
 * discovery while accepting bars, cafés, bakeries and coffee shops.
 */
const FOOD_VENUE = new RegExp(
  [
    'restaurant',
    'cafe',
    'coffee',
    'bakery',
    '\\bbar\\b',
    '\\bpub\\b',
    'bistro',
    'grill',
    'pizz',
    'sushi',
    '\\bdeli\\b',
    'diner',
    'eatery',
    'food court',
    'fast food',
    'meal',
    'ice cream',
    'juice',
    'buffet',
    'steak',
    'seafood',
    'shawarma',
    'lounge',
    'brewery',
    'winery',
    'tea house',
    'chicken',
    'burger',
    'bbq',
    'barbecue',
    'smoothie',
    'dessert',
    'cake',
    'donut',
    'creamery',
    'noodle',
    'ramen',
    'taco',
    'kebab',
    'pastry',
    'sandwich',
    'breakfast',
    'brunch',
  ].join('|'),
);

/**
 * Retail and accommodation types that should stay rejected even when the type
 * also contains a food word ("wholesale food store", "hotel restaurant").
 */
const STRONG_NON_FOOD_VENUE = new RegExp(
  [
    'hotel',
    'lodging',
    'motel',
    'school',
    'university',
    'college',
    'academy',
    'institute',
    'supply store',
    'wholesal',
    'supermarket',
    'grocery',
    'convenience store',
    'butcher shop',
    'liquor store',
    'gas station',
    'repair shop',
    'electronics',
    'hardware',
    'pharmacy',
    'hospital',
    'clinic',
    '\\bbank\\b',
    '\\batm\\b',
    'real estate',
    'travel agency',
    'car dealer',
    'auto repair',
  ].join('|'),
);

const NON_FOOD_VENUE = new RegExp(
  [
    'school',
    'university',
    'college',
    'academy',
    'institute',
    'store',
    'shop',
    'market',
    'mall',
    'hotel',
    'lodging',
    'motel',
    'apartment',
    'repair',
    'gas station',
    'fuel',
    'hospital',
    'clinic',
    'pharmacy',
    '\\bbank\\b',
    '\\batm\\b',
    'office',
    'church',
    'mosque',
    'gym',
    'fitness',
    'salon',
    '\\bspa\\b',
    'laundry',
    'warehouse',
    'wholesal',
    'manufactur',
    'factory',
    'station',
    'airport',
    'parking',
    'real estate',
    'agency',
    'consult',
    'electronics',
    'hardware',
    'furniture',
    'boutique',
    'cosmetic',
    'mobile phone',
    'communication',
    'grocery',
    'supermarket',
    'butcher',
    'liquor',
    'travel',
    'tour',
    '\\bcar\\b',
    'auto',
    'motorcycle',
    'transport',
    'logistics',
    'freight',
    'business center',
    'event planner',
    'education',
  ].join('|'),
);

function venueText(input: {
  name?: string;
  type?: string;
  types?: string[];
  description?: string;
}): { typeText: string; nameText: string } {
  return {
    typeText: [input.type, ...(input.types ?? []), input.description ?? '']
      .filter(Boolean)
      .join(' ')
      .toLowerCase(),
    nameText: (input.name ?? '').toLowerCase(),
  };
}

/** True only when the provider gives a positive food/drink signal. */
export function isFoodVenue(input: {
  name?: string;
  type?: string;
  types?: string[];
  description?: string;
}): boolean {
  const { typeText, nameText } = venueText(input);
  // Strong retail/accommodation types stay rejected even when they mention a
  // food word. Everything else is accepted when it has a food signal, which
  // intentionally recovers "Coffee shop" and "Chicken shop".
  if (STRONG_NON_FOOD_VENUE.test(typeText)) return false;
  if (FOOD_VENUE.test(typeText)) return true;
  if (NON_FOOD_VENUE.test(typeText)) return false;
  return FOOD_VENUE.test(nameText);
}

/** Lenient legacy check: only rejects an explicit non-food type. */
export function isClearlyNonFoodVenue(input: {
  name?: string;
  type?: string;
  types?: string[];
  description?: string;
}): boolean {
  const { typeText } = venueText(input);
  return Boolean(typeText) && NON_FOOD_VENUE.test(typeText) && !FOOD_VENUE.test(typeText);
}

/** Maps provider type labels and names to the app's restaurant categories. */
export function categoryFromText(raw: string): RestaurantCategory {
  const text = raw.toLowerCase();
  if (text.includes('seafood')) return 'Seafood';
  if (text.includes('steak')) return 'Steakhouse';
  if (text.includes('pizza')) return 'Pizzeria';
  if (text.includes('cafe') || text.includes('coffee') || text.includes('bakery')) return 'Cafe';
  if (text.includes('fast_food') || text.includes('meal_takeaway') || text.includes('hamburger')) {
    return 'Fast Food';
  }
  if (text.includes('lounge')) return 'Lounge';
  if (text.includes('bistro')) return 'Bistro';
  if (text.includes('bar') || text.includes('pub') || text.includes('night_club')) return 'Bar & Grill';
  if (text.includes('grill') || text.includes('barbecue') || text.includes('bbq')) return 'Grill';
  if (
    text.includes('asian') ||
    text.includes('sushi') ||
    text.includes('chinese') ||
    text.includes('japanese') ||
    text.includes('thai') ||
    text.includes('indian') ||
    text.includes('korean')
  ) {
    return 'Asian Fusion';
  }
  if (
    text.includes('middle_eastern') ||
    text.includes('lebanese') ||
    text.includes('arab') ||
    text.includes('turkish')
  ) {
    return 'Middle Eastern';
  }
  if (text.includes('swahili')) return 'Swahili';
  if (text.includes('kenyan') || text.includes('african') || text.includes('ethiopian')) return 'Kenyan';
  if (text.includes('family')) return 'Family';
  if (text.includes('farm')) return 'Farm-to-table';
  return 'Continental';
}

/** Picks the first known city mentioned in a free-form address. */
export function cityFromAddress(address: string | undefined, fallback: City): City {
  const text = (address ?? '').toLowerCase();
  const match = CITIES.find((city) => text.includes(city.toLowerCase()));
  return match ?? fallback;
}

/** Converts Google-style price labels or "$"/"$$" strings to a 1–4 level. */
export function priceLevelFromText(value: string | undefined): 1 | 2 | 3 | 4 {
  if (!value) return 2;
  const amount = (value.match(/\$/g) ?? []).length;
  if (amount > 0) return Math.min(4, Math.max(1, amount)) as 1 | 2 | 3 | 4;
  const text = value.toLowerCase();
  if (/(free|inexpensive|budget|cheap)/.test(text)) return 1;
  if (/(moderate|mid)/.test(text)) return 2;
  if (/(expensive|premium|upscale)/.test(text)) return 3;
  if (/(very expensive|fine dining|luxury)/.test(text)) return 4;
  return 2;
}
