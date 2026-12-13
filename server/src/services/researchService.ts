import dns from 'node:dns/promises';
import { setDefaultResultOrder } from 'node:dns';
import net from 'node:net';
import { Agent, fetch as undiciFetch } from 'undici';
import { config } from '../config/env';
import type { ResearchSource, ResearchWebHighlight, VenueResearch } from '../types';
import { pickOfficialWebsite, searchSerpApiWeb, type SerpApiWebResult } from './serpApiService';

// Prefer IPv4 for outbound page fetches. Some hosts publish a NAT64 address
// that Node's auto family selection waits on even when IPv4 works.
setDefaultResultOrder('ipv4first');

/** Page fetches are pinned to IPv4 to avoid NAT64/dual-stack stalls. */
const pageAgent = new Agent({ connect: { family: 4 } as never });

/**
 * Public-web research for a venue.
 *
 * Two sources are combined:
 *  - Google Places details (only when GOOGLE_PLACES_API_KEY is configured)
 *  - The venue's own public website (homepage plus up to two relevant pages)
 *
 * Everything is fetched server-side. The browser never talks to third-party
 * sites directly, and no API key or private address is exposed.
 */

const USER_AGENT =
  'RestaurantIntelligenceBot/1.0 (+https://github.com/iangadina/Restaurant-Intelligent)';
const MAX_HTML_BYTES = 1_500_000;
const MAX_TEXT_CHARS = 24_000;
const MAX_PAGES = 3;
const MAX_REDIRECTS = 3;

interface CacheEntry {
  at: number;
  research: VenueResearch;
}

const cache = new Map<string, CacheEntry>();
const MAX_CACHE_ENTRIES = 200;

interface RobotsRules {
  allow: string[];
  disallow: string[];
}

const robotsCache = new Map<string, { at: number; rules: RobotsRules | null }>();

/* -------------------------------------------------------------------------- */
/* Network safety                                                             */
/* -------------------------------------------------------------------------- */

const V4_BLOCKED: Array<[string, number]> = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
];

function ipv4ToNumber(ip: string): number {
  return ip.split('.').reduce((total, part) => (total << 8) + Number(part), 0) >>> 0;
}

/** True for loopback, link-local, private, documentation and multicast ranges. */
export function isPrivateIp(raw: string): boolean {
  const ip = raw
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .split('%')[0];

  if (net.isIPv4(ip)) {
    const value = ipv4ToNumber(ip);
    return V4_BLOCKED.some(([block, bits]) => {
      const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
      return (value & mask) === (ipv4ToNumber(block) & mask);
    });
  }

  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('::ffff:')) {
      const mapped = ip.slice('::ffff:'.length);
      if (net.isIPv4(mapped)) return isPrivateIp(mapped);
    }
    const head = ip.split(':')[0];
    if (/^f[cd]/.test(head)) return true; // fc00::/7 unique local
    if (/^fe[89ab]/.test(head)) return true; // fe80::/10 link local
    if (/^ff/.test(head)) return true; // multicast
    return false;
  }

  return true;
}

function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  return (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.home.arpa')
  );
}

/** Validates a URL and resolves it, rejecting private/internal destinations. */
export async function assertPublicHttpUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('That is not a valid web address.');
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Only http and https addresses can be researched.');
  }
  if (url.username || url.password) {
    throw new Error('Web addresses with embedded credentials are not allowed.');
  }
  if (isBlockedHostname(url.hostname)) {
    throw new Error('Private or internal addresses cannot be researched.');
  }

  if (net.isIP(url.hostname)) {
    if (isPrivateIp(url.hostname)) {
      throw new Error('Private or internal addresses cannot be researched.');
    }
    return url;
  }

  let addresses: Array<{ address: string }>;
  try {
    addresses = await dns.lookup(url.hostname, { all: true, verbatim: true });
  } catch {
    throw new Error(`Could not resolve ${url.hostname}.`);
  }
  if (addresses.length === 0) throw new Error(`Could not resolve ${url.hostname}.`);
  if (addresses.some((entry) => isPrivateIp(entry.address))) {
    throw new Error('That address resolves to a private or internal network.');
  }

  return url;
}

/* -------------------------------------------------------------------------- */
/* Small utilities                                                            */
/* -------------------------------------------------------------------------- */

const ENTITY_MAP: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  copy: '©',
  reg: '®',
  trade: '™',
  euro: '€',
  pound: '£',
  yen: '¥',
  middot: '·',
  bull: '•',
};

