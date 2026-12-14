import type { City } from '../types';

/**
 * Curated neighbourhoods used by the full-city discovery sweep.
 *
 * A single "restaurants in Nairobi" query only sees Google's top-ranked page.
 * Querying each neighbourhood separately surfaces the local long tail, which
 * is then merged back into one stored venue set.
 */
export const CITY_AREAS: Record<City, string[]> = {
  Nairobi: [
    'CBD',
    'Westlands',
    'Kilimani',
    'Kileleshwa',
    'Lavington',
    'Karen',
    'Parklands',
    'Eastleigh',
    'Embakasi',
    'Kasarani',
    'Ngara',
    'South B',
    'South C',
    'Langata',
    'Ruaka',
    'Rongai',
    'Thika Road',
    'Ngong Road',
    'Hurlingham',
    'Gigiri',
    'Donholm',
    'Buruburu',
    'Dagoretti',
  ],
  Mombasa: [
    'Nyali',
    'Bamburi',
    'Mombasa Island',
    'Likoni',
    'Changamwe',
    'Mtwapa',
    'Shanzu',
    'Diani',
    'Tudor',
    'Miritini',
    'Bondeni',
    'Makupa',
  ],
  Kisumu: [
    'CBD',
    'Milimani',
    'Nyalenda',
    'Kondele',
    'Mamboleo',
    'Riat Hills',
    'Otonglo',
    'Kibos',
    'Ahero',
    'Maseno',
  ],
  Nakuru: [
    'CBD',
    'Milimani',
    'Nakuru West',
    'Section 58',
    'Lanet',
    'Naka',
    'Kiamunyi',
    'Bahati',
    'Gilgil',
  ],
  Eldoret: [
    'CBD',
    'Langas',
    'Kapsoya',
    'Elgon View',
    'Pioneer',
    'Kimumu',
    'Annex',
    'Sosiani',
    'Moi University',
  ],
};

/** Extra category queries that catch venues a generic restaurant query ranks away. */
export const SWEEP_CATEGORIES = ['cafe', 'fast food', 'pizza', 'chicken', 'bar', 'bakery'];

/** Chain checks so well-known brands are never missing from a city sweep. */
export const SWEEP_BRANDS = [
  'Chicken Inn',
  'Pizza Inn',
  'Second Cup',
  'Java House',
  'KFC',
  'Galitos',
  'Artcaffe',
  'Big Square',
  'Chicken Cottage',
  'Pizza Hut',
];

const AREA_LOOKUP = Object.entries(CITY_AREAS)
  .flatMap(([city, areas]) => areas.map((area) => ({ city: city as City, area })))
  .sort((a, b) => b.area.length - a.area.length);

/**
 * Provider addresses often start with a Google Plus code
 * ("PRR8+7R7, 3rd Parklands Ave, Nairobi"). It is precise but unreadable, so
 * it is stored separately and removed from the display address.
 */
export function plusCodeFromAddress(address: string | undefined): string | undefined {
  const match = (address ?? '').trim().match(/^([23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3})\b/i);
  return match?.[1]?.toUpperCase();
}

/** Removes a leading Plus code and the comma that follows it. */
export function stripPlusCode(address: string | undefined): string {
  return (address ?? '')
    .replace(/^[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}\b\s*,?\s*/i, '')
    .trim();
}

/** Finds a known neighbourhood mentioned in a free-form provider address. */
export function areaFromAddress(address: string | undefined): string {
  const text = ` ${stripPlusCode(address).toLowerCase()} `;
  const match = AREA_LOOKUP.find(({ area }) => {
    const needle = ` ${area.toLowerCase()} `;
    if (text.includes(needle)) return true;
    // Handle punctuation such as "Nyali, Mombasa" and "Westlands."
    return new RegExp(`(^|[^a-z])${escapeRegExp(area.toLowerCase())}([^a-z]|$)`).test(text);
  });
  return match?.area ?? '';
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
