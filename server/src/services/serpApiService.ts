import { config } from '../config/env';
import { areaFromAddress, plusCodeFromAddress, stripPlusCode } from '../data/discoveryAreas';
import {
  cityFromAddress,
  categoryFromText,
  detectBrand,
  isFoodVenue,
  priceLevelFromText,
} from '../lib/restaurantMapping';
import type { City, Restaurant } from '../types';

/**
 * SerpAPI integration.
 *
 * Discovery uses the Google Maps engine, so it can replace the demo dataset
 * when Google Places is not configured. Research uses the regular Google
 * engine to find official websites and citable web snippets.
 */

export interface SerpApiLocalResult {
  title: string;
  rating?: number;
  reviews?: number;
  address?: string;
  phone?: string;
  website?: string;
  placeId?: string;
  type?: string;
  types?: string[];
  price?: string;
  description?: string;
  latitude?: number;
  longitude?: number;
}

export interface SerpApiWebResult {
  title: string;
  url: string;
  snippet: string;
}

interface SerpApiPayload {
  error?: string | { message?: string };
  local_results?: Array<Record<string, unknown>>;
  place_results?: Record<string, unknown>;
  organic_results?: Array<Record<string, unknown>>;
}

export function isSerpApiConfigured(): boolean {
  return Boolean(config.serpApiKey);
}