export function decodeEntities(value: string): string {
  return value.replace(/&(#x?[0-9a-f]+|[a-z][a-z0-9]*);/gi, (match, entity: string) => {
    if (entity.startsWith('#')) {
      const hex = entity[1]?.toLowerCase() === 'x';
      const code = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        try {
          return String.fromCodePoint(code);
        } catch {
          return match;
        }
      }
      return match;
    }
    return ENTITY_MAP[entity.toLowerCase()] ?? match;
  });
}

/** Converts an HTML fragment to readable text without a DOM dependency. */
export function htmlToText(html: string): string {
  const text = html
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<iframe\b[\s\S]*?<\/iframe>/gi, ' ')
    .replace(/<form\b[\s\S]*?<\/form>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|section|article|li|tr|h[1-6]|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ');
  return decodeEntities(text)
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

export interface ExtractedPage {
  title: string;
  description: string;
  headings: string[];
  paragraphs: string[];
  links: Array<{ href: string; text: string }>;
  text: string;
}

function tagAttribute(tag: string, name: string): string | undefined {
  const pattern = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i');
  const match = tag.match(pattern);
  return match?.[1] ?? match?.[2] ?? match?.[3];
}

function stripToText(html: string): string {
  return decodeEntities(html.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractHtml(html: string, baseUrl: string): ExtractedPage {
  const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  let title = titleMatch ? stripToText(titleMatch[1]) : '';

  let description = '';
  const metaTags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of metaTags) {
    const name = (tagAttribute(tag, 'name') ?? tagAttribute(tag, 'property') ?? '').toLowerCase();
    const content = tagAttribute(tag, 'content');
    if (!content) continue;
    if (!description && (name === 'description' || name === 'og:description' || name === 'twitter:description')) {
      description = decodeEntities(content).replace(/\s+/g, ' ').trim();
    }
    if (!title && (name === 'og:title' || name === 'twitter:title')) {
      title = decodeEntities(content).replace(/\s+/g, ' ').trim();
    }
  }

  const headings: string[] = [];
  for (const match of html.matchAll(/<h([12])\b[^>]*>([\s\S]*?)<\/h\1>/gi)) {
    const heading = stripToText(match[2]);
    if (heading && heading.length <= 120) headings.push(heading);
  }

  const paragraphs: string[] = [];
  for (const match of html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)) {
    const paragraph = stripToText(match[1]);
    if (paragraph.length >= 40 && paragraph.length <= 600) paragraphs.push(paragraph);
  }

  const links: Array<{ href: string; text: string }> = [];
  for (const match of html.matchAll(
    /<a\b[^>]*href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi,
  )) {
    const rawHref = (match[1] ?? match[2] ?? match[3] ?? '').trim();
    if (!rawHref || rawHref.startsWith('#') || /^(javascript|mailto|tel):/i.test(rawHref)) continue;
    try {
      const resolved = new URL(rawHref, baseUrl).toString();
      links.push({ href: resolved, text: stripToText(match[4]) });
    } catch {
      // Ignore malformed links.
    }
  }

  return {
    title: title.slice(0, 200),
    description: description.slice(0, 600),
    headings: unique(headings).slice(0, 20),
    paragraphs: unique(paragraphs).slice(0, 30),
    links,
    text: htmlToText(html).slice(0, MAX_TEXT_CHARS),
  };
}

function unique(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const key = value.toLowerCase();
    if (!value || seen.has(key)) continue;
    seen.add(key);
    result.push(value);
  }
  return result;
}

function uniqueBy<T>(values: T[], keyOf: (value: T) => string): T[] {
  const seen = new Set<string>();
  return values.filter((value) => {
    const key = keyOf(value);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function firstSentences(text: string, count: number, maxLength: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const sentences = clean.split(/(?<=[.!?])\s+/).slice(0, count).join(' ');
  return (sentences || clean).slice(0, maxLength).trim();
}

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) {
    return error.message.replace(/[.\s]+$/, '').slice(0, 180);
  }
  return fallback;
}

/* -------------------------------------------------------------------------- */
/* Fetching                                                                   */
/* -------------------------------------------------------------------------- */

interface FetchTextOptions {
  timeoutMs: number;
  maxBytes: number;
  requireHtml: boolean;
}

interface FetchTextResult {
  body: string;
  finalUrl: string;
  contentType: string;
  status: number;
}

type PageResponse = Awaited<ReturnType<typeof undiciFetch>>;

async function readLimited(response: PageResponse, maxBytes: number): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    received += value.byteLength;
    if (received > maxBytes) {
      await reader.cancel().catch(() => undefined);
      break;
    }
    chunks.push(value);
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(Buffer.concat(chunks));
}

