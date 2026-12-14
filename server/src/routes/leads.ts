import { Router } from 'express';
import type { ActivityType, Lead, LeadActivity, LeadNote, LeadStatus, ResearchSource, ResearchWebHighlight, ScoringWeights, VenueResearch } from '../types';
import { LeadModel } from '../models/Lead';
import { RestaurantModel } from '../models/Restaurant';
import {
  asyncHandler,
  enumValue,
  numberValue,
  optionalString,
  requireString,
} from '../lib/validate';
import { toLead, toRestaurant } from '../lib/serialize';
import { badRequest, notFound } from '../lib/errors';
import {
  CITIES,
  LEAD_SOURCES,
  LEAD_STATUSES,
  RESTAURANT_CATEGORIES,
  makeActivity,
  scoreForLead,
} from '../services/leadService';
import { getWorkspaceSettings } from '../services/settingsService';
import { findVenueEmails } from '../services/researchService';
import { uid } from '../lib/utils';

export const leadsRouter = Router();

type LeadLike = Record<string, unknown>;

function scoringInput(lead: LeadLike) {
  return {
    rating: Number(lead.rating ?? 0),
    reviewCount: Number(lead.reviewCount ?? 0),
    phone: lead.phone as string | undefined,
    email: lead.email as string | undefined,
    website: lead.website as string | undefined,
    address: lead.address as string | undefined,
    city: lead.city as string | undefined,
    area: lead.area as string | undefined,
    lat: lead.lat as number | undefined,
    lng: lead.lng as number | undefined,
    category: lead.category as string | undefined,
  };
}

function computeScore(lead: LeadLike, weights: ScoringWeights): number {
  return scoreForLead(scoringInput(lead), weights);
}

/** Applies validated fields from a request body onto a lead-like object. */
function applyLeadFields(target: LeadLike, body: LeadLike): void {
  if (body.name !== undefined) target.name = requireString(body.name, 'name', { max: 160 });
  if (body.category !== undefined) {
    target.category = enumValue(body.category, RESTAURANT_CATEGORIES, 'category');
  }
  if (body.phone !== undefined) target.phone = optionalString(body.phone, { max: 60 });
  if (body.email !== undefined) target.email = optionalString(body.email, { max: 160 });
  if (body.website !== undefined) target.website = optionalString(body.website, { max: 300 });
  if (body.address !== undefined) target.address = requireString(body.address, 'address', { max: 300 });
  if (body.city !== undefined) target.city = enumValue(body.city, CITIES, 'city');
  if (body.area !== undefined) target.area = optionalString(body.area, { max: 120 });
  if (body.lat !== undefined) target.lat = numberValue(body.lat, 'lat', { min: -90, max: 90 });
  if (body.lng !== undefined) target.lng = numberValue(body.lng, 'lng', { min: -180, max: 180 });
  if (body.rating !== undefined) target.rating = numberValue(body.rating, 'rating', { min: 0, max: 5 });
  if (body.reviewCount !== undefined) {
    target.reviewCount = numberValue(body.reviewCount, 'reviewCount', { min: 0, max: 10_000_000 });
  }
  if (body.status !== undefined) target.status = enumValue(body.status, LEAD_STATUSES, 'status');
  if (body.source !== undefined) target.source = enumValue(body.source, LEAD_SOURCES, 'source');
  if (body.restaurantId !== undefined) target.restaurantId = optionalString(body.restaurantId, { max: 80 });
  if (body.lastContactedAt !== undefined) {
    target.lastContactedAt = optionalString(body.lastContactedAt, { max: 60 });
  }
  if (body.nextFollowUpAt !== undefined) {
    target.nextFollowUpAt = optionalString(body.nextFollowUpAt, { max: 60 });
  }
  if (body.archivedAt !== undefined) {
    target.archivedAt = optionalString(body.archivedAt, { max: 60 });
  }
}

const ACTIVITY_TYPES: readonly ActivityType[] = [
  'created',
  'status',
  'note',
  'contacted',
  'export',
  'updated',
];

function sanitizeNotes(value: unknown): LeadNote[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 500).flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const note = item as Record<string, unknown>;
    const body = optionalString(note.body, { max: 4000 });
    if (!body) return [];
    return [
      {
        id: optionalString(note.id, { max: 80 }) ?? uid('note'),
        body,
        createdAt: optionalString(note.createdAt, { max: 60 }) ?? new Date().toISOString(),
        author: optionalString(note.author, { max: 120 }) ?? 'Owner',
      },
    ];
  });
}

