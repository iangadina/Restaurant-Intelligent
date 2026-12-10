import type { AppData, AppSettings, Lead, Restaurant } from '../types';

type Plain<T> = T & { _id?: unknown; __v?: number; createdAt?: string; updatedAt?: string };

/** Removes Mongo bookkeeping fields so responses match the client contract. */
export function clean<T extends Record<string, unknown>>(
  doc: unknown,
  { keepUpdatedAt = false }: { keepUpdatedAt?: boolean } = {},
): T {
  const plain = JSON.parse(JSON.stringify(doc)) as Plain<Record<string, unknown>>;
  delete plain._id;
  delete plain.__v;
  delete plain.createdAt;
  if (!keepUpdatedAt) delete plain.updatedAt;
  delete plain.key;
  return plain as T;
}

export function toRestaurant(doc: unknown): Restaurant {
  return clean<Restaurant & Record<string, unknown>>(doc);
}

export function toLead(doc: unknown): Lead {
  return clean<Lead & Record<string, unknown>>(doc, { keepUpdatedAt: true });
}

export function toSettings(doc: unknown): AppSettings {
  return clean<AppSettings & Record<string, unknown>>(doc);
}

export function toWorkspace(
  restaurants: unknown[],
  leads: unknown[],
  settings: unknown,
): AppData {
  return {
    restaurants: restaurants.map(toRestaurant),
    leads: leads.map(toLead),
    settings: toSettings(settings),
  };
}