async function fetchTextWithRedirects(
  rawUrl: string,
  options: FetchTextOptions,
): Promise<FetchTextResult> {
  let current = rawUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const url = await assertPublicHttpUrl(current);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs);

    try {
      const response = await undiciFetch(url, {
        redirect: 'manual',
        signal: controller.signal,
        dispatcher: pageAgent,
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.1',
          'Accept-Language': 'en',
        },
      });

      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get('location');
        if (!location) throw new Error('The website redirected without a destination.');
        current = new URL(location, url).toString();
        continue;
      }

      const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
      if (
        options.requireHtml &&
        !/text\/html|application\/xhtml\+xml|text\/plain/.test(contentType)
      ) {
        throw new Error('That address did not return a readable web page.');
      }

      const body = await readLimited(response, options.maxBytes);
      return { body, finalUrl: url.toString(), contentType, status: response.status };
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error('The website took too long to respond.');
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error('The website redirected too many times.');
}

function parseRobots(text: string): RobotsRules {
  const groups: Array<{ agents: string[]; rules: RobotsRules }> = [];
  let current: { agents: string[]; rules: RobotsRules } | null = null;
  let expectingAgents = false;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*/, '').trim();
    if (!line) continue;
    const separator = line.indexOf(':');
    if (separator < 0) continue;
    const key = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();

    if (key === 'user-agent') {
      if (!current || !expectingAgents) {
        current = { agents: [], rules: { allow: [], disallow: [] } };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      expectingAgents = true;
      continue;
    }

    if (key === 'allow' || key === 'disallow') {
      if (!current) continue;
      expectingAgents = false;
      if (value) current.rules[key].push(value);
    }
  }

  const agent = USER_AGENT.toLowerCase();
  const matching = groups.filter((group) =>
    group.agents.some((candidate) => {
      if (candidate === '*') return true;
      const token = candidate.split('/')[0].trim();
      return token.length > 1 && agent.includes(token);
    }),
  );

  return {
    allow: matching.flatMap((group) => group.rules.allow),
    disallow: matching.flatMap((group) => group.rules.disallow),
  };
}

async function loadRobots(origin: string): Promise<RobotsRules | null> {
  if (!config.research.respectRobots) return null;

  const cached = robotsCache.get(origin);
  if (cached && Date.now() - cached.at < 60 * 60 * 1000) return cached.rules;

  let rules: RobotsRules | null = null;
  try {
    const result = await fetchTextWithRedirects(`${origin}/robots.txt`, {
      timeoutMs: Math.min(4000, config.research.timeoutMs),
      maxBytes: 64_000,
      requireHtml: false,
    });
    if (result.status === 200 && /text\/plain|text\/html/.test(result.contentType)) {
      rules = parseRobots(result.body);
    }
  } catch {
    // A missing or unreachable robots.txt is treated as permission.
    rules = null;
  }

  robotsCache.set(origin, { at: Date.now(), rules });
  return rules;
}

function matchesRobotsPattern(pattern: string, path: string): boolean {
  if (!pattern) return false;
  const anchored = pattern.endsWith('$');
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const escaped = body
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*');
  try {
    return new RegExp(`^${escaped}${anchored ? '$' : ''}`).test(path);
  } catch {
    return false;
  }
}

function robotsAllows(rules: RobotsRules | null, path: string): boolean {
  if (!rules) return true;
  const target = path || '/';
  const longest = (patterns: string[]) =>
    patterns
      .filter((pattern) => matchesRobotsPattern(pattern, target))
      .sort((a, b) => b.length - a.length)[0];
  const disallowed = longest(rules.disallow);
  if (!disallowed) return true;
  const allowed = longest(rules.allow);
  return Boolean(allowed && allowed.length >= disallowed.length);
}

async function fetchPage(rawUrl: string): Promise<{ html: string; finalUrl: string }> {
  const url = await assertPublicHttpUrl(rawUrl);
  const rules = await loadRobots(url.origin);
  if (!robotsAllows(rules, `${url.pathname}${url.search}`)) {
    throw new Error('The site’s robots.txt asks automated readers to skip this page.');
  }

  const result = await fetchTextWithRedirects(url.toString(), {
    timeoutMs: config.research.timeoutMs,
    maxBytes: MAX_HTML_BYTES,
    requireHtml: true,
  });
  if (result.status >= 400) {
    throw new Error(`The website responded ${result.status}.`);
  }
  return { html: result.body, finalUrl: result.finalUrl };
}

/* -------------------------------------------------------------------------- */
/* Google Places                                                              */
/* -------------------------------------------------------------------------- */

interface GooglePlaceSummary {
  id: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  websiteUri?: string;
  rating?: number;
  userRatingCount?: number;
}

