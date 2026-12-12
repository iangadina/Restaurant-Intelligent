import { Router } from 'express';
import type { City, DiscoveryFilters, DiscoveryResult, Restaurant, RestaurantCategory } from '../types';
import { CITIES } from '../types';
import { config } from '../config/env';
import { sampleRestaurants } from '../data/restaurants';
import { badGateway } from '../lib/errors';
import { categoryFromText } from '../lib/restaurantMapping';
import { asyncHandler } from '../lib/validate';
import { mapSerpApiRestaurant, searchSerpApiLocal } from '../services/serpApiService';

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

interface CachedSearch {
  at: number;
  restaurants: Restaurant[];
  provider: 'google' | 'serpapi';
  note: string;
  durationMs: number;
}

const cache = new Map<string, CachedSearch>();
const inflight = new Map<string, Promise<CachedSearch>>();
const MAX_CACHE_ENTRIES = 200;

/**
 * Cache key covers only what changes the upstream query. Rating, phone and
 * website filters are applied after lookup, so tweaking them never spends
 * another SerpAPI request.
 */
function discoveryCacheKey(filters: DiscoveryFilters): string {
  return JSON.stringify({
    query: normalizeQuery(filters),
    city: filters.city ?? 'All',
    category: filters.category ?? 'All',
  });
}

function applyFilters(restaurants: Restaurant[], filters: DiscoveryFilters): Restaurant[] {
  return restaurants
    .filter((restaurant) => restaurant.rating >= (filters.minRating ?? 0))
    .filter((restaurant) => (filters.hasPhone ? Boolean(restaurant.phone) : true))
    .filter((restaurant) => (filters.hasWebsite ? Boolean(restaurant.website) : true))
    .filter((restaurant) =>
      filters.category && filters.category !== 'All' ? restaurant.category === filters.category : true,
    )
    .sort((a, b) => b.rating - a.rating || b.reviewCount - a.reviewCount);
}

function toCity(value: string | undefined, fallback: City): City {
  if (value && (CITIES as readonly string[]).includes(value)) return value as City;
  return fallback;
}

function mapCategory(place: GooglePlace): RestaurantCategory {
  return categoryFromText(
    `${place.primaryType ?? ''} ${place.primaryTypeDisplayName?.text ?? ''}`,
  );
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

async function searchGoogle(filters: DiscoveryFilters): Promise<Omit<CachedSearch, 'at'>> {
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
      .sort((a, b) => b.rating - a.rating || b.reviewCount - a.reviewCount);

    return {
      restaurants,
      provider: 'google',
      durationMs: Date.now() - started,
      note: 'Live Google Places results proxied through the API server.',
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function searchSerp(filters: DiscoveryFilters): Promise<Omit<CachedSearch, 'at'>> {
  const started = Date.now();
  const fallbackCity = toCity(filters.city === 'All' ? undefined : filters.city, 'Nairobi');
  const results = await searchSerpApiLocal(normalizeQuery(filters), config.serpApiMaxResults);

  const restaurants = results
    .map((result) => mapSerpApiRestaurant(result, fallbackCity))
    .filter((restaurant): restaurant is Restaurant => Boolean(restaurant))
    .sort((a, b) => b.rating - a.rating || b.reviewCount - a.reviewCount);

  return {
    restaurants,
    provider: 'serpapi',
    durationMs: Date.now() - started,
    note: `Live SerpAPI Google Maps results (${restaurants.length} venues, up to ${config.serpApiMaxResults} per search).`,
  };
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
        'DEMO DATA — fictional Kenyan venues generated for this prototype. Set GOOGLE_PLACES_API_KEY or SERPAPI_API_KEY for live results.',
    },
  };
}

placesRouter.get('/status', (_req, res) => {
  const provider = config.googlePlacesApiKey
    ? 'google'
    : config.serpApiKey
      ? 'serpapi'
      : 'mock';
  res.json({
    live: provider !== 'mock',
    provider,
    googlePlaces: Boolean(config.googlePlacesApiKey),
    serpApi: Boolean(config.serpApiKey),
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

    const cacheKey = discoveryCacheKey(filters);
    const started = Date.now();

    if (!config.googlePlacesApiKey && !config.serpApiKey) {
      res.json(searchMock(filters));
      return;
    }

    let base = cache.get(cacheKey);
    let cached = Boolean(base && Date.now() - base.at < config.placesCacheTtlMs);
    if (!cached) base = undefined;

    if (!base) {
      const pending = inflight.get(cacheKey);
      if (pending) {
        // Collapse concurrent identical searches into one upstream request.
        base = await pending;
        cached = true;
      } else {
        const task = (async (): Promise<CachedSearch> => {
          if (config.googlePlacesApiKey) {
            try {
              return { at: Date.now(), ...(await searchGoogle(filters)) };
            } catch (googleError) {
              console.warn('[places] Google Places search failed', googleError);
              if (!config.serpApiKey) {
                throw badGateway(
                  'Live Google Places discovery is temporarily unavailable. Check the API key or try again shortly.',
                );
              }
              try {
                return {
                  at: Date.now(),
                  ...(await searchSerp(filters)),
                  note: 'Google Places was unavailable; showing live SerpAPI results.',
                };
              } catch (serpError) {
                console.warn('[places] SerpAPI fallback failed', serpError);
                throw badGateway('Live discovery is temporarily unavailable. Try again shortly.');
              }
            }
          }

          try {
            return { at: Date.now(), ...(await searchSerp(filters)) };
          } catch (error) {
            console.warn('[places] SerpAPI search failed', error);
            throw badGateway('Live SerpAPI discovery is temporarily unavailable. Try again shortly.');
          }
        })();

        inflight.set(cacheKey, task);
        try {
          base = await task;
          if (cache.size >= MAX_CACHE_ENTRIES) {
            const oldest = cache.keys().next().value;
            if (oldest) cache.delete(oldest);
          }
          cache.set(cacheKey, base);
        } finally {
          inflight.delete(cacheKey);
        }
      }
    }

    const result: DiscoveryResult = {
      restaurants: applyFilters(base.restaurants, filters),
      meta: {
        provider: base.provider,
        query: filters.query ?? '',
        city: filters.city ?? 'All',
        durationMs: cached ? 0 : Date.now() - started,
        isDemo: false,
        cached,
        note: cached ? `${base.note} Served from the in-memory search cache.` : base.note,
      },
    };

    res.json(result);
  }),
);
