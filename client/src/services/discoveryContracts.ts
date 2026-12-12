import type { DiscoveryFilters, DiscoveryResult, Restaurant } from '@/types';

export interface RestaurantDiscoveryService {
  readonly id: 'mock' | 'google' | 'serpapi';
  readonly label: string;
  search(filters: DiscoveryFilters): Promise<DiscoveryResult>;
}

export function matchesQuery(restaurant: Restaurant, query: string): boolean {
  if (!query.trim()) return true;
  const haystack = [
    restaurant.name,
    restaurant.category,
    restaurant.city,
    restaurant.area,
    restaurant.address,
    restaurant.description ?? '',
  ]
    .join(' ')
    .toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((token) => haystack.includes(token));
}