interface GooglePlaceDetails extends GooglePlaceSummary {
  nationalPhoneNumber?: string;
  internationalPhoneNumber?: string;
  regularOpeningHours?: { weekdayDescriptions?: string[] };
  priceLevel?: string;
  editorialSummary?: { text?: string };
  googleMapsUri?: string;
  reviews?: Array<{
    rating?: number;
    text?: { text?: string };
    authorAttribution?: { displayName?: string };
  }>;
}

function nameSimilarity(query: string, candidate: string): number {
  const tokenize = (value: string) =>
    new Set(
      value
        .toLowerCase()
        .replace(/&/g, ' and ')
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((token) => token.length > 1 && !['the', 'and', 'restaurant', 'cafe'].includes(token)),
    );
  const left = tokenize(query);
  const right = tokenize(candidate);
  if (left.size === 0 || right.size === 0) return 0;
  let shared = 0;
  for (const token of left) if (right.has(token)) shared += 1;
  return shared / Math.max(left.size, right.size);
}

async function searchGooglePlace(input: {
  name: string;
  city?: string;
  area?: string;
}): Promise<GooglePlaceSummary | null> {
  if (!config.googlePlacesApiKey) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.research.timeoutMs);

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
          'places.websiteUri',
          'places.rating',
          'places.userRatingCount',
        ].join(','),
      },
      body: JSON.stringify({
        textQuery: [input.name, input.area, input.city, 'Kenya'].filter(Boolean).join(', '),
        maxResultCount: 5,
        languageCode: 'en',
      }),
    });

    if (!response.ok) return null;
    const payload = (await response.json()) as { places?: GooglePlaceSummary[] };
    const candidates = payload.places ?? [];
    return (
      candidates.find(
        (place) => nameSimilarity(input.name, place.displayName?.text ?? '') >= 0.6,
      ) ?? null
    );
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchGooglePlaceDetails(placeId: string): Promise<GooglePlaceDetails> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.research.timeoutMs);

  try {
    const response = await fetch(
      `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?languageCode=en`,
      {
        signal: controller.signal,
        headers: {
          'X-Goog-Api-Key': config.googlePlacesApiKey,
          'X-Goog-FieldMask': [
            'id',
            'displayName',
            'formattedAddress',
            'nationalPhoneNumber',
            'internationalPhoneNumber',
            'websiteUri',
            'regularOpeningHours',
            'priceLevel',
            'editorialSummary',
            'rating',
            'userRatingCount',
            'googleMapsUri',
            'reviews',
          ].join(','),
        },
      },
    );

    if (!response.ok) {
      throw new Error(`Google Places responded ${response.status}.`);
    }
    return (await response.json()) as GooglePlaceDetails;
  } finally {
    clearTimeout(timer);
  }
}

function priceRangeLabel(level: string | undefined): string | undefined {
  switch (level) {
    case 'PRICE_LEVEL_FREE':
      return 'Free';
    case 'PRICE_LEVEL_INEXPENSIVE':
      return 'Budget';
    case 'PRICE_LEVEL_MODERATE':
      return 'Mid-range';
    case 'PRICE_LEVEL_EXPENSIVE':
      return 'Premium';
    case 'PRICE_LEVEL_VERY_EXPENSIVE':
      return 'Fine dining';
    default:
      return undefined;
  }
}

/* -------------------------------------------------------------------------- */
/* Website crawl                                                              */
/* -------------------------------------------------------------------------- */

interface CrawledSite {
  finalUrl: string;
  description: string;
  summary: string;
  highlights: string[];
  menuHighlights: string[];
  socialLinks: string[];
  bookingUrl?: string;
  pages: Array<{ url: string; title: string }>;
}

const SOCIAL_HOSTS = [
  'instagram.com',
  'facebook.com',
  'twitter.com',
  'x.com',
  'tiktok.com',
  'linkedin.com',
  'youtube.com',
  'wa.me',
];

function isSocialLink(url: string): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    const path = parsed.pathname.toLowerCase();
    if (/\/(sharer|share|intent|plugins)\b/.test(path)) return false;
    return SOCIAL_HOSTS.some((candidate) => host === candidate || host.endsWith(`.${candidate}`));
  } catch {
    return false;
  }
}

function isBookingLink(url: string, text: string): boolean {
  const haystack = `${url} ${text}`.toLowerCase();
  return /(book|booking|reserve|reservation|opentable|sevenrooms|resy|quandoo)/.test(haystack);
}

