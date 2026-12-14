import { Router } from 'express';
import type { City, DiscoveryFilters, DiscoveryResult, Restaurant, RestaurantCategory } from '../types';
import { CITIES } from '../types';
import { config } from '../config/env';
import { sampleRestaurants } from '../data/restaurants';
import { badGateway, badRequest, notFound } from '../lib/errors';
import {
  categoryFromText,
  detectBrand,
  isClearlyNonFoodVenue,
  isFoodVenue,
} from '../lib/restaurantMapping';
import { toRestaurant as serializeRestaurant } from '../lib/serialize';
import { asyncHandler, optionalString } from '../lib/validate';
import { RestaurantModel } from '../models/Restaurant';
import { LeadModel } from '../models/Lead';
import { mapSerpApiRestaurant, searchSerpApiLocal } from '../services/serpApiService';
import { storeDiscoveredRestaurants, type DiscoveryPersistence } from '../services/discoveryStore';
import { getDiscoverySweep, startDiscoverySweep } from '../services/discoverySweep';
import { findVenueEmails } from '../services/researchService';
import { makeActivity, scoreForLead } from '../services/leadService';
import { getWorkspaceSettings } from '../services/settingsService';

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

interface LiveSearchPayload {
  restaurants: Restaurant[];
  provider: 'google' | 'serpapi';
  note: string;
  durationMs: number;
}

interface LiveSearch extends LiveSearchPayload {
  persistence: DiscoveryPersistence;
}

const inflight = new Map<string, Promise<LiveSearch>>();

/**
 * Search identity covers only what changes the upstream query. Rating, contact
 * and website filters are applied after lookup, so changing them never spends
 * another SerpAPI request or changes which venues are stored.
 */
function discoverySearchKey(filters: DiscoveryFilters): string {
  return JSON.stringify({
    query: normalizeQuery(filters),
    city: filters.city ?? 'All',
    category: filters.category ?? 'All',
  });
}

const STORED_STOP_WORDS = new Set([
  'and',
  'best',
  'for',
  'in',
  'kenya',
  'near',
  'of',
  'restaurant',
  'restaurants',
  'the',
  'top',
  'with',
]);

