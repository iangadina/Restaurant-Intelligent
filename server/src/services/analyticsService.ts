import { LeadModel } from '../models/Lead';
import { RestaurantModel } from '../models/Restaurant';

export interface AnalyticsSummary {
  leads: {
    total: number;
    averageScore: number;
    highPotential: number;
    converted: number;
    rejected: number;
    conversionRate: number;
    byStatus: Record<string, number>;
    byCity: Record<string, number>;
    byCategory: Record<string, number>;
  };
  restaurants: {
    total: number;
    averageRating: number;
    totalReviews: number;
  };
}

export async function getAnalyticsSummary(): Promise<AnalyticsSummary> {
  const activeLeads = { $match: { archivedAt: { $exists: false } } };
  const [statusRows, cityRows, categoryRows, restaurantAgg, leadAgg] = await Promise.all([
    LeadModel.aggregate([activeLeads, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    LeadModel.aggregate([activeLeads, { $group: { _id: '$city', count: { $sum: 1 } } }]),
    LeadModel.aggregate([activeLeads, { $group: { _id: '$category', count: { $sum: 1 } } }]),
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
      activeLeads,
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

  return {
    leads: {
      total: totals.total,
      averageScore: Math.round((totals.avgScore ?? 0) * 10) / 10,
      highPotential: totals.highPotential,
      converted: totals.converted,
      rejected: totals.rejected,
      conversionRate:
        totals.total > 0 ? Math.round((totals.converted / totals.total) * 1000) / 10 : 0,
      byStatus: toMap(statusRows),
      byCity: toMap(cityRows),
      byCategory: toMap(categoryRows),
    },
    restaurants: {
      total: restaurants.total,
      averageRating: Math.round((restaurants.avgRating ?? 0) * 100) / 100,
      totalReviews: restaurants.totalReviews,
    },
  };
}
