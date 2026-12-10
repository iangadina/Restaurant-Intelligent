import { Router } from 'express';
import { RestaurantModel } from '../models/Restaurant';
import { asyncHandler } from '../lib/validate';
import { toRestaurant } from '../lib/serialize';
import { notFound } from '../lib/errors';
import { CITIES, RESTAURANT_CATEGORIES } from '../services/leadService';

export const restaurantsRouter = Router();

restaurantsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const { q, city, category, minRating, hasPhone, hasWebsite, limit = '100', offset = '0' } = req.query;

    const filter: Record<string, unknown> = {};

    if (typeof q === 'string' && q.trim()) {
      const pattern = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ name: pattern }, { area: pattern }, { address: pattern }, { description: pattern }];
    }
    if (typeof city === 'string' && city !== 'All' && (CITIES as readonly string[]).includes(city)) {
      filter.city = city;
    }
    if (typeof category === 'string' && category !== 'All' && (RESTAURANT_CATEGORIES as readonly string[]).includes(category)) {
      filter.category = category;
    }
    if (minRating !== undefined) {
      const rating = Number(minRating);
      if (Number.isFinite(rating)) filter.rating = { $gte: rating };
    }
    if (hasPhone === 'true') filter.phone = { $exists: true, $nin: ['', null] };
    if (hasWebsite === 'true') filter.website = { $exists: true, $nin: ['', null] };

    const take = Math.min(Math.max(Number(limit) || 100, 1), 500);
    const skip = Math.max(Number(offset) || 0, 0);

    const [docs, total] = await Promise.all([
      RestaurantModel.find(filter).sort({ rating: -1, reviewCount: -1 }).skip(skip).limit(take).lean(),
      RestaurantModel.countDocuments(filter),
    ]);

    res.json({
      restaurants: docs.map(toRestaurant),
      total,
      limit: take,
      offset: skip,
    });
  }),
);

restaurantsRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const doc = await RestaurantModel.findOne({ id: req.params.id }).lean();
    if (!doc) throw notFound('Restaurant not found');
    res.json({ restaurant: toRestaurant(doc) });
  }),
);

restaurantsRouter.get(
  '/meta/filters',
  asyncHandler(async (_req, res) => {
    res.json({
      cities: CITIES,
      categories: RESTAURANT_CATEGORIES,
    });
  }),
);