function normalizeSearchText(value: string): string {
  return value
    .toLowerCase()
    // Keep apostrophes inside names glued together: "Galito's" -> "galitos".
    .replace(/['\u2018\u2019\u02bc`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function storedQueryTokens(filters: DiscoveryFilters): string[] {
  const base = filters.query?.trim();
  if (!base) return [];
  return normalizeSearchText(base)
    .split(' ')
    .filter((token) => token.length > 2 && !STORED_STOP_WORDS.has(token));
}

function matchesStoredQuery(restaurant: Restaurant, filters: DiscoveryFilters): boolean {
  const tokens = storedQueryTokens(filters);
  if (tokens.length === 0) return true;
  const haystack = normalizeSearchText(
    [
      restaurant.name,
      restaurant.category,
      restaurant.city,
      restaurant.area,
      restaurant.address,
      restaurant.description ?? '',
    ].join(' '),
  );
  return tokens.every((token) => haystack.includes(token));
}

function applyFilters(restaurants: Restaurant[], filters: DiscoveryFilters): Restaurant[] {
  return restaurants
    .filter((restaurant) => restaurant.rating >= (filters.minRating ?? 0))
    .filter((restaurant) => restaurant.reviewCount >= (filters.minReviews ?? 0))
    .filter((restaurant) => (filters.hasPhone ? Boolean(restaurant.phone) : true))
    .filter((restaurant) => (filters.hasWebsite ? Boolean(restaurant.website) : true))
    .filter((restaurant) => (filters.missingWebsite ? !restaurant.website : true))
    .filter((restaurant) => (filters.hasEmail ? Boolean(restaurant.email) : true))
    .filter((restaurant) => (filters.missingEmail ? !restaurant.email : true))
    .filter((restaurant) =>
      filters.hasContact
        ? Boolean(restaurant.phone || restaurant.website || restaurant.email)
        : true,
    )
    .filter((restaurant) => (filters.hideChains ? !restaurant.chain : true))
    .filter((restaurant) =>
      filters.category && filters.category !== 'All' ? restaurant.category === filters.category : true,
    )
    .sort((a, b) => b.rating - a.rating || b.reviewCount - a.reviewCount);
}

/**
 * Serves already stored venues for a search without calling SerpAPI. Used for
 * filter changes and page loads; a venue is only fetched live when the owner
 * presses Search/Run discovery.
 */
async function searchStored(filters: DiscoveryFilters): Promise<Restaurant[]> {
  const query: Record<string, unknown> = {};
  if (filters.city && filters.city !== 'All') query.city = filters.city;

  const docs = await RestaurantModel.find(query).lean();
  const base = docs
    .map((doc) => serializeRestaurant(doc))
    // Live venues are already filtered when they are stored. Re-check legacy
    // rows leniently so a saved venue never disappears from filtered views.
    .filter(
      (restaurant) =>
        !isClearlyNonFoodVenue({ name: restaurant.name, description: restaurant.description }),
    )
    .filter((restaurant) => matchesStoredQuery(restaurant, filters))
    .filter((restaurant) =>
      filters.category && filters.category !== 'All'
        ? restaurant.category === filters.category
        : true,
    );

  return applyFilters(base, filters);
}

function providerFromRestaurants(restaurants: Restaurant[]): DiscoveryResult['meta']['provider'] {
  if (restaurants.some((restaurant) => restaurant.source === 'serpapi')) return 'serpapi';
  if (restaurants.some((restaurant) => restaurant.source === 'google')) return 'google';
  if (config.googlePlacesApiKey) return 'google';
  if (config.serpApiKey) return 'serpapi';
  return 'mock';
}

function toCity(value: string | undefined, fallback: City): City {
  if (value && (CITIES as readonly string[]).includes(value)) return value as City;
  return fallback;
}

function mapCategory(place: GooglePlace): RestaurantCategory {
  return categoryFromText(
    [
      place.primaryType ?? '',
      place.primaryTypeDisplayName?.text ?? '',
      place.editorialSummary?.text ?? '',
      place.displayName?.text ?? '',
    ]
      .filter(Boolean)
      .join(' '),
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

  const name = place.displayName?.text ?? 'Unknown venue';
  if (
    !isFoodVenue({
      name,
      type: place.primaryType,
      types: place.primaryTypeDisplayName?.text ? [place.primaryTypeDisplayName.text] : [],
      description: place.editorialSummary?.text,
    })
  ) {
    return null;
  }
  const brand = detectBrand(name);

  return {
    id: `g-${place.id}`.replace(/[^a-zA-Z0-9_-]/g, '-'),
    name,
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
    brand,
    chain: Boolean(brand),
  };
}

async function searchGoogle(filters: DiscoveryFilters): Promise<LiveSearchPayload> {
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

async function searchSerp(filters: DiscoveryFilters): Promise<LiveSearchPayload> {
  const started = Date.now();
  const fallbackCity = toCity(filters.city === 'All' ? undefined : filters.city, 'Nairobi');
  const query = normalizeQuery(filters);

  const run = () => searchSerpApiLocal(query, config.serpApiMaxResults);
  let results: Awaited<ReturnType<typeof searchSerpApiLocal>>;
  try {
    results = await run();
  } catch (error) {
    // Google Maps sometimes returns "Failed to retrieve maps results" for a
    // valid query. One retry recovers most of these without hiding a real
    // outage (a second failure still surfaces to the client).
    const message = error instanceof Error ? error.message : '';
    if (!/Failed to retrieve maps results|took too long/i.test(message)) throw error;
    await new Promise((resolve) => setTimeout(resolve, 1200));
    results = await run();
  }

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
  const haystack = normalizeSearchText(
    [
      restaurant.name,
      restaurant.category,
      restaurant.city,
      restaurant.area,
      restaurant.address,
      restaurant.description ?? '',
    ].join(' '),
  );
  return normalizeSearchText(query)
    .split(' ')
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
    .filter((restaurant) => restaurant.reviewCount >= (filters.minReviews ?? 0))
    .filter((restaurant) => (filters.hasPhone ? Boolean(restaurant.phone) : true))
    .filter((restaurant) => (filters.hasWebsite ? Boolean(restaurant.website) : true))
    .filter((restaurant) => (filters.missingWebsite ? !restaurant.website : true))
    .filter((restaurant) => (filters.hasEmail ? Boolean(restaurant.email) : true))
    .filter((restaurant) => (filters.missingEmail ? !restaurant.email : true))
    .filter((restaurant) =>
      filters.hasContact
        ? Boolean(restaurant.phone || restaurant.website || restaurant.email)
        : true,
    )
    .filter((restaurant) => (filters.hideChains ? !restaurant.chain : true))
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

async function runLiveSearch(filters: DiscoveryFilters): Promise<LiveSearch> {
  let payload: LiveSearchPayload;

  if (config.googlePlacesApiKey) {
    try {
      payload = await searchGoogle(filters);
    } catch (googleError) {
      console.warn('[places] Google Places search failed', googleError);
      if (!config.serpApiKey) {
        throw badGateway(
          'Live Google Places discovery is temporarily unavailable. Check the API key or try again shortly.',
        );
      }
      try {
        payload = {
          ...(await searchSerp(filters)),
          note: 'Google Places was unavailable; showing live SerpAPI results.',
        };
      } catch (serpError) {
        console.warn('[places] SerpAPI fallback failed', serpError);
        throw badGateway('Live discovery is temporarily unavailable. Try again shortly.');
      }
    }
  } else {
    try {
      payload = await searchSerp(filters);
    } catch (error) {
      console.warn('[places] SerpAPI search failed', error);
      throw badGateway('Live SerpAPI discovery is temporarily unavailable. Try again shortly.');
    }
  }

  const persistence = await storeDiscoveredRestaurants(payload.restaurants);
  return { ...payload, persistence };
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
    sweep: Boolean(config.serpApiKey),
  });
});

placesRouter.post(
  '/sweep',
  asyncHandler(async (req, res) => {
    const city = req.body?.city;
    if (typeof city !== 'string' || !(CITIES as readonly string[]).includes(city)) {
      throw badRequest(`city must be one of: ${CITIES.join(', ')}`);
    }
    if (!config.serpApiKey) {
      throw badGateway('Full-city discovery sweep requires SERPAPI_API_KEY on the API server.');
    }
    res.status(202).json(startDiscoverySweep(city as City));
  }),
);

placesRouter.get(
  '/sweep/:id',
  asyncHandler(async (req, res) => {
    const sweep = getDiscoverySweep(req.params.id);
    if (!sweep) throw notFound('That discovery sweep has expired. Start a new one.');
    res.json(sweep);
  }),
);

placesRouter.post(
  '/search',
  asyncHandler(async (req, res) => {
    const body = req.body ?? {};
    const website =
      body.website === 'has' || body.website === 'none'
        ? body.website
        : body.hasWebsite === true
          ? 'has'
          : body.missingWebsite === true
            ? 'none'
            : 'any';
    const email =
      body.email === 'has' || body.email === 'none'
        ? body.email
        : body.hasEmail === true
          ? 'has'
          : body.missingEmail === true
            ? 'none'
            : 'any';
    const filters: DiscoveryFilters = {
      query: typeof body.query === 'string' ? body.query : '',
      city: typeof body.city === 'string' ? (body.city as City) : 'All',
      category: typeof body.category === 'string' ? (body.category as RestaurantCategory) : 'All',
      minRating: Number.isFinite(Number(body.minRating)) ? Number(body.minRating) : undefined,
      minReviews: Number.isFinite(Number(body.minReviews)) ? Number(body.minReviews) : undefined,
      hasPhone: Boolean(body.hasPhone),
      hasWebsite: website === 'has',
      missingWebsite: website === 'none',
      hasEmail: email === 'has',
      missingEmail: email === 'none',
      hasContact: Boolean(body.hasContact),
      hideChains: Boolean(body.hideChains),
    };
    const refresh = body.refresh === true;
    const searchKey = discoverySearchKey(filters);
    const started = Date.now();

    if (!config.googlePlacesApiKey && !config.serpApiKey) {
      res.json(searchMock(filters));
      return;
    }

    // Filter changes and page loads read stored venues; only an explicit
    // search spends a SerpAPI request.
    if (!refresh) {
      const stored = await searchStored(filters);
      const city = filters.city ?? 'All';
      const emptyNote =
        city !== 'All' && stored.length === 0
          ? `No stored venues match these filters in ${city}. Try "All Kenya", type a venue name and press Search, or run a full city sweep.`
          : 'No stored venues match these filters. Press Search to check SerpAPI.';
      res.json({
        restaurants: stored,
        meta: {
          provider: providerFromRestaurants(stored),
          query: filters.query ?? '',
          city,
          durationMs: Date.now() - started,
          isDemo: false,
          stored: true,
          note:
            stored.length > 0
              ? 'Showing venues already stored from earlier live searches. Press Search to check SerpAPI for new venues.'
              : emptyNote,
        },
      } satisfies DiscoveryResult);
      return;
    }

    let task = inflight.get(searchKey);
    if (!task) {
      task = runLiveSearch(filters);
      inflight.set(searchKey, task);
      const clear = () => inflight.delete(searchKey);
      task.then(clear, clear);
    }
    const live = await task;

    const result: DiscoveryResult = {
      restaurants: applyFilters(live.restaurants, filters),
      meta: {
        provider: live.provider,
        query: filters.query ?? '',
        city: filters.city ?? 'All',
        durationMs: Date.now() - started,
        isDemo: false,
        newCount: live.persistence.newCount,
        existingCount: live.persistence.existingCount,
        checkedAt: live.persistence.checkedAt,
        note: live.note,
      },
    };

    res.json(result);
  }),
);

/** Finds public email candidates for a stored venue without saving them. */
placesRouter.post(
  '/:id/find-email',
  asyncHandler(async (req, res) => {
    const doc = await RestaurantModel.findOne({ id: req.params.id }).lean();
    if (!doc) throw notFound('Restaurant not found');
    const restaurant = serializeRestaurant(doc);

    const emails = await findVenueEmails({
      name: restaurant.name,
      city: restaurant.city,
      website: restaurant.website,
    });

    res.json({
      emails,
      website: restaurant.website,
      name: restaurant.name,
    });
  }),
);

/**
 * Saves a verified email (or other contact field) onto a discovered venue and
 * mirrors it to any lead imported from that venue.
 */
placesRouter.patch(
  '/:id/contact',
  asyncHandler(async (req, res) => {
    const doc = await RestaurantModel.findOne({ id: req.params.id });
    if (!doc) throw notFound('Restaurant not found');

    const email = optionalString(req.body?.email, { max: 160 });
    const phone = optionalString(req.body?.phone, { max: 60 });
    const website = optionalString(req.body?.website, { max: 300 });
    if (email === undefined && phone === undefined && website === undefined) {
      throw badRequest('Provide an email, phone or website to save.');
    }
    if (email !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw badRequest('That email address is not valid.');
    }

    const patch: Record<string, string> = {};
    if (email !== undefined) patch.email = email;
    if (phone !== undefined) patch.phone = phone;
    if (website !== undefined) patch.website = website;
    doc.set(patch);
    await doc.save();

    const settings = await getWorkspaceSettings();
    const actor = settings.profile.name;
    const linkedLeads = await LeadModel.find({ restaurantId: req.params.id });
    for (const lead of linkedLeads) {
      const changes: string[] = [];
      if (email !== undefined) {
        lead.set('email', email);
        changes.push(`email ${email}`);
      }
      if (phone !== undefined) {
        lead.set('phone', phone);
        changes.push(`phone ${phone}`);
      }
      if (website !== undefined) {
        lead.set('website', website);
        changes.push(`website ${website}`);
      }
      if (changes.length > 0) {
        lead.set('activities', [
          makeActivity('updated', `Saved ${changes.join(', ')} from public web research`, actor),
          ...(lead.get('activities') as unknown[]),
        ]);
        lead.set(
          'score',
          scoreForLead(
            {
              rating: Number(lead.get('rating') ?? 0),
              reviewCount: Number(lead.get('reviewCount') ?? 0),
              phone: (lead.get('phone') as string | undefined) ?? undefined,
              email: (lead.get('email') as string | undefined) ?? undefined,
              website: (lead.get('website') as string | undefined) ?? undefined,
              address: (lead.get('address') as string | undefined) ?? undefined,
              city: (lead.get('city') as string | undefined) ?? undefined,
              area: (lead.get('area') as string | undefined) ?? undefined,
              lat: (lead.get('lat') as number | undefined) ?? undefined,
              lng: (lead.get('lng') as number | undefined) ?? undefined,
              category: (lead.get('category') as string | undefined) ?? undefined,
            },
            settings.scoring,
          ),
        );
        await lead.save();
      }
    }

    res.json({
      restaurant: serializeRestaurant(doc.toObject()),
      updatedLeads: linkedLeads.map((lead) => lead.get('id')),
    });
  }),
);