function sanitizeActivities(value: unknown): LeadActivity[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 2000).flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const activity = item as Record<string, unknown>;
    const message = optionalString(activity.message, { max: 1000 });
    if (!message) return [];
    const type = (ACTIVITY_TYPES as readonly string[]).includes(String(activity.type))
      ? (activity.type as ActivityType)
      : 'updated';
    return [
      {
        id: optionalString(activity.id, { max: 80 }) ?? uid('act'),
        type,
        message,
        createdAt: optionalString(activity.createdAt, { max: 60 }) ?? new Date().toISOString(),
        actor: optionalString(activity.actor, { max: 120 }) ?? 'Owner',
      },
    ];
  });
}

function stringArray(value: unknown, maxItems: number, maxLength: number): string[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, maxItems).flatMap((item) =>
    typeof item === 'string' && item.trim()
      ? [item.trim().slice(0, maxLength)]
      : [],
  );
}

function webUrl(value: unknown): string | undefined {
  const raw = optionalString(value, { max: 400 });
  if (!raw) return undefined;
  try {
    const url = new URL(raw);
    return url.protocol === 'http:' || url.protocol === 'https:'
      ? url.toString().slice(0, 400)
      : undefined;
  } catch {
    return undefined;
  }
}

function sanitizeResearch(value: unknown): VenueResearch | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;

  const sources: ResearchSource[] = Array.isArray(raw.sources)
    ? raw.sources.slice(0, 10).flatMap((item) => {
        if (!item || typeof item !== 'object') return [];
        const source = item as Record<string, unknown>;
        const url = webUrl(source.url);
        if (!url) return [];
        const kind =
          source.kind === 'google-places'
            ? 'google-places'
            : source.kind === 'web-search'
              ? 'web-search'
              : 'website';
        return [{
          title: optionalString(source.title, { max: 200 }) ?? new URL(url).hostname,
          url,
          kind: kind as ResearchSource['kind'],
          fetchedAt: optionalString(source.fetchedAt, { max: 60 }) ?? new Date().toISOString(),
        }];
      })
    : [];

  const summary = optionalString(raw.summary, { max: 1200 }) ?? '';
  if (!summary && sources.length === 0) return undefined;

  const webHighlights: ResearchWebHighlight[] = Array.isArray(raw.webHighlights)
    ? raw.webHighlights.slice(0, 5).flatMap((item) => {
        if (!item || typeof item !== 'object') return [];
        const highlight = item as Record<string, unknown>;
        const url = webUrl(highlight.url);
        const text = optionalString(highlight.text, { max: 400 });
        if (!url || !text) return [];
        return [
          {
            title: optionalString(highlight.title, { max: 200 }) ?? new URL(url).hostname,
            url,
            text,
          },
        ];
      })
    : [];

  return {
    summary,
    highlights: stringArray(raw.highlights, 12, 200),
    menuHighlights: stringArray(raw.menuHighlights, 12, 200),
    reviewHighlights: stringArray(raw.reviewHighlights, 5, 300),
    hours: stringArray(raw.hours, 7, 100),
    priceRange: optionalString(raw.priceRange, { max: 40 }),
    phone: optionalString(raw.phone, { max: 60 }),
    website: webUrl(raw.website),
    bookingUrl: webUrl(raw.bookingUrl),
    socialLinks: stringArray(raw.socialLinks, 8, 400).filter((url) => Boolean(webUrl(url))),
    sources,
    webHighlights,
    fetchedAt: optionalString(raw.fetchedAt, { max: 60 }) ?? new Date().toISOString(),
    placeId: optionalString(raw.placeId, { max: 200 }),
    warnings: stringArray(raw.warnings, 8, 300),
  };
}

leadsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const {
      q,
      status,
      city,
      category,
      minScore,
      sort,
      limit = '200',
      offset = '0',
      includeArchived,
      archived,
    } = req.query;
    const filter: Record<string, unknown> = {};

    if (archived === 'true') {
      filter.archivedAt = { $exists: true };
    } else if (includeArchived !== 'true') {
      filter.archivedAt = { $exists: false };
    }

    if (typeof q === 'string' && q.trim()) {
      const pattern = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ name: pattern }, { address: pattern }, { area: pattern }, { phone: pattern }];
    }
    if (typeof status === 'string' && status !== 'All' && (LEAD_STATUSES as readonly string[]).includes(status)) {
      filter.status = status;
    }
    if (typeof city === 'string' && city !== 'All' && (CITIES as readonly string[]).includes(city)) {
      filter.city = city;
    }
    if (typeof category === 'string' && category !== 'All' && (RESTAURANT_CATEGORIES as readonly string[]).includes(category)) {
      filter.category = category;
    }
    if (minScore !== undefined) {
      const min = Number(minScore);
      if (Number.isFinite(min)) filter.score = { $gte: min };
    }

    const sortSpec: Record<string, 1 | -1> =
      sort === 'name'
        ? { name: 1 }
        : sort === 'rating'
          ? { rating: -1 }
          : sort === 'oldest'
            ? { discoveredAt: 1 }
            : sort === 'score'
              ? { score: -1 }
              : { discoveredAt: -1 };

    const take = Math.min(Math.max(Number(limit) || 200, 1), 1000);
    const skip = Math.max(Number(offset) || 0, 0);

    const [docs, total, statusAgg, highPotential] = await Promise.all([
      LeadModel.find(filter).sort(sortSpec).skip(skip).limit(take).lean(),
      LeadModel.countDocuments(filter),
      LeadModel.aggregate([
        { $match: { archivedAt: { $exists: false } } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      LeadModel.countDocuments({ ...filter, score: { $gte: 80 } }),
    ]);

    res.json({
      leads: docs.map(toLead),
      total,
      highPotential,
      statusCounts: Object.fromEntries(statusAgg.map((row) => [row._id, row.count])),
      limit: take,
      offset: skip,
    });
  }),
);

leadsRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const doc = await LeadModel.findOne({ id: req.params.id }).lean();
    if (!doc) throw notFound('Lead not found');

    const lead = toLead(doc);
    const restaurant = lead.restaurantId
      ? await RestaurantModel.findOne({ id: lead.restaurantId }).lean()
      : null;

    res.json({
      lead,
      restaurant: restaurant ? toRestaurant(restaurant) : null,
    });
  }),
);

/** Finds public email candidates for a lead without saving them. */
leadsRouter.post(
  '/:id/find-email',
  asyncHandler(async (req, res) => {
    const lead = await LeadModel.findOne({ id: req.params.id }).lean();
    if (!lead) throw notFound('Lead not found');

    const restaurant = lead.restaurantId
      ? await RestaurantModel.findOne({ id: lead.restaurantId }).lean()
      : null;

    const emails = await findVenueEmails({
      name: lead.name,
      city: lead.city,
      website: lead.website ?? restaurant?.website ?? undefined,
    });

    res.json({
      emails,
      website: lead.website ?? restaurant?.website ?? undefined,
      name: lead.name,
    });
  }),
);

leadsRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const settings = await getWorkspaceSettings();
    const actor = typeof req.body?.actor === 'string' && req.body.actor.trim()
      ? req.body.actor.trim()
      : settings.profile.name;

    const body = (req.body ?? {}) as LeadLike;
    const name = requireString(body.name, 'name', { max: 160 });
    const restaurantId = optionalString(body.restaurantId, { max: 80 });

    const existing = restaurantId
      ? await LeadModel.findOne({ restaurantId })
      : await LeadModel.findOne({ name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') });
    if (existing) {
      res.status(200).json({ lead: toLead(existing.toObject()), existed: true });
      return;
    }

    const now = new Date().toISOString();
    const draft: LeadLike = {
      id: uid('lead'),
      restaurantId,
      name,
      category: enumValue(body.category, RESTAURANT_CATEGORIES, 'category'),
      phone: optionalString(body.phone, { max: 60 }),
      email: optionalString(body.email, { max: 160 }),
      website: optionalString(body.website, { max: 300 }),
      address: requireString(body.address, 'address', { max: 300 }),
      city: enumValue(body.city, CITIES, 'city'),
      area: optionalString(body.area, { max: 120 }),
      lat: numberValue(body.lat ?? 0, 'lat', { min: -90, max: 90 }),
      lng: numberValue(body.lng ?? 0, 'lng', { min: -180, max: 180 }),
      rating: numberValue(body.rating ?? 0, 'rating', { min: 0, max: 5 }),
      reviewCount: numberValue(body.reviewCount ?? 0, 'reviewCount', { min: 0, max: 10_000_000 }),
      status: enumValue(body.status ?? 'New', LEAD_STATUSES, 'status', 'New'),
      discoveredAt: now,
      source: enumValue(body.source ?? 'Manual', LEAD_SOURCES, 'source', 'Manual'),
      notes: [],
      activities: [],
    };

    draft.score = computeScore(draft, settings.scoring);
    draft.activities = [
      makeActivity(
        'created',
        restaurantId ? `Imported ${name} from restaurant discovery` : `Created lead for ${name}`,
        actor,
      ),
    ];

    if (draft.status !== 'New') {
      draft.lastContactedAt = now;
    }

    const initialNote = optionalString(body.initialNote, { max: 4000 });
    if (initialNote) {
      const note = {
        id: uid('note'),
        body: initialNote,
        createdAt: now,
        author: actor,
      };
      draft.notes = [note];
      draft.activities = [makeActivity('note', 'Added a note', actor), ...(draft.activities as unknown[])];
    }

    const doc = await LeadModel.create(draft);
    res.status(201).json({ lead: toLead(doc.toObject()), existed: false });
  }),
);

