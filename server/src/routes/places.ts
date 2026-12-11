import { Router } from 'express';
import type { City, DiscoveryFilters, DiscoveryResult, Restaurant, RestaurantCategory } from '../types';
import { CITIES } from '../types';
import { config } from '../config/env';
import { sampleRestaurants } from '../data/restaurants';
import { asyncHandler } from '../lib/validate';

export const placesRouter = Router();

interface GooglePlace {
  id: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  rating?: number;
  userRatingCount?: number;
  nationalPhoneNumber?: string;
  internationalPhoneNumber?: string;
  websiteUri?: string;
  primaryType?: string;
  primaryTypeDisplayName?: { text?: string };
  priceLevel?: string;
  editorialSummary?: { text?: string };
  addressComponents?: Array<{ longText?: string; shortText?: string; types?: string[] }>;
}

interface CacheEntry {
  at: number;
  result: DiscoveryResult;
}

const cache = new Map<string, CacheEntry>();
const MAX_CACHE_ENTRIES = 200;

function toCity(value: string | undefined, fallback: City): City {
  if (value && (CITIES as readonly string[]).includes(value)) return value as City;
  return fallback;
}

function mapCategory(place: GooglePlace): RestaurantCategory {
  const text = `${place.primaryType ?? ''} ${place.primaryTypeDisplayName?.text ?? ''}`.toLowerCase();
  if (text.includes('seafood')) return 'Seafood';
  if (text.includes('steak')) return 'Steakhouse';
  if (text.includes('pizza')) return 'Pizzeria';
  if (text.includes('cafe') || text.includes('coffee') || text.includes('bakery')) return 'Cafe';
  if (text.includes('fast_food') || text.includes('meal_takeaway') || text.includes('hamburger')) return 'Fast Food';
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
  if (text.includes('middle_eastern') || text.includes('lebanese') || text.includes('arab') || text.includes('turkish')) {
    return 'Middle Eastern';
  }
  if (text.includes('swahili')) return 'Swahili';
  if (text.includes('kenyan') || text.includes('african') || text.includes('ethiopian')) return 'Kenyan';
  if (text.includes('family')) return 'Family';
  if (text.includes('farm')) return 'Farm-to-table';
  return 'Continental';
}

function mapPriceLevel(value: string | undefined): 1 | 2 | 3 | 4 {
  switch (value) {
    case 'PRICE_LEVEL_FREE':
    case 'PRICE_LEVEL_INEXPENSIVE':
      return 1;
    case 'PRICE_LEVEL_MODERATE':
      return 2;
    case 'PRICE_LEVEL_EXPENSIVE':
      return 3;
    case 'PRICE_LEVEL_VERY_EXPENSIVE':
      return 4;
    default:
      return 2;
  }
}

function areaFromComponents(place: GooglePlace): string {
  const components = place.addressComponents ?? [];
  const find = (...types: string[]) =>
    components.find((component) => types.some((type) => component.types?.includes(type)))?.longText;
  return find('sublocality_level_1', 'sublocality', 'neighborhood') ?? '';
}

function cityFromComponents(place: GooglePlace, fallback: City): City {
  const components = place.addressComponents ?? [];
  const locality = components.find((component) => component.types?.includes('locality'))?.longText;
  return toCity(locality, fallback);
}

function normalizeQuery(filters: DiscoveryFilters): string {
  const base = filters.query?.trim();
  if (base) return base;
  const category = filters.category && filters.category !== 'All' ? `${filters.category} restaurants` : 'restaurants';
  const city = filters.city && filters.city !== 'All' ? filters.city : 'Nairobi';
  return `${category} in ${city}, Kenya`;
}

function toRestaurant(place: GooglePlace, fallbackCity: City): Restaurant | null {
  const lat = place.location?.latitude;
  const lng = place.location?.longitude;
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;

  return {
    id: `g-${place.id}`.replace(/[^a-zA-Z0-9_-]/g, '-'),
    name: place.displayName?.text ?? 'Unknown venue',
    category: mapCategory(place),
    city: cityFromComponents(place, fallbackCity),
    area: areaFromComponents(place),
    address: place.formattedAddress ?? '',
    lat,
    lng,
    rating: typeof place.rating === 'number' ? place.rating : 0,
    reviewCount: typeof place.userRatingCount === 'number' ? place.userRatingCount : 0,
    phone: place.internationalPhoneNumber ?? place.nationalPhoneNumber,
    website: place.websiteUri,
    priceLevel: mapPriceLevel(place.priceLevel),
    discoveredAt: new Date().toISOString(),
    source: 'google',
    isDemo: false,
    description: place.editorialSummary?.text ?? place.primaryTypeDisplayName?.text,
    placeId: place.id,
  };
}

