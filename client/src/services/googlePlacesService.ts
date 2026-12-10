import type { DiscoveryFilters, DiscoveryResult, Restaurant } from '@/types';
import type { RestaurantDiscoveryService } from '@/services/discoveryContracts';
import { apiRequest, ApiError } from '@/services/api';
import { mockRestaurantDiscoveryService } from '@/services/mockRestaurantDiscoveryService';

export interface DiscoveryStatus {
  live: boolean;
  provider: 'google' | 'mock';
}

/**
 * Server-side discovery proxy. The Google Places API key lives on the API
 * server (GOOGLE_PLACES_API_KEY), never in VITE_* variables. When the server
 * has no key (or is unreachable) this falls back to the bundled demo venues.
 */
export class GooglePlacesService implements RestaurantDiscoveryService {
  readonly id = 'google' as const;
  readonly label = 'Server discovery proxy';

  async search(filters: DiscoveryFilters): Promise<DiscoveryResult> {
    try {
      const result = await apiRequest<DiscoveryResult>('/api/places/search', {
        method: 'POST',
        body: JSON.stringify({
          query: filters.query ?? '',
          city: filters.city ?? 'All',
          category: filters.category ?? 'All',
          minRating: filters.minRating,
          hasPhone: filters.hasPhone,
          hasWebsite: filters.hasWebsite,
        }),
      });

      if (!result || !Array.isArray(result.restaurants)) {
        throw new Error('Discovery returned an unexpected payload.');
      }

      return result;
    } catch (error) {
      // An expired session should surface the login screen, not silently pretend
      // the server answered.
      if (error instanceof ApiError && error.status === 401) throw error;

      const fallback = await mockRestaurantDiscoveryService.search(filters);
      return {
        restaurants: fallback.restaurants as Restaurant[],
        meta: {
          ...fallback.meta,
          note: `${fallback.meta.note} The API server could not be reached, so local demo venues are shown.`,
        },
      };
    }
  }
}

/** Reports whether the API server has live Google Places credentials. */
export async function fetchDiscoveryStatus(): Promise<DiscoveryStatus | null> {
  try {
    return await apiRequest<DiscoveryStatus>('/api/places/status');
  } catch {
    return null;
  }
}

export const googlePlacesService = new GooglePlacesService();
