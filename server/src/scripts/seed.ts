import { connectDatabase, disconnectDatabase } from '../lib/db';
import { seedDatabase } from '../data/seed';

/**
 * Restores the demo workspace:
 *   npm run seed -w server -- --force
 */
async function main(): Promise<void> {
  const force = process.argv.includes('--force');
  await connectDatabase();
  const written = await seedDatabase(force);
  console.log(written ? 'Demo workspace restored.' : 'Workspace already has data; pass --force to overwrite.');
  await disconnectDatabase();
}

main().catch((error) => {
  console.error('Seed failed', error);
  process.exit(1);
});
