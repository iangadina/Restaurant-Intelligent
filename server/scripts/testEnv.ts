/**
 * Shared test environment: keeps smoke tests offline and deterministic even
 * when the developer's .env contains live provider keys.
 */
process.env.GOOGLE_PLACES_API_KEY = '';
process.env.SERPAPI_API_KEY = '';
