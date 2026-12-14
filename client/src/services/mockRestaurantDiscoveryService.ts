import type { DiscoveryFilters, DiscoveryResult } from '@/types';
import { sampleRestaurants } from '@/data/restaurants';
import { matchesQuery, type RestaurantDiscoveryService } from '@/services/discoveryContracts';

export class MockRestaurantDiscoveryService implements RestaurantDiscoveryService {
  readonly id = 'mock' as const;
  readonly label = 'Simulated discovery (demo data)';

  async search(filters: DiscoveryFilters): Promise<DiscoveryResult> {
    const started = performance.now();
    // Deliberate latency so loading states and the discovery workflow are visible.
    await new Promise((resolve) => setTimeout(resolve, 650 + Math.random() * 550));

    const filtered = sampleRestaurants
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
      restaurants: filtered,
      meta: {
        provider: 'mock',
        query: filters.query ?? '',
        city: filters.city ?? 'All',
        durationMs: Math.round(performance.now() - started),
        isDemo: true,
        note: 'DEMO DATA — fictional Kenyan venues generated for this prototype. No Google Places request was made.',
      },
    };
  }
}

export const mockRestaurantDiscoveryService = new MockRestaurantDiscoveryService();
