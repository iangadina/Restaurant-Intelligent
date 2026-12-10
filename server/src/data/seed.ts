import type { AppData } from '../types';
import { sampleRestaurants } from './restaurants';
import { sampleLeads } from './leads';
import { defaultSettings } from './settings';
import { RestaurantModel } from '../models/Restaurant';
import { LeadModel } from '../models/Lead';
import { SettingsModel } from '../models/Settings';

export function createSeedData(): AppData {
  return {
    restaurants: sampleRestaurants,
    leads: sampleLeads,
    settings: defaultSettings,
  };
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

export async function ensureSeeded(): Promise<boolean> {
  return seedDatabase(false);
}