const GENERIC_HEADINGS = new Set([
  'home',
  'menu',
  'about',
  'about us',
  'contact',
  'contact us',
  'welcome',
  'gallery',
  'blog',
  'news',
  'order online',
  'book now',
  'reservations',
  'reserve',
  'login',
  'sign in',
  'cart',
  'checkout',
  'location',
  'hours',
  'follow us',
  'quick links',
  'item added to your cart',
  'your cart',
  'find your nearest',
]);

const BOILERPLATE =
  /(cookie|privacy policy|terms of (use|service)|all rights reserved|sign in|log in|subscribe|newsletter|javascript|enable cookies|accept all|we use cookies)/i;

const MONTHS =
  '(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)';
const DATE_LINE = new RegExp(
  `\\b${MONTHS}\\b.*\\b20\\d{2}\\b|\\b\\d{1,2}[/-]\\d{1,2}[/-]\\d{2,4}\\b|\\b20\\d{2}\\b`,
  'i',
);

function menuHighlightsFrom(text: string): string[] {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(
      (line) =>
        line.length >= 3 &&
        line.length <= 90 &&
        !DATE_LINE.test(line) &&
        !/https?:|www\.|@|\+?\d[\d\s()-]{9,}|copyright|all rights/i.test(line),
    );

  const currency = /(KES|Ksh|USD|EUR|GBP|\$|€|£)\s?\d/i;
  const foodWord =
    /(signature|grilled|roasted|curry|pizza|burger|steak|seafood|chicken|vegetarian|breakfast|lunch|dinner|dessert|cocktail|coffee|juice|platter|samosa|nyama|ugali|chapati|rice|salad|soup|bread|eggs?|bacon|sausage)/i;

  const priced = lines.filter((line) => currency.test(line) || (foodWord.test(line) && /\b\d{2,5}\b/.test(line)));
  const food = lines.filter((line) => foodWord.test(line));

  return unique([...priced, ...food]).slice(0, 8);
}

const EDITORIAL_PAGE = /(blog|news|event|press|stories|article|journal)/i;

