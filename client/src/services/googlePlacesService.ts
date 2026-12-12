import type { DiscoveryFilters, DiscoveryResult } from '@/types';
import type { RestaurantDiscoveryService } from '@/services/discoveryContracts';
import { apiRequest } from '@/services/api';

export interface DiscoveryStatus {
  live: boolean;
  provider: 'google' | 'serpapi' | 'mock';
  googlePlaces?: boolean;
  serpApi?: boolean;
}

/**
 * Server-side discovery proxy. API keys live on the API server
 * (GOOGLE_PLACES_API_KEY and/or SERPAPI_API_KEY), never in VITE_* variables.
 * The server serves demo venues only when no live key is configured. Errors are
 * surfaced instead of silently replacing live results with demo data.
 */
export class GooglePlacesService implements RestaurantDiscoveryService {
  readonly id = 'google' as const;
  readonly label = 'Server discovery proxy';

  async search(filters: DiscoveryFilters): Promise<DiscoveryResult> {
    const result = await apiRequest<DiscoveryResult>('/api/places/search', {
      method: 'POST',
      body: JSON.stringify({
        query: filters.query ?? '',
        city: filters.city ?? 'All',
        category: filters.category ?? 'All',
        minRating: filters.minRating,
        hasPhone: filters.hasPhone,
        hasWebsite: filters.hasWebsite,
        missingWebsite: filters.missingWebsite,
        refresh: filters.refresh === true,
      }),
    });

    if (!result || !Array.isArray(result.restaurants)) {
      throw new Error('Discovery returned an unexpected payload.');
    }

    return result;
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
