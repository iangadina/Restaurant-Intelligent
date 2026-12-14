import { connectDatabase, disconnectDatabase } from '../lib/db';
import { RestaurantModel } from '../models/Restaurant';
import { LeadModel } from '../models/Lead';
import { areaFromAddress, plusCodeFromAddress, stripPlusCode } from '../data/discoveryAreas';
import { categoryFromText, detectBrand } from '../lib/restaurantMapping';

/**
 * Recomputes stored venue metadata without spending a single SerpAPI credit:
 *
 *  - category from name + description + provider type
 *  - canonical chain/brand marker
 *  - readable address (Plus code split into its own field)
 *  - neighbourhood from the cleaned address ("City-wide" is no longer used)
 *
 * It also removes exact duplicates (same normalised name and street address)
 * and re-points any lead that referenced the duplicate at the surviving row.
 *
 *   npm run backfill:venues -w server
 */

function normalize(value: string | undefined): string {
  return (value ?? '')
    .toLowerCase()
    .replace(/['\u2018\u2019\u02bc`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function completeness(doc: {
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  address?: string | null;
  area?: string | null;
  rating?: number | null;
  reviewCount?: number | null;
}): number {
  let score = 0;
  if (doc.phone) score += 3;
  if (doc.email) score += 3;
  if (doc.website) score += 3;
  if (doc.address) score += 1;
  if (doc.area) score += 1;
  score += Math.min(3, Math.floor((doc.reviewCount ?? 0) / 25));
  if ((doc.rating ?? 0) > 0) score += 1;
  return score;
}

async function main(): Promise<void> {
  await connectDatabase();

  const docs = await RestaurantModel.find({}).lean();
  console.log(`Loaded ${docs.length} stored venues.`);

  // Group exact duplicates only when the street address matches. Branches of
  // a chain keep different addresses and stay as separate venues.
  const groups = new Map<string, typeof docs>();
  for (const doc of docs) {
    const street = normalize(stripPlusCode(doc.address));
    if (!street) continue;
    const key = `${normalize(doc.name)}|${street}`;
    const list = groups.get(key) ?? [];
    list.push(doc);
    groups.set(key, list);
  }

  const duplicateIds = new Set<string>();
  let duplicatesRemoved = 0;

  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const ranked = [...list].sort((a, b) => completeness(b) - completeness(a));
    const keeper = ranked[0];
    for (const duplicate of ranked.slice(1)) {
      if (duplicate.id === keeper.id) continue;
      duplicateIds.add(duplicate.id);
      duplicatesRemoved += 1;
      await LeadModel.updateMany(
        { restaurantId: duplicate.id },
        { $set: { restaurantId: keeper.id } },
      );
      await RestaurantModel.deleteOne({ id: duplicate.id });
    }
  }

  const operations = docs
    .filter((doc) => !duplicateIds.has(doc.id))
    .map((doc) => {
      const cleanedAddress = stripPlusCode(doc.address) || doc.address;
      const brand = detectBrand(doc.name);
      const computedArea = areaFromAddress(cleanedAddress);
      const area =
        computedArea ||
        (doc.area && doc.area !== 'City-wide' ? doc.area : '');

      return {
        updateOne: {
          filter: { id: doc.id },
          update: {
            $set: {
              category: categoryFromText(
                [doc.description, doc.name].filter(Boolean).join(' '),
              ),
              address: cleanedAddress,
              plusCode: doc.plusCode ?? plusCodeFromAddress(doc.address),
              brand,
              chain: Boolean(brand),
              area,
            },
          },
        },
      };
    });

  if (operations.length > 0) {
    await RestaurantModel.bulkWrite(operations, { ordered: false });
  }

  console.log(
    `Reclassified ${operations.length} venues; removed ${duplicatesRemoved} exact duplicate${
      duplicatesRemoved === 1 ? '' : 's'
    }.`,
  );
  await disconnectDatabase();
}

main().catch((error) => {
  console.error('Venue backfill failed', error);
  process.exit(1);
});
