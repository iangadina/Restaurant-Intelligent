import { Router } from 'express';
import { asyncHandler } from '../lib/validate';
import { getAnalyticsSummary } from '../services/analyticsService';
import { LeadModel } from '../models/Lead';

export const analyticsRouter = Router();

analyticsRouter.get(
  '/summary',
  asyncHandler(async (_req, res) => {
    res.json(await getAnalyticsSummary());
  }),
);

analyticsRouter.get(
  '/acquisition',
  asyncHandler(async (_req, res) => {
    const rows = await LeadModel.aggregate([
      { $match: { archivedAt: { $exists: false } } },
      {
        $group: {
          _id: { $substr: ['$discoveredAt', 0, 7] },
          leads: { $sum: 1 },
          converted: { $sum: { $cond: [{ $eq: ['$status', 'Converted'] }, 1, 0] } },
        },
      },
      { $sort: { _id: 1 } },
      { $limit: 24 },
    ]);

    res.json({
      months: rows.map((row) => ({ month: row._id, leads: row.leads, converted: row.converted })),
    });
  }),
);