async function searchGoogle(filters: DiscoveryFilters): Promise<DiscoveryResult> {
  const started = Date.now();
  const fallbackCity = toCity(filters.city === 'All' ? undefined : filters.city, 'Nairobi');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);

  try {
    const response = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': config.googlePlacesApiKey,
        'X-Goog-FieldMask': [
          'places.id',
          'places.displayName',
          'places.formattedAddress',
          'places.location',
          'places.rating',
          'places.userRatingCount',
          'places.nationalPhoneNumber',
          'places.internationalPhoneNumber',
          'places.websiteUri',
          'places.primaryType',
          'places.primaryTypeDisplayName',
          'places.priceLevel',
          'places.editorialSummary',
          'places.addressComponents',
        ].join(','),
      },
      body: JSON.stringify({
        textQuery: normalizeQuery(filters),
        maxResultCount: 20,
        languageCode: 'en',
      }),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(`Google Places responded ${response.status}: ${detail.slice(0, 200)}`);
    }

    const payload = (await response.json()) as { places?: GooglePlace[] };
    const restaurants = (payload.places ?? [])
      .map((place) => toRestaurant(place, fallbackCity))
      .filter((restaurant): restaurant is Restaurant => Boolean(restaurant))
      .filter((restaurant) => restaurant.rating >= (filters.minRating ?? 0))
      .filter((restaurant) => (filters.hasPhone ? Boolean(restaurant.phone) : true))
      .filter((restaurant) => (filters.hasWebsite ? Boolean(restaurant.website) : true))
      .filter((restaurant) =>
        filters.category && filters.category !== 'All' ? restaurant.category === filters.category : true,
      )
      .sort((a, b) => b.rating - a.rating || b.reviewCount - a.reviewCount);

    return {
      restaurants,
      meta: {
        provider: 'google',
        query: filters.query ?? '',
        city: filters.city ?? 'All',
        durationMs: Date.now() - started,
        isDemo: false,
        note: 'Live Google Places results proxied through the API server.',
      },
    };
  } finally {
    clearTimeout(timeout);
  }
}

function matchesQuery(restaurant: Restaurant, query: string): boolean {
  if (!query.trim()) return true;
  const haystack = [
    restaurant.name,
    restaurant.category,
    restaurant.city,
    restaurant.area,
    restaurant.address,
    restaurant.description ?? '',
  ]
    .join(' ')
    .toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((token) => haystack.includes(token));
}

function searchMock(filters: DiscoveryFilters, note?: string): DiscoveryResult {
  const started = Date.now();
  const restaurants = sampleRestaurants
    .filter((restaurant) => matchesQuery(restaurant, filters.query ?? ''))
    .filter((restaurant) => !filters.city || filters.city === 'All' || restaurant.city === filters.city)
    .filter(
      (restaurant) =>
        !filters.category || filters.category === 'All' || restaurant.category === filters.category,
    )
    .filter((restaurant) => restaurant.rating >= (filters.minRating ?? 0))
    .filter((restaurant) => (filters.hasPhone ? Boolean(restaurant.phone) : true))
    .filter((restaurant) => (filters.hasWebsite ? Boolean(restaurant.website) : true))
    .sort((a, b) => b.rating - a.rating || b.reviewCount - a.reviewCount);

  return {
    restaurants,
    meta: {
      provider: 'mock',
      query: filters.query ?? '',
      city: filters.city ?? 'All',
      durationMs: Date.now() - started,
      isDemo: true,
      note:
        note ??
        'DEMO DATA — fictional Kenyan venues generated for this prototype. Set GOOGLE_PLACES_API_KEY for live results.',
    },
  };
}

placesRouter.get('/status', (_req, res) => {
  res.json({
    live: Boolean(config.googlePlacesApiKey),
    provider: config.googlePlacesApiKey ? 'google' : 'mock',
  });
});

placesRouter.post(
  '/search',
  asyncHandler(async (req, res) => {
    const body = req.body ?? {};
    const filters: DiscoveryFilters = {
      query: typeof body.query === 'string' ? body.query : '',
      city: typeof body.city === 'string' ? (body.city as City) : 'All',
      category: typeof body.category === 'string' ? (body.category as RestaurantCategory) : 'All',
      minRating: Number.isFinite(Number(body.minRating)) ? Number(body.minRating) : undefined,
      hasPhone: Boolean(body.hasPhone),
      hasWebsite: Boolean(body.hasWebsite),
    };

    const cacheKey = JSON.stringify(filters);
    const cached = cache.get(cacheKey);
    if (cached && Date.now() - cached.at < config.placesCacheTtlMs) {
      res.json(cached.result);
      return;
    }

    let result: DiscoveryResult;
    if (config.googlePlacesApiKey) {
      try {
        result = await searchGoogle(filters);
      } catch (error) {
        console.warn('[places] live search failed, serving demo data', error);
        result = searchMock(filters, 'Live Google Places request failed; showing demo data instead.');
      }
    } else {
      result = searchMock(filters);
    }

    if (cache.size >= MAX_CACHE_ENTRIES) {
      const oldest = cache.keys().next().value;
      if (oldest) cache.delete(oldest);
    }
    cache.set(cacheKey, { at: Date.now(), result });

    res.json(result);
  }),
);
