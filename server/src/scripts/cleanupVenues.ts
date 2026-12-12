import { connectDatabase, disconnectDatabase } from '../lib/db';
import { RestaurantModel } from '../models/Restaurant';
import { LeadModel } from '../models/Lead';
import { isFoodVenue } from '../lib/restaurantMapping';

/**
 * Removes stored venues that are clearly not restaurants (schools, shops,
 * hotels). Venues already attached to a lead are always kept so the owner's
 * pipeline is never mutated by maintenance.
 *
 *   npm run cleanup:venues -w server
 */
async function main(): Promise<void> {
  await connectDatabase();

  const docs = await RestaurantModel.find({}).lean();
  const candidates = docs.filter(
    (doc) => !isFoodVenue({ name: doc.name, description: doc.description ?? undefined }),
  );

  const referenced = await LeadModel.find({ restaurantId: { $in: candidates.map((doc) => doc.id) } })
    .select({ restaurantId: 1 })
    .lean();
  const keep = new Set(referenced.map((lead) => String(lead.restaurantId)));
  const remove = candidates.map((doc) => doc.id).filter((id) => !keep.has(id));

  const result =
    remove.length > 0 ? await RestaurantModel.deleteMany({ id: { $in: remove } }) : { deletedCount: 0 };

  console.log(
    `Removed ${result.deletedCount} non-restaurant venue${result.deletedCount === 1 ? '' : 's'}` +
      `${keep.size > 0 ? `; kept ${keep.size} attached to leads` : ''}.`,
  );

  await disconnectDatabase();
}

main().catch((error) => {
  console.error('Venue cleanup failed', error);
  process.exit(1);
});
