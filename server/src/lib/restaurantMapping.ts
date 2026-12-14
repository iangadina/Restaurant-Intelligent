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

/**
 * Normalises provider labels so `fast_food`, `Fast Food` and `fast-food` all
 * match the same rule.
 */
function normalizeLabel(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[_/-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Maps provider type labels, descriptions and names to the app's categories.
 * Provider descriptions matter: SerpAPI often sends `type: undefined` but a
 * useful `description` such as "Fast food restaurant".
 */
export function categoryFromText(raw: string): RestaurantCategory {
  const text = normalizeLabel(raw);

  if (/\bseafood\b/.test(text)) return 'Seafood';
  if (/\bsteak(house)?\b/.test(text)) return 'Steakhouse';
  if (/\bpizza|pizzeria\b/.test(text)) return 'Pizzeria';
  if (/\blounge\b/.test(text)) return 'Lounge';
  if (/\bbar\b/.test(text) && /\bgrill\b/.test(text)) return 'Bar & Grill';
  if (/\bbar\b|\bpub\b|night club|nightclub/.test(text)) return 'Bar & Grill';
  if (/\bbistro\b/.test(text)) return 'Bistro';
  if (
    /\bcafe\b|\bcoffee\b|bakery|\bcake\b|dessert|ice cream|tea house|\bjuice\b|smoothie|donut|pastry/.test(
      text,
    )
  ) {
    return 'Cafe';
  }
  if (
    /fast food|takeaway|take away|hamburger|\bburger\b|\bchicken\b|food court|kebab|shawarma|sandwich/.test(
      text,
    )
  ) {
    return 'Fast Food';
  }
  if (/\bgrill\b|barbecue|\bbbq\b/.test(text)) return 'Grill';
  if (
    /\basian\b|sushi|chinese|japanese|\bthai\b|indian|korean|noodle|ramen|vietnamese/.test(text)
  ) {
    return 'Asian Fusion';
  }
  if (/middle eastern|lebanese|\barab\b|turkish|yemeni|persian|israeli/.test(text)) {
    return 'Middle Eastern';
  }
  if (/\bswahili\b|zanzibari/.test(text)) return 'Swahili';
  if (/\bkenyan\b|\bafrican\b|east african|ethiopian|ugandan|tanzanian|somali/.test(text)) {
    return 'Kenyan';
  }
  if (/\bfamily\b/.test(text)) return 'Family';
  if (/\bfarm\b/.test(text)) return 'Farm-to-table';
  return 'Continental';
}

/** Canonical names for chains that appear repeatedly across Kenyan cities. */
export const CHAIN_BRANDS = [
  'Chicken Inn',
  'Pizza Inn',
  'Java House',
  'Galitos',
  'Artcaffe',
  'KFC',
  'Big Square',
  'Chicken Cottage',
  'Pizza Hut',
  "Domino's",
  'Subway',
  'Burger King',
  'Starbucks',
  'Creamy Inn',
  'Mugg & Bean',
  'Ocean Basket',
  'Planet Yogurt',
] as const;

function comparableName(value: string): string {
  return value
    .toLowerCase()
    .replace(/['\u2018\u2019\u02bc`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Detects the canonical brand for a venue name, if it belongs to a chain. */
export function detectBrand(name: string): string | undefined {
  const normalized = ` ${comparableName(name)} `;
  return CHAIN_BRANDS.find((brand) => normalized.includes(` ${comparableName(brand)} `));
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
