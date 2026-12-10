import type { DiscoveryFilters, DiscoveryResult, Restaurant } from '@/types';
import type { RestaurantDiscoveryService } from '@/services/discoveryContracts';

interface GooglePlaceResult {
  id: string;
  name: string;
  category?: string;
  city?: string;
  area?: string;
  address?: string;
  lat: number;
  lng: number;
  rating?: number;
  reviewCount?: number;
  phone?: string;
  email?: string;
  website?: string;
  priceLevel?: number;
  description?: string;
}

const API_BASE = import.meta.env.VITE_API_URL ?? '';

/**
 * Server-side proxy client. The Google Places API key must live on the API
 * server (GOOGLE_PLACES_API_KEY), never in VITE_* variables. This service is
 * disabled unless VITE_DISCOVERY_PROVIDER=google.
 */
export class GooglePlacesService implements RestaurantDiscoveryService {
  readonly id = 'google' as const;
  readonly label = 'Google Places (via server proxy)';

  async search(filters: DiscoveryFilters): Promise<DiscoveryResult> {
    const started = performance.now();
    const response = await fetch(`${API_BASE}/api/places/search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: filters.query ?? '',
        city: filters.city === 'All' ? undefined : filters.city,
        category: filters.category === 'All' ? undefined : filters.category,
        minRating: filters.minRating,
      }),
    });

    if (!response.ok) {
      let message = 'Live discovery is unavailable. Check the API server configuration.';
      try {
        const payload = (await response.json()) as { message?: string };
        if (payload.message) message = payload.message;
      } catch {
        // Keep the generic message.
      }
      throw new Error(message);
    }

    const payload = (await response.json()) as { results?: GooglePlaceResult[] };
    const restaurants: Restaurant[] = (payload.results ?? []).map((place) => ({
      id: place.id,
      name: place.name,
      category: (place.category as Restaurant['category']) ?? 'Kenyan',
      city: (place.city as Restaurant['city']) ?? 'Nairobi',
      area: place.area ?? '',
      address: place.address ?? '',
      lat: place.lat,
      lng: place.lng,
      rating: place.rating ?? 0,
      reviewCount: place.reviewCount ?? 0,
      phone: place.phone,
      email: place.email,
      website: place.website,
      priceLevel: Math.min(4, Math.max(1, place.priceLevel ?? 2)) as Restaurant['priceLevel'],
      discoveredAt: new Date().toISOString(),
      source: 'google',
      isDemo: false,
      description: place.description,
    }));

    return {
      restaurants,
      meta: {
        provider: 'google',
        query: filters.query ?? '',
        city: filters.city ?? 'All',
        durationMs: Math.round(performance.now() - started),
        isDemo: false,
        note: 'Live Google Places results proxied through the API server.',
      },
    };
  }
}

export const googlePlacesService = new GooglePlacesService();
