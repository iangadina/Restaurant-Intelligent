import { Router } from 'express';
import { LeadModel } from '../models/Lead';
import { asyncHandler, numberValue, requireString } from '../lib/validate';
import { toSettings } from '../lib/serialize';
import { scoreForLead } from '../services/leadService';
import { CITIES } from '../services/leadService';
import { getSettingsDoc } from '../services/settingsService';
import { badRequest } from '../lib/errors';

export const settingsRouter = Router();

settingsRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const doc = await getSettingsDoc();
    res.json({ settings: toSettings(doc.toObject()) });
  }),
);

settingsRouter.patch(
  '/',
  asyncHandler(async (req, res) => {
    const doc = await getSettingsDoc();
    const current = doc.toObject();
    const body = req.body ?? {};

    const next = {
      profile: { ...current.profile, ...(body.profile ?? {}) },
      business: { ...current.business, ...(body.business ?? {}) },
      defaultCity: body.defaultCity ?? current.defaultCity,
      scoring: { ...current.scoring, ...(body.scoring ?? {}) },
      export: { ...current.export, ...(body.export ?? {}) },
    };

    if (!(CITIES as readonly string[]).includes(next.defaultCity)) {
      throw badRequest(`defaultCity must be one of: ${CITIES.join(', ')}`);
    }
    requireString(next.profile.name, 'profile.name', { max: 120 });
    requireString(next.profile.email, 'profile.email', { max: 160 });
    requireString(next.business.name, 'business.name', { max: 160 });

    const scoring = {
      rating: numberValue(next.scoring.rating, 'scoring.rating', { min: 0, max: 100 }),
      reviews: numberValue(next.scoring.reviews, 'scoring.reviews', { min: 0, max: 100 }),
      contact: numberValue(next.scoring.contact, 'scoring.contact', { min: 0, max: 100 }),
      category: numberValue(next.scoring.category, 'scoring.category', { min: 0, max: 100 }),
      completeness: numberValue(next.scoring.completeness, 'scoring.completeness', { min: 0, max: 100 }),
    };

    const scoringTotal = Object.values(scoring).reduce((sum, value) => sum + value, 0);
    if (scoringTotal !== 100) {
      throw badRequest(`Scoring weights must total 100 (current total is ${scoringTotal})`);
    }

    const scoringChanged = JSON.stringify(scoring) !== JSON.stringify(current.scoring);

    doc.set({
      profile: next.profile,
      business: next.business,
      defaultCity: next.defaultCity,
      scoring,
      export: {
        includeNotes: Boolean(next.export.includeNotes),
        includeActivities: Boolean(next.export.includeActivities),
      },
    });
    await doc.save();

    if (scoringChanged) {
      const leads = await LeadModel.find({}).lean();
      await LeadModel.bulkWrite(
        leads.map((lead) => {
          const plain = lead as Record<string, unknown>;
          const score = scoreForLead(
            {
              rating: Number(plain.rating),
              reviewCount: Number(plain.reviewCount),
              phone: plain.phone as string | undefined,
              email: plain.email as string | undefined,
              website: plain.website as string | undefined,
              address: plain.address as string | undefined,
              city: plain.city as string | undefined,
              area: plain.area as string | undefined,
              lat: plain.lat as number | undefined,
              lng: plain.lng as number | undefined,
              category: plain.category as string | undefined,
            },
            scoring,
          );
          return {
            updateOne: {
              filter: { id: String(plain.id) },
              update: { $set: { score } },
            },
          };
        }),
      );
    }

    res.json({
      settings: toSettings(doc.toObject()),
      recalculatedLeads: scoringChanged,
    });
  }),
);
