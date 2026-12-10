import { Router } from 'express';
import type { AppData } from '../types';
import { RestaurantModel } from '../models/Restaurant';
import { LeadModel } from '../models/Lead';
import { SettingsModel } from '../models/Settings';
import { asyncHandler } from '../lib/validate';
import { toWorkspace } from '../lib/serialize';
import { getSettingsDoc } from '../services/settingsService';
import { seedDatabase } from '../data/seed';
import { badRequest } from '../lib/errors';

export const workspaceRouter = Router();

async function loadWorkspace(): Promise<AppData> {
  const [restaurants, leads, settings] = await Promise.all([
    RestaurantModel.find({}).sort({ rating: -1 }).lean(),
    LeadModel.find({}).sort({ discoveredAt: -1 }).lean(),
    getSettingsDoc(),
  ]);

  return toWorkspace(restaurants, leads, settings.toObject());
}

workspaceRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const data = await loadWorkspace();
    res.json(data);
  }),
);

workspaceRouter.get(
  '/bootstrap',
  asyncHandler(async (_req, res) => {
    const data = await loadWorkspace();
    res.json({ data, meta: { generatedAt: new Date().toISOString() } });
  }),
);

/**
 * Full-workspace sync used by the demo client. Keeps the API and the browser
 * snapshot consistent without requiring a request per field edit.
 */
workspaceRouter.put(
  '/',
  asyncHandler(async (req, res) => {
    const body = req.body as Partial<AppData>;
    if (!Array.isArray(body?.restaurants) || !Array.isArray(body?.leads) || !body?.settings) {
      throw badRequest('Expected a complete workspace with restaurants, leads and settings');
    }
    if (body.restaurants.length > 5000 || body.leads.length > 5000) {
      throw badRequest('Workspace exceeds the supported demo size');
    }

    await Promise.all([RestaurantModel.deleteMany({}), LeadModel.deleteMany({})]);

    const writes: Promise<unknown>[] = [];
    if (body.restaurants.length > 0) writes.push(RestaurantModel.insertMany(body.restaurants));
    if (body.leads.length > 0) writes.push(LeadModel.insertMany(body.leads));
    await Promise.all(writes);

    await SettingsModel.findOneAndUpdate(
      { key: 'workspace' },
      { $set: { key: 'workspace', ...body.settings } },
      { upsert: true, returnDocument: 'after', runValidators: true },
    );

    const data = await loadWorkspace();
    res.json({ data, syncedAt: new Date().toISOString() });
  }),
);

workspaceRouter.post(
  '/reset',
  asyncHandler(async (_req, res) => {
    await seedDatabase(true);
    const data = await loadWorkspace();
    res.json({ data, message: 'Demo workspace restored' });
  }),
);