async function serpApiRequest(params: Record<string, string>): Promise<SerpApiPayload> {
  if (!config.serpApiKey) throw new Error('SerpAPI is not configured.');

  const search = new URLSearchParams({
    ...params,
    hl: 'en',
    gl: 'ke',
    api_key: config.serpApiKey,
  });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.serpApiTimeoutMs);

  try {
    const response = await fetch(`https://serpapi.com/search.json?${search.toString()}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      throw new Error(`SerpAPI responded ${response.status}.`);
    }
    const payload = (await response.json()) as SerpApiPayload;
    if (payload.error) {
      const message =
        typeof payload.error === 'string' ? payload.error : payload.error.message ?? 'unknown error';
      throw new Error(`SerpAPI error: ${message.slice(0, 180)}`);
    }
    return payload;
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('SerpAPI took too long to respond.');
    }
    const message = error instanceof Error ? error.message : 'unknown error';
    throw new Error(`SerpAPI request failed: ${message.slice(0, 180)}`);
  } finally {
    clearTimeout(timer);
  }
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function numberValue(value: unknown): number | undefined {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

export function parseSerpApiLocalResult(
  raw: Record<string, unknown>,
): SerpApiLocalResult | null {
  const title = stringValue(raw.title);
  if (!title) return null;
  const coords = (raw.gps_coordinates ?? {}) as Record<string, unknown>;
  // SerpAPI sometimes sends `type` as a string and sometimes as an array of
  // categories. Reading only the string form silently dropped venues such as
  // "Second Cup" whose type arrived as ["Cafe"].
  const typeList = Array.isArray(raw.type) ? stringList(raw.type) : [];
  const declaredTypes = stringList(raw.types);
  const types = [...new Set([...typeList, ...declaredTypes])];
  return {
    title,
    rating: numberValue(raw.rating),
    reviews: numberValue(raw.reviews),
    address: stringValue(raw.address),
    phone: stringValue(raw.phone),
    website: stringValue(raw.website),
    placeId: stringValue(raw.place_id),
    type: stringValue(raw.type) ?? typeList[0],
    types,
    price: stringValue(raw.price),
    description: stringValue(raw.description),
    latitude: numberValue(coords.latitude),
    longitude: numberValue(coords.longitude),
  };
}

const SERP_PAGE_SIZE = 20;
const SERP_MAX_RESULTS = 100;

function resultKey(result: SerpApiLocalResult): string {
  return result.placeId ?? `${result.title}|${result.address ?? ''}`;
}

function resultsFromPayload(
  payload: SerpApiPayload,
  includePlaceResult: boolean,
): SerpApiLocalResult[] {
  const raw = payload.local_results ?? (includePlaceResult && payload.place_results ? [payload.place_results] : []);
  return raw
    .map(parseSerpApiLocalResult)
    .filter((result): result is SerpApiLocalResult => Boolean(result));
}

/**
 * Google Maps search results, normalised for the discovery screen.
 *
 * The provider returns 20 venues per page. We fetch the remaining pages in
 * parallel (bounded by `limit` and SERP_MAX_RESULTS) and de-duplicate by place
 * id so a city search can surface far more than 20 venues.
 */
export async function searchSerpApiLocal(
  query: string,
  limit = SERP_PAGE_SIZE,
): Promise<SerpApiLocalResult[]> {
  const requested = Math.max(1, Math.min(SERP_MAX_RESULTS, Math.floor(limit) || SERP_PAGE_SIZE));
  const pageCount = Math.ceil(requested / SERP_PAGE_SIZE);

  const fetchPage = (page: number) =>
    serpApiRequest({
      engine: 'google_maps',
      type: 'search',
      q: query,
      ...(page > 0 ? { start: String(page * SERP_PAGE_SIZE) } : {}),
    });

  const firstPayload = await fetchPage(0);
  const pages: SerpApiPayload[] = [firstPayload];

  if (pageCount > 1 && resultsFromPayload(firstPayload, true).length === SERP_PAGE_SIZE) {
    const rest = await Promise.allSettled(
      Array.from({ length: pageCount - 1 }, (_, index) => fetchPage(index + 1)),
    );
    for (const settled of rest) {
      if (settled.status === 'fulfilled') {
        pages.push(settled.value);
      } else {
        console.warn('[serpapi] a Google Maps result page failed', settled.reason);
      }
    }
  }

  const results: SerpApiLocalResult[] = [];
  const seen = new Set<string>();

  for (const [index, payload] of pages.entries()) {
    const pageResults = resultsFromPayload(payload, index === 0);
    if (pageResults.length === 0) break;
    for (const result of pageResults) {
      const key = resultKey(result);
      if (seen.has(key)) continue;
      seen.add(key);
      results.push(result);
      if (results.length >= requested) return results;
    }
    if (pageResults.length < SERP_PAGE_SIZE) break;
  }

  return results;
}

function safeWebUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
    if (url.username || url.password) return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

/** General Google web results, used to find a venue's official site. */
export async function searchSerpApiWeb(query: string, limit = 8): Promise<SerpApiWebResult[]> {
  const payload = await serpApiRequest({
    engine: 'google',
    q: query,
    num: String(Math.min(10, Math.max(1, limit))),
  });

  return (payload.organic_results ?? [])
    .flatMap((raw) => {
      const url = safeWebUrl(raw.link);
      const title = stringValue(raw.title);
      if (!url || !title) return [];
      return [
        {
          title: title.slice(0, 200),
          url,
          snippet: stringValue(raw.snippet)?.slice(0, 400) ?? '',
        },
      ];
    })
    .slice(0, limit);
}

function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

/** Maps a SerpAPI Maps result onto the app's Restaurant contract. */
export function mapSerpApiRestaurant(
  result: SerpApiLocalResult,
  fallbackCity: City,
): Restaurant | null {
  if (typeof result.latitude !== 'number' || typeof result.longitude !== 'number') return null;
  // Free-text Maps searches also return schools, shops and hotels. Keep only
  // venues with a food or drink signal so name searches stay relevant.
  if (
    !isFoodVenue({
      name: result.title,
      type: result.type,
      types: result.types,
      description: result.description,
    })
  ) {
    return null;
  }
  const rawAddress = result.address ?? '';
  const idPart = result.placeId ? result.placeId : slug(`${result.title}-${rawAddress}`);
  if (!idPart) return null;
  const brand = detectBrand(result.title);

  return {
    id: `s-${idPart}`.replace(/[^a-zA-Z0-9_-]/g, '-'),
    name: result.title,
    category: categoryFromText(
      [result.type, ...(result.types ?? []), result.description, result.title]
        .filter(Boolean)
        .join(' '),
    ),
    city: cityFromAddress(rawAddress, fallbackCity),
    area: areaFromAddress(rawAddress),
    address: stripPlusCode(rawAddress) || rawAddress,
    plusCode: plusCodeFromAddress(rawAddress),
    brand,
    chain: Boolean(brand),
    lat: result.latitude,
    lng: result.longitude,
    rating: result.rating ?? 0,
    reviewCount: result.reviews ?? 0,
    phone: result.phone,
    website: result.website,
    priceLevel: priceLevelFromText(result.price),
    discoveredAt: new Date().toISOString(),
    source: 'serpapi',
    isDemo: false,
    description: result.description ?? result.type,
    placeId: result.placeId,
  };
}

const AGGREGATOR_HOSTS = [
  'facebook.com',
  'instagram.com',
  'twitter.com',
  'x.com',
  'tiktok.com',
  'linkedin.com',
  'youtube.com',
  'pinterest.com',
  'tripadvisor.com',
  'tripadvisor.co.ke',
  'yelp.com',
  'google.com',
  'goo.gl',
  'maps.app.goo.gl',
  'restaurantguru.com',
  'menupix.com',
  'zomato.com',
  'ubereats.com',
  'glovoapp.com',
  'jiji.co.ke',
  'yellowpageskenya.com',
  'wikipedia.org',
  'nairobirestaurants.co.ke',
];

function isAggregator(hostname: string): boolean {
  const host = hostname.replace(/^www\./, '').toLowerCase();
  return AGGREGATOR_HOSTS.some((candidate) => host === candidate || host.endsWith(`.${candidate}`));
}

function meaningfulTokens(name: string): string[] {
  const generic = new Set([
    'the',
    'and',
    'restaurant',
    'cafe',
    'grill',
    'about',
    'house',
    'hotel',
    'kitchen',
    'pizza',
    'coffee',
    'lounge',
    'bistro',
    'eatery',
    'place',
    'roof',
    'rooftop',
    'bar',
  ]);
  return name
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 4 && !generic.has(token));
}

/**
 * Chooses an official-looking result instead of a directory or social page.
 * Returns undefined when nothing matches the venue name, so research does not
 * crawl a random article.
 */
export function pickOfficialWebsite(
  results: SerpApiWebResult[],
  name: string,
): string | undefined {
  const tokens = meaningfulTokens(name);

  for (const result of results) {
    try {
      const url = new URL(result.url);
      if (isAggregator(url.hostname)) continue;
      if (/\.example\./i.test(url.hostname)) continue;
      const host = url.hostname.toLowerCase().replace(/^www\./, '');
      const hostMatches =
        tokens.some((token) => host.includes(token)) ||
        tokens.some((token) => slug(result.title).includes(token));
      if (hostMatches) return url.toString();
    } catch {
      // Ignore malformed results.
    }
  }

  return undefined;
}
