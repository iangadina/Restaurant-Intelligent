import { Router } from 'express';
import { config } from '../config/env';
import { LeadModel } from '../models/Lead';
import { RestaurantModel } from '../models/Restaurant';
import { badRequest } from '../lib/errors';
import { asyncHandler, optionalString } from '../lib/validate';
import { researchVenue } from '../services/researchService';

export const researchRouter = Router();

/**
 * Researches a venue from its public website and, when configured, Google
 * Places. Read-only: nothing is saved until the owner chooses to keep it.
 */
researchRouter.post(
  '/venue',
  asyncHandler(async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const leadId = optionalString(body.leadId, { max: 80 });

    const lead = leadId ? await LeadModel.findOne({ id: leadId }).lean() : null;
    if (leadId && !lead) throw badRequest('That lead no longer exists.');

    const restaurant = lead?.restaurantId
      ? await RestaurantModel.findOne({ id: lead.restaurantId }).lean()
      : null;

    const name =
      optionalString(body.name, { max: 160 }) ??
      lead?.name ??
      restaurant?.name;
    if (!name) throw badRequest('A leadId or restaurant name is required.');

    const website =
      optionalString(body.website, { max: 300 }) ??
      lead?.website ??
      restaurant?.website ??
      undefined;

    const placeId =
      optionalString(body.placeId, { max: 200 }) ??
      restaurant?.placeId ??
      undefined;

    const research = await researchVenue({
      name,
      city: optionalString(body.city, { max: 80 }) ?? lead?.city ?? restaurant?.city ?? undefined,
      area: optionalString(body.area, { max: 120 }) ?? lead?.area ?? restaurant?.area ?? undefined,
      address: optionalString(body.address, { max: 300 }) ?? lead?.address ?? restaurant?.address ?? undefined,
      phone: lead?.phone ?? restaurant?.phone ?? undefined,
      website,
      placeId,
      force: body.force === true,
    });

    res.json({
      research,
      configured: {
        googlePlaces: Boolean(config.googlePlacesApiKey),
      },
    });
  }),
);