export async function crawlWebsite(website: string): Promise<CrawledSite> {
  const home = await fetchPage(website);
  const homeDoc = extractHtml(home.html, home.finalUrl);
  const pages: Array<{
    url: string;
    title: string;
    description: string;
    headings: string[];
    paragraphs: string[];
    text: string;
    links: Array<{ href: string; text: string }>;
  }> = [{ url: home.finalUrl, ...homeDoc }];

  const homeUrl = new URL(home.finalUrl);
  const seenPaths = new Set([homeUrl.pathname]);
  const candidates = homeDoc.links
    .map((link) => {
      try {
        return { ...link, url: new URL(link.href, home.finalUrl) };
      } catch {
        return null;
      }
    })
    .filter((entry): entry is { href: string; text: string; url: URL } => Boolean(entry))
    .filter(
      (entry) =>
        entry.url.origin === homeUrl.origin &&
        !seenPaths.has(entry.url.pathname) &&
        !/\.(pdf|jpe?g|png|webp|gif|svg|zip|mp4|mp3|docx?)$/i.test(entry.url.pathname) &&
        /(about|menu|food|drink|contact|reserve|book|visit|story|experience)/i.test(
          `${entry.url.pathname} ${entry.text}`,
        ),
    )
    .sort((a, b) => {
      const score = (url: URL, text: string) => {
        const haystack = `${url.pathname} ${text}`.toLowerCase();
        if (EDITORIAL_PAGE.test(haystack)) return 0;
        if (/menu|food|drinks|collections/.test(haystack)) return 5;
        if (/reserve|book/.test(haystack)) return 4;
        if (/about|story|experience|our-story/.test(haystack)) return 3;
        if (/contact|visit|location/.test(haystack)) return 2;
        return 1;
      };
      return score(b.url, b.text) - score(a.url, a.text);
    });

  for (const candidate of candidates) {
    if (pages.length >= MAX_PAGES) break;
    if (seenPaths.has(candidate.url.pathname)) continue;
    seenPaths.add(candidate.url.pathname);
    try {
      const page = await fetchPage(candidate.url.toString());
      const doc = extractHtml(page.html, page.finalUrl);
      pages.push({ url: page.finalUrl, ...doc });
    } catch {
      // A single unavailable subpage should not fail the whole research.
    }
  }

  const allLinks = pages.flatMap((page) => page.links);
  const socialLinks = unique(
    allLinks
      .filter((link) => isSocialLink(link.href))
      .map((link) => link.href.replace(/[?#].*$/, '')),
  ).slice(0, 6);

  const booking = allLinks.find((link) => isBookingLink(link.href, link.text));
  const bookingUrl = booking && /^https?:/i.test(booking.href) ? booking.href : undefined;

  const menuPage = pages.find(
    (page) =>
      /menu|food|drink|eat/i.test(`${page.url} ${page.title}`) &&
      !EDITORIAL_PAGE.test(`${page.url} ${page.title}`),
  );
  const menuHighlights = menuPage ? menuHighlightsFrom(menuPage.text) : [];

  const headings = unique(
    pages
      .flatMap((page) => page.headings)
      .filter(
        (heading) =>
          heading.length >= 3 &&
          heading.length <= 90 &&
          !GENERIC_HEADINGS.has(heading.toLowerCase()),
      ),
  ).slice(0, 8);

  const paragraphs = unique(
    pages.flatMap((page) => page.paragraphs).filter((paragraph) => !BOILERPLATE.test(paragraph)),
  ).slice(0, 4);

  const summary =
    firstSentences(pages[0]?.description ?? '', 2, 600) ||
    firstSentences(paragraphs.join(' '), 3, 700) ||
    '';

  return {
    finalUrl: pages[0]?.url ?? home.finalUrl,
    description: pages[0]?.description ?? '',
    summary,
    highlights: headings,
    menuHighlights,
    socialLinks,
    bookingUrl,
    pages: pages.map((page) => ({ url: page.url, title: page.title })),
  };
}

/* -------------------------------------------------------------------------- */
/* Public research API                                                        */
/* -------------------------------------------------------------------------- */

export interface ResearchInput {
  name: string;
  city?: string;
  area?: string;
  address?: string;
  phone?: string;
  website?: string;
  placeId?: string;
  force?: boolean;
}

export function normalizeWebsite(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    return undefined;
  }
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withProtocol);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

function cacheKeyFor(input: ResearchInput, website?: string, placeId?: string): string {
  if (placeId) return `place:${placeId}`;
  if (website) return `site:${website}`;
  return `venue:${input.name.trim().toLowerCase()}|${input.city ?? ''}`;
}

function readCache(key: string, force: boolean | undefined): VenueResearch | null {
  if (force) return null;
  const entry = cache.get(key);
  if (!entry) return null;
  const ttl = entry.research.warnings.length > 0 && !entry.research.summary
    ? 5 * 60 * 1000
    : config.research.cacheTtlMs;
  if (Date.now() - entry.at > ttl) {
    cache.delete(key);
    return null;
  }
  return entry.research;
}

function writeCache(key: string, research: VenueResearch): void {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = [...cache.entries()].sort((a, b) => a[1].at - b[1].at)[0];
    if (oldest) cache.delete(oldest[0]);
  }
  cache.set(key, { at: Date.now(), research });
}

export async function researchVenue(input: ResearchInput): Promise<VenueResearch> {
  const name = input.name.trim();
  if (!name) throw new Error('A restaurant name is required for research.');

  let website = normalizeWebsite(input.website);
  let placeId = input.placeId?.trim() || undefined;
  const initialKey = cacheKeyFor(input, website, placeId);
  const cached = readCache(initialKey, input.force);
  if (cached) return cached;

  const warnings: string[] = [];
  const sources: ResearchSource[] = [];
  const now = new Date().toISOString();
  let details: GooglePlaceDetails | null = null;
  let webResults: SerpApiWebResult[] = [];

  if (config.googlePlacesApiKey) {
    if (!placeId) {
      const found = await searchGooglePlace({ name, city: input.city, area: input.area });
      if (found) {
        placeId = found.id;
        if (!website) website = normalizeWebsite(found.websiteUri);
      }
    }

    if (placeId) {
      try {
        details = await fetchGooglePlaceDetails(placeId);
        if (!website) website = normalizeWebsite(details.websiteUri);
        sources.push({
          title: 'Google Places',
          url:
            details.googleMapsUri ??
            `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(placeId)}`,
          kind: 'google-places',
          fetchedAt: now,
        });
      } catch (error) {
        warnings.push(`Google Places details could not be loaded: ${errorMessage(error, 'unknown error')}.`);
      }
    }
  } else {
    warnings.push(
      'Live Google Places is not configured; venue details come from its website and public web search.',
    );
  }

  if (config.serpApiKey) {
    try {
      const query = [name, input.area, input.city, 'Kenya restaurant official website']
        .filter(Boolean)
        .join(' ');
      webResults = await searchSerpApiWeb(query, 8);
      if (!website) website = pickOfficialWebsite(webResults, name);

      for (const result of webResults.slice(0, 3)) {
        sources.push({
          title: result.title,
          url: result.url,
          kind: 'web-search',
          fetchedAt: now,
        });
      }
    } catch (error) {
      warnings.push(`Web search could not be completed: ${errorMessage(error, 'unknown error')}.`);
    }
  }

  let site: CrawledSite | null = null;
  if (website) {
    try {
      site = await crawlWebsite(website);
      for (const page of site.pages.slice(0, MAX_PAGES)) {
        sources.push({
          title: page.title || new URL(page.url).hostname,
          url: page.url,
          kind: 'website',
          fetchedAt: now,
        });
      }
    } catch (error) {
      warnings.push(`The website could not be read: ${errorMessage(error, 'unknown error')}.`);
    }
  }

  if (!website && !details && webResults.length === 0) {
    warnings.push('No public website, Google place or web result was found for this venue.');
  }

  const webSummary = firstSentences(webResults[0]?.snippet ?? '', 2, 600);
  const summary =
    details?.editorialSummary?.text?.trim() ||
    site?.summary ||
    webSummary ||
    (details
      ? `${details.displayName?.text ?? name} is listed on Google Places${
          details.formattedAddress ? ` at ${details.formattedAddress}` : ''
        }.`
      : 'No public summary was found for this venue.');

  const webHighlights: ResearchWebHighlight[] = uniqueBy(
    webResults
      .filter((result) => result.snippet.length >= 40)
      .map((result) => ({
        title: result.title,
        url: result.url,
        text: result.snippet,
      })),
    (item) => item.url,
  ).slice(0, 3);

  const dedupedSources = uniqueBy(sources, (source) => source.url).slice(0, 10);

  const reviewHighlights =
    details?.reviews
      ?.map((review) => review.text?.text?.trim() ?? '')
      .filter((text) => text.length >= 30)
      .map((text) => text.slice(0, 240))
      .slice(0, 3) ?? [];

  const research: VenueResearch = {
    summary: summary.slice(0, 900),
    highlights: site?.highlights ?? [],
    menuHighlights: site?.menuHighlights ?? [],
    reviewHighlights,
    hours: details?.regularOpeningHours?.weekdayDescriptions?.slice(0, 7) ?? [],
    priceRange: priceRangeLabel(details?.priceLevel),
    phone:
      details?.internationalPhoneNumber ??
      details?.nationalPhoneNumber ??
      input.phone ??
      undefined,
    website: site?.finalUrl ?? website ?? details?.websiteUri,
    bookingUrl: site?.bookingUrl,
    socialLinks: site?.socialLinks ?? [],
    sources: dedupedSources,
    webHighlights,
    fetchedAt: now,
    placeId,
    warnings,
  };

  const finalKey = cacheKeyFor(input, research.website, placeId);
  writeCache(finalKey, research);
  if (finalKey !== initialKey) writeCache(initialKey, research);
  return research;
}

export interface WebsitePreview {
  title: string;
  url: string;
  description: string;
  headings: string[];
  text: string;
  links: Array<{ title: string; url: string }>;
}

/** Reads a single public page for the copilot's fetch_website tool. */
/* -------------------------------------------------------------------------- */
/* Contact email discovery                                                    */
/* -------------------------------------------------------------------------- */

export interface FoundEmail {
  email: string;
  sourceUrl: string;
  sourceTitle?: string;
  /** High when the email domain matches the page that published it. */
  confidence: 'high' | 'medium';
}

const EMAIL_PATTERN = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
const ROLE_PREFIX = /^(info|hello|contact|reservations?|booking|orders?|sales|admin|manager|events?|enquiries|inquiries|customer)@/i;
const NOISY_EMAIL = /(example\.(com|org|net)|sentry|wixpress|domain\.com|email\.com|yourdomain|@2x|\.(png|jpe?g|gif|webp|svg|css|js)$)/i;
const SOCIAL_OR_AGGREGATOR =
  /(facebook\.com|instagram\.com|twitter\.com|x\.com|tiktok\.com|linkedin\.com|youtube\.com|tripadvisor\.|yelp\.|wikipedia\.org)/i;

function normalizeEmail(value: string): string | undefined {
  const email = value.trim().replace(/^mailto:/i, '').split(/[?#]/)[0]?.toLowerCase();
  if (!email || email.length > 160) return undefined;
  if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)) return undefined;
  if (NOISY_EMAIL.test(email)) return undefined;
  if (email.includes('..') || email.startsWith('.') || email.includes('.@')) return undefined;
  return email;
}

function emailDomain(email: string): string {
  return email.split('@')[1]?.replace(/^www\./, '') ?? '';
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
}

/** Pure helper used by tests and the website crawler. */
export function extractEmailsFromHtml(html: string, sourceUrl: string, title?: string): FoundEmail[] {
  const sourceHost = hostOf(sourceUrl);
  const matches = new Set<string>();

  for (const match of html.matchAll(/mailto:([^"'?<>\s]+)/gi)) {
    try {
      matches.add(decodeURIComponent(match[1]));
    } catch {
      matches.add(match[1]);
    }
  }
  for (const match of html.matchAll(EMAIL_PATTERN)) matches.add(match[0]);

  const seen = new Set<string>();
  const found: FoundEmail[] = [];
  for (const raw of matches) {
    const email = normalizeEmail(raw);
    if (!email || seen.has(email)) continue;
    seen.add(email);
    found.push({
      email,
      sourceUrl,
      sourceTitle: title,
      confidence: emailDomain(email) === sourceHost ? 'high' : 'medium',
    });
  }
  return found;
}

function rankEmails(emails: FoundEmail[]): FoundEmail[] {
  return [...emails].sort((a, b) => {
    if (a.confidence !== b.confidence) return a.confidence === 'high' ? -1 : 1;
    const aRole = ROLE_PREFIX.test(a.email) ? 0 : 1;
    const bRole = ROLE_PREFIX.test(b.email) ? 0 : 1;
    return aRole - bRole || a.email.localeCompare(b.email);
  });
}

function contactPageLinks(html: string, baseUrl: string): string[] {
  const doc = extractHtml(html, baseUrl);
  const links: string[] = [];
  for (const link of doc.links) {
    if (!/(contact|about|reach|connect|reservation|booking|info)/i.test(`${link.href} ${link.text}`)) {
      continue;
    }
    try {
      const url = new URL(link.href, baseUrl);
      if (url.origin === new URL(baseUrl).origin && !links.includes(url.toString())) {
        links.push(url.toString());
      }
    } catch {
      // Ignore malformed links.
    }
  }
  return links.slice(0, 2);
}

/**
 * Finds public email addresses for a venue. Tries the official website first,
 * including contact/about pages, then falls back to a web search when needed.
 * Every candidate keeps the URL where it was published.
 */
export async function findVenueEmails(input: {
  name: string;
  city?: string;
  website?: string;
}): Promise<FoundEmail[]> {
  const website = normalizeWebsite(input.website);
  const results: FoundEmail[] = [];
  const fetched = new Set<string>();

  const readPage = async (url: string): Promise<FoundEmail[]> => {
    if (fetched.has(url) || fetched.size >= 5) return [];
    fetched.add(url);
    try {
      const page = await fetchPage(url);
      return extractEmailsFromHtml(page.html, page.finalUrl);
    } catch {
      return [];
    }
  };

  if (website) {
    try {
      const home = await fetchPage(website);
      fetched.add(website);
      results.push(...extractEmailsFromHtml(home.html, home.finalUrl, 'Venue website'));
      for (const link of contactPageLinks(home.html, home.finalUrl)) {
        results.push(...(await readPage(link)));
      }
    } catch {
      // Fall through to web search.
    }
  }

  if (results.length === 0 && config.serpApiKey) {
    const query = [input.name, input.city, 'email contact'].filter(Boolean).join(' ');
    try {
      const webResults = await searchSerpApiWeb(query, 6);
      for (const result of webResults) {
        if (SOCIAL_OR_AGGREGATOR.test(result.url)) continue;
        results.push(
          ...extractEmailsFromHtml(result.snippet, result.url, result.title),
        );
      }
      for (const result of webResults
        .filter((item) => !SOCIAL_OR_AGGREGATOR.test(item.url))
        .slice(0, 3)) {
        results.push(...(await readPage(result.url)));
      }
    } catch {
      // A failed web search should not break the tool call.
    }
  }

  const deduped = new Map<string, FoundEmail>();
  for (const candidate of rankEmails(results)) {
    if (!deduped.has(candidate.email)) deduped.set(candidate.email, candidate);
  }
  return [...deduped.values()].slice(0, 6);
}

export async function fetchWebsitePreview(rawUrl: string): Promise<WebsitePreview> {
  const target = normalizeWebsite(rawUrl);
  if (!target) throw new Error('That is not a valid web address.');
  const page = await fetchPage(target);
  const doc = extractHtml(page.html, page.finalUrl);
  return {
    title: doc.title || new URL(page.finalUrl).hostname,
    url: page.finalUrl,
    description: doc.description,
    headings: doc.headings.slice(0, 10),
    text: doc.text.slice(0, 8000),
    links: doc.links.slice(0, 20).map((link) => ({ title: link.text, url: link.href })),
  };
}
