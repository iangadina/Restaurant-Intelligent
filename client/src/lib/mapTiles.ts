/**
 * Map tiles are configured in one place so the app can honour the
 * OpenStreetMap tile usage policy and switch providers without a code change.
 *
 * Policy: https://operations.osmfoundation.org/policies/tiles/
 * - Use the canonical `tile.openstreetmap.org` host (no legacy a/b/c shards).
 * - Keep visible attribution on every map.
 * - Do not prefetch or bulk-download tiles.
 *
 * For higher traffic, point `VITE_MAP_TILE_URL` at a hosted or self-run
 * OSM-derived provider. Set `VITE_MAP_TILE_ATTRIBUTION` to that provider's
 * required credit line.
 */
const DEFAULT_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const DEFAULT_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors · <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noreferrer">Report a map issue</a>';

export const MAP_TILE_URL = import.meta.env.VITE_MAP_TILE_URL?.trim() || DEFAULT_TILE_URL;
export const MAP_TILE_ATTRIBUTION =
  import.meta.env.VITE_MAP_TILE_ATTRIBUTION?.trim() || DEFAULT_ATTRIBUTION;
export const MAP_TILE_MAX_ZOOM = Number(import.meta.env.VITE_MAP_TILE_MAX_ZOOM) || 19;
