import { googlePlacesService } from '@/services/googlePlacesService';
import { mockRestaurantDiscoveryService } from '@/services/mockRestaurantDiscoveryService';
import type { RestaurantDiscoveryService } from '@/services/discoveryContracts';

const useGoogle = import.meta.env.VITE_DISCOVERY_PROVIDER === 'google';

export const restaurantDiscoveryService: RestaurantDiscoveryService = useGoogle
  ? googlePlacesService
  : mockRestaurantDiscoveryService;

export const discoveryProviderLabel = restaurantDiscoveryService.label;
export const isLiveDiscoveryEnabled = restaurantDiscoveryService.id === 'google';
export { googlePlacesService, mockRestaurantDiscoveryService };
export type { RestaurantDiscoveryService };
