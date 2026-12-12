import type { City, RestaurantCategory } from '../types';
import { CITIES } from '../types';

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