/**
 * Upserts a complete lead supplied by the browser sync layer. Client ids are
 * preserved so optimistic local records keep the same identity on the server.
 * `expectedUpdatedAt` provides optimistic concurrency: a mismatch returns 409
 * with the current server record so the client can merge and retry.
 */
leadsRouter.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const settings = await getWorkspaceSettings();
    const id = req.params.id;
    const payload = (req.body ?? {}) as LeadLike;
    const incoming = (payload.lead && typeof payload.lead === 'object' ? payload.lead : payload) as LeadLike;
    const force = payload.force === true;

    let doc = await LeadModel.findOne({ id });

    if (doc && !force) {
      const expected = optionalString(payload.expectedUpdatedAt, { max: 60 });
      const stored = doc.get('updatedAt') as Date | undefined;
      if (expected && stored && stored.toISOString() !== expected) {
        res.status(409).json({
          error: 'This lead changed in another session',
          lead: toLead(doc.toObject()),
        });
        return;
      }
    }

    const now = new Date().toISOString();
    const draft: LeadLike = {
      id,
      restaurantId: optionalString(incoming.restaurantId, { max: 80 }),
      name: requireString(incoming.name, 'name', { max: 160 }),
      category: enumValue(incoming.category, RESTAURANT_CATEGORIES, 'category'),
      phone: optionalString(incoming.phone, { max: 60 }),
      email: optionalString(incoming.email, { max: 160 }),
      website: optionalString(incoming.website, { max: 300 }),
      address: requireString(incoming.address, 'address', { max: 300 }),
      city: enumValue(incoming.city, CITIES, 'city'),
      area: optionalString(incoming.area, { max: 120 }),
      lat: numberValue(incoming.lat, 'lat', { min: -90, max: 90 }),
      lng: numberValue(incoming.lng, 'lng', { min: -180, max: 180 }),
      rating: numberValue(incoming.rating ?? 0, 'rating', { min: 0, max: 5 }),
      reviewCount: numberValue(incoming.reviewCount ?? 0, 'reviewCount', {
        min: 0,
        max: 10_000_000,
      }),
      status: enumValue(incoming.status ?? 'New', LEAD_STATUSES, 'status', 'New'),
      discoveredAt: optionalString(incoming.discoveredAt, { max: 60 }) ?? now,
      lastContactedAt: optionalString(incoming.lastContactedAt, { max: 60 }),
      nextFollowUpAt: optionalString(incoming.nextFollowUpAt, { max: 60 }),
      archivedAt: optionalString(incoming.archivedAt, { max: 60 }),
      notes: sanitizeNotes(incoming.notes),
      activities: sanitizeActivities(incoming.activities),
      source: enumValue(incoming.source ?? 'Manual', LEAD_SOURCES, 'source', 'Manual'),
    };
    draft.score = computeScore(draft, settings.scoring);

    // Preserve research unless the payload explicitly includes it, so older
    // clients cannot erase facts saved by a newer one.
    if (incoming.research !== undefined) {
      draft.research = sanitizeResearch(incoming.research);
    }

    const existed = Boolean(doc);
    const unset: Record<string, 1> = {};
    if (doc) {
      const hadFollowUp = doc.get('nextFollowUpAt') !== undefined;
      const hadArchive = doc.get('archivedAt') !== undefined;
      doc.set(draft);
      await doc.save();
      if (hadFollowUp && draft.nextFollowUpAt === undefined) unset.nextFollowUpAt = 1;
      if (hadArchive && draft.archivedAt === undefined) unset.archivedAt = 1;
      if (Object.keys(unset).length > 0) {
        // Clearing an optional date must remove the stored key entirely so the
        // "archived" query ($exists) and follow-up views read it as empty.
        await LeadModel.updateOne({ id }, { $unset: unset });
        doc = await LeadModel.findOne({ id });
      }
    } else {
      doc = await LeadModel.create(draft);
    }

    res.status(existed ? 200 : 201).json({ lead: toLead(doc!.toObject()), created: !existed });
  }),
);

leadsRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const settings = await getWorkspaceSettings();
    let doc = await LeadModel.findOne({ id: req.params.id });
    if (!doc) throw notFound('Lead not found');

    const before = doc.toObject() as LeadLike;
    const actor = typeof req.body?.actor === 'string' && req.body.actor.trim()
      ? req.body.actor.trim()
      : settings.profile.name;

    const body = (req.body ?? {}) as LeadLike;
    const patch: LeadLike = { ...before };
    applyLeadFields(patch, body);
    if (body.research !== undefined) {
      patch.research = sanitizeResearch(body.research);
    }

    const newActivities: unknown[] = [];
    if (body.activityMessage) {
      newActivities.push(makeActivity('updated', String(body.activityMessage), actor));
    }
    if (patch.status !== before.status) {
      newActivities.push(makeActivity('status', `Status changed from ${before.status} to ${patch.status}`, actor));
      if (patch.status !== 'New') patch.lastContactedAt = new Date().toISOString();
    }
    if (patch.nextFollowUpAt !== before.nextFollowUpAt) {
      newActivities.push(
        makeActivity(
          'updated',
          patch.nextFollowUpAt
            ? `Follow-up scheduled for ${new Date(String(patch.nextFollowUpAt)).toLocaleDateString()}`
            : 'Follow-up date cleared',
          actor,
        ),
      );
    }
    if (patch.archivedAt !== before.archivedAt) {
      newActivities.push(
        makeActivity('updated', patch.archivedAt ? 'Lead archived' : 'Lead restored', actor),
      );
    }

    patch.score = computeScore(patch, settings.scoring);
    patch.activities = [...newActivities, ...((before.activities as unknown[]) ?? [])];
    patch.updatedAt = new Date().toISOString();

    doc.set(patch);
    await doc.save();

    const unset: Record<string, 1> = {};
    if (body.nextFollowUpAt !== undefined && patch.nextFollowUpAt === undefined) {
      unset.nextFollowUpAt = 1;
    }
    if (body.archivedAt !== undefined && patch.archivedAt === undefined) {
      unset.archivedAt = 1;
    }
    if (Object.keys(unset).length > 0) {
      await LeadModel.updateOne({ id: req.params.id }, { $unset: unset });
      const refreshed = await LeadModel.findOne({ id: req.params.id });
      if (refreshed) doc = refreshed;
    }

    res.json({ lead: toLead(doc.toObject()) });
  }),
);

leadsRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const result = await LeadModel.deleteOne({ id: req.params.id });
    if (result.deletedCount === 0) throw notFound('Lead not found');
    res.json({ deleted: req.params.id });
  }),
);

leadsRouter.post(
  '/:id/notes',
  asyncHandler(async (req, res) => {
    const settings = await getWorkspaceSettings();
    const doc = await LeadModel.findOne({ id: req.params.id });
    if (!doc) throw notFound('Lead not found');

    const body = requireString(req.body?.body, 'body', { max: 4000 });
    const author = typeof req.body?.author === 'string' && req.body.author.trim()
      ? req.body.author.trim()
      : settings.profile.name;
    const note = {
      id: uid('note'),
      body,
      createdAt: new Date().toISOString(),
      author,
    };

    doc.set({
      notes: [note, ...(doc.get('notes') as unknown[])],
      activities: [makeActivity('note', 'Added a note', author), ...(doc.get('activities') as unknown[])],
    });
    await doc.save();

    res.status(201).json({ note, lead: toLead(doc.toObject()) });
  }),
);

