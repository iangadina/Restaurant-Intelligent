import type { AppData } from '../types';
import { sampleRestaurants } from './restaurants';
import { sampleLeads } from './leads';
import { defaultSettings } from './settings';
import { RestaurantModel } from '../models/Restaurant';
import { LeadModel } from '../models/Lead';
import { SettingsModel } from '../models/Settings';

/** Demo fixtures, used only by tests and when SEED_DEMO_DATA is explicitly on. */
export function createSeedData(): AppData {
  return {
    restaurants: sampleRestaurants,
    leads: sampleLeads,
    settings: defaultSettings,
  };
}

/**
 * Ensures the workspace settings document exists without inserting any demo
 * venues or leads. Fresh installs start with an empty pipeline.
 */
export async function ensureWorkspace(): Promise<boolean> {
  const result = await SettingsModel.updateOne(
    { key: 'workspace' },
    { $setOnInsert: { key: 'workspace', ...defaultSettings } },
    { upsert: true },
  );
  return result.upsertedCount > 0;
}

/**
 * Restores the complete demo workspace. The flag is `true` when data was
 * actually written, and `false` when an existing workspace was left untouched.
 */
export async function seedDatabase(force = false): Promise<boolean> {
  const existing = await SettingsModel.countDocuments();
  if (!force && existing > 0) return false;

  const data = createSeedData();

  await Promise.all([
    RestaurantModel.deleteMany({}),
    LeadModel.deleteMany({}),
    SettingsModel.deleteMany({}),
  ]);

  await Promise.all([
    RestaurantModel.insertMany(data.restaurants),
    LeadModel.insertMany(data.leads),
  ]);
  await SettingsModel.create({ key: 'workspace', ...data.settings });

  return true;
}

/**
 * Clears every lead and discovered venue while keeping the owner's settings
 * (profile, scoring and AI configuration). Never seeds demo data.
 */
export async function resetDatabase(): Promise<void> {
  await Promise.all([RestaurantModel.deleteMany({}), LeadModel.deleteMany({})]);
  await ensureWorkspace();
}
