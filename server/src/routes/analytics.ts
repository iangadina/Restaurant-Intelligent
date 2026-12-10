import { Router } from 'express';
import { LeadModel } from '../models/Lead';
import { RestaurantModel } from '../models/Restaurant';
import { asyncHandler } from '../lib/validate';

export const analyticsRouter = Router();

analyticsRouter.get(
  '/summary',
  asyncHandler(async (_req, res) => {
    const [statusRows, cityRows, categoryRows, restaurantAgg, leadAgg] = await Promise.all([
      LeadModel.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      LeadModel.aggregate([{ $group: { _id: '$city', count: { $sum: 1 } } }]),
      LeadModel.aggregate([{ $group: { _id: '$category', count: { $sum: 1 } } }]),
      RestaurantModel.aggregate([
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            avgRating: { $avg: '$rating' },
            totalReviews: { $sum: '$reviewCount' },
          },
        },
      ]),
      LeadModel.aggregate([
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            avgScore: { $avg: '$score' },
            highPotential: { $sum: { $cond: [{ $gte: ['$score', 80] }, 1, 0] } },
            converted: { $sum: { $cond: [{ $eq: ['$status', 'Converted'] }, 1, 0] } },
            rejected: { $sum: { $cond: [{ $eq: ['$status', 'Rejected'] }, 1, 0] } },
          },
        },
      ]),
    ]);

    const toMap = (rows: Array<{ _id: string | null; count: number }>) =>
      Object.fromEntries(rows.map((row) => [row._id ?? 'Unknown', row.count]));

    const totals = leadAgg[0] ?? {
      total: 0,
      avgScore: 0,
      highPotential: 0,
      converted: 0,
      rejected: 0,
    };
    const restaurants = restaurantAgg[0] ?? { total: 0, avgRating: 0, totalReviews: 0 };

    res.json({
      leads: {
        total: totals.total,
        averageScore: Math.round((totals.avgScore ?? 0) * 10) / 10,
        highPotential: totals.highPotential,
        converted: totals.converted,
        rejected: totals.rejected,
        conversionRate: totals.total > 0 ? Math.round((totals.converted / totals.total) * 1000) / 10 : 0,
        byStatus: toMap(statusRows),
        byCity: toMap(cityRows),
        byCategory: toMap(categoryRows),
      },
      restaurants: {
        total: restaurants.total,
        averageRating: Math.round((restaurants.avgRating ?? 0) * 100) / 100,
        totalReviews: restaurants.totalReviews,
      },
    });
  }),
);

analyticsRouter.get(
  '/acquisition',
  asyncHandler(async (_req, res) => {
    const rows = await LeadModel.aggregate([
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
