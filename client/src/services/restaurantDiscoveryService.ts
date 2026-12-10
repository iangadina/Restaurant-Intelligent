import { googlePlacesService, fetchDiscoveryStatus } from '@/services/googlePlacesService';
import { mockRestaurantDiscoveryService } from '@/services/mockRestaurantDiscoveryService';
import type { RestaurantDiscoveryService } from '@/services/discoveryContracts';

/**
 * Discovery always goes through the API server so live Google Places results can
 * be proxied without exposing the key. The local mock provider remains available
 * as an offline fallback inside the server-backed service.
 */
export const restaurantDiscoveryService: RestaurantDiscoveryService = googlePlacesService;

export const discoveryProviderLabel = googlePlacesService.label;
export const isLiveDiscoveryEnabled = false;
export { googlePlacesService, mockRestaurantDiscoveryService, fetchDiscoveryStatus };
export type { RestaurantDiscoveryService };
