import { RestaurantModel } from '../models/Restaurant';
import type { Restaurant } from '../types';

export interface DiscoveryPersistence {
  newCount: number;
  existingCount: number;
  storedCount: number;
  checkedAt: string;
}

/**
 * Persists every venue returned by a live discovery search.
 *
 * `upsertedCount` tells the API whether a repeated search actually surfaced
 * anything new. Existing rows keep their original `discoveredAt`; only their
 * live fields, `lastSeenAt` and `seenCount` move.
 */
export async function storeDiscoveredRestaurants(
  restaurants: Restaurant[],
): Promise<DiscoveryPersistence> {
  const checkedAt = new Date().toISOString();
  const byId = new Map<string, Restaurant>();
  for (const restaurant of restaurants) {
    if (!byId.has(restaurant.id)) byId.set(restaurant.id, restaurant);
  }
  const unique = [...byId.values()];
  if (unique.length === 0) {
    return { newCount: 0, existingCount: 0, storedCount: 0, checkedAt };
  }

  const result = await RestaurantModel.bulkWrite(
    unique.map((restaurant) => ({
      updateOne: {
        filter: { id: restaurant.id },
        update: {
          $set: {
            name: restaurant.name,
            category: restaurant.category,
            city: restaurant.city,
            area: restaurant.area,
            address: restaurant.address,
            lat: restaurant.lat,
            lng: restaurant.lng,
            rating: restaurant.rating,
            reviewCount: restaurant.reviewCount,
            phone: restaurant.phone,
            email: restaurant.email,
            website: restaurant.website,
            priceLevel: restaurant.priceLevel,
            source: restaurant.source,
            isDemo: restaurant.isDemo,
            description: restaurant.description,
            placeId: restaurant.placeId,
            discoveryArea: restaurant.discoveryArea,
            brand: restaurant.brand,
            chain: restaurant.chain,
            plusCode: restaurant.plusCode,
            lastSeenAt: checkedAt,
          },
          $setOnInsert: { discoveredAt: restaurant.discoveredAt },
          $inc: { seenCount: 1 },
        },
        upsert: true,
      },
    })),
    { ordered: false },
  );

  // upsertedCount is race-safe: two overlapping searches cannot both claim the
  // same venue as new.
  const newCount = result.upsertedCount;
  return {
    newCount,
    existingCount: unique.length - newCount,
    storedCount: unique.length,
    checkedAt,
  };
}