leadsRouter.delete(
  '/:id/notes/:noteId',
  asyncHandler(async (req, res) => {
    const settings = await getWorkspaceSettings();
    const doc = await LeadModel.findOne({ id: req.params.id });
    if (!doc) throw notFound('Lead not found');

    const before = doc.get('notes') as Array<{ id: string }>;
    if (!before.some((note) => note.id === req.params.noteId)) throw notFound('Note not found');

    doc.set({
      notes: before.filter((note) => note.id !== req.params.noteId),
      activities: [
        makeActivity('updated', 'Deleted a note', settings.profile.name),
        ...(doc.get('activities') as unknown[]),
      ],
    });
    await doc.save();

    res.json({ lead: toLead(doc.toObject()) });
  }),
);

leadsRouter.post(
  '/:id/contact',
  asyncHandler(async (req, res) => {
    const settings = await getWorkspaceSettings();
    const doc = await LeadModel.findOne({ id: req.params.id });
    if (!doc) throw notFound('Lead not found');

    const channel = enumValue(req.body?.channel, ['call', 'whatsapp', 'email', 'website'] as const, 'channel');
    const labels: Record<string, string> = {
      call: 'Logged an outbound call',
      whatsapp: 'Opened WhatsApp conversation',
      email: 'Opened email composer',
      website: 'Opened restaurant website',
    };
    const actor = typeof req.body?.actor === 'string' && req.body.actor.trim()
      ? req.body.actor.trim()
      : settings.profile.name;

    doc.set({
      lastContactedAt: new Date().toISOString(),
      activities: [
        makeActivity('contacted', labels[channel], actor),
        ...(doc.get('activities') as unknown[]),
      ],
    });
    await doc.save();

    res.json({ lead: toLead(doc.toObject()) });
  }),
);

leadsRouter.post(
  '/bulk',
  asyncHandler(async (req, res) => {
    const settings = await getWorkspaceSettings();
    const ids = Array.isArray(req.body?.ids)
      ? req.body.ids.filter((id: unknown): id is string => typeof id === 'string')
      : [];
    if (ids.length === 0) throw badRequest('ids must be a non-empty array');
    if (ids.length > 500) throw badRequest('A maximum of 500 leads can be updated at once');

    const action = enumValue(
      req.body?.action,
      ['status', 'delete', 'archive', 'unarchive'] as const,
      'action',
    );
    const actor = typeof req.body?.actor === 'string' && req.body.actor.trim()
      ? req.body.actor.trim()
      : settings.profile.name;

    if (action === 'delete') {
      const result = await LeadModel.deleteMany({ id: { $in: ids } });
      res.json({ deleted: result.deletedCount, ids });
      return;
    }

    const docs = await LeadModel.find({ id: { $in: ids } });
    let updated = 0;

    if (action === 'archive' || action === 'unarchive') {
      await Promise.all(
        docs.map(async (doc) => {
          const activities = [
            makeActivity(
              'updated',
              action === 'archive' ? 'Lead archived (bulk update)' : 'Lead restored (bulk update)',
              actor,
            ),
            ...(doc.get('activities') as unknown[]),
          ];
          if (action === 'archive') {
            doc.set({ archivedAt: new Date().toISOString(), activities });
            await doc.save();
          } else {
            doc.set({ activities });
            await doc.save();
            // Remove the key so the default "not archived" query matches again.
            await LeadModel.updateOne({ id: doc.get('id') }, { $unset: { archivedAt: 1 } });
          }
          updated += 1;
        }),
      );
      res.json({ action, updated, ids });
      return;
    }

    if (action === 'status') {
      const status = enumValue(req.body?.status, LEAD_STATUSES, 'status') as LeadStatus;
      await Promise.all(
        docs.map(async (doc) => {
          const current = doc.get('status') as LeadStatus;
          if (current === status) return;
          doc.set({
            status,
            lastContactedAt: status !== 'New' ? new Date().toISOString() : doc.get('lastContactedAt'),
            activities: [
              makeActivity('status', `Status changed from ${current} to ${status} (bulk update)`, actor),
              ...(doc.get('activities') as unknown[]),
            ],
          });
          await doc.save();
          updated += 1;
        }),
      );
    }

    res.json({ action, updated, ids });
  }),
);
