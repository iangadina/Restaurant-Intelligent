import { LeadModel } from '../../models/Lead';
import { toLead } from '../../lib/serialize';
import { uid } from '../../lib/utils';
import type { Lead, LeadStatus } from '../../types';
import {
  CITIES,
  LEAD_SOURCES,
  LEAD_STATUSES,
  RESTAURANT_CATEGORIES,
  makeActivity,
  scoreForLead,
} from '../leadService';
import { getWorkspaceSettings } from '../settingsService';
import type { PendingAction } from './pending';

const ACTOR = 'AI Assistant';

export interface ExecutedAction {
  summary: string;
  leads: Lead[];
  createdLeadId?: string;
}

function requiredString(value: unknown, field: string, max = 500): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${field} is required.`);
  return value.trim().slice(0, max);
}

function optionalString(value: unknown, max = 500): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : undefined;
}

function optionalNumber(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function requiredEnum<T extends readonly string[]>(
  value: unknown,
  allowed: T,
  field: string,
): T[number] {
  if (typeof value !== 'string' || !allowed.includes(value)) {
    throw new Error(`${field} must be one of: ${allowed.join(', ')}.`);
  }
  return value as T[number];
}

async function createLead(action: PendingAction): Promise<ExecutedAction> {
  const args = action.args;
  const name = requiredString(args.name, 'name', 160);
  const restaurantId = optionalString(args.restaurantId, 80);

  const existing = restaurantId
    ? await LeadModel.findOne({ restaurantId })
    : await LeadModel.findOne({ name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') });
  if (existing) {
    return {
      summary: `${name} is already a lead.`,
      leads: [toLead(existing.toObject())],
      createdLeadId: String(existing.id),
    };
  }

  const settings = await getWorkspaceSettings();
  const now = new Date().toISOString();
  const status = requiredEnum(args.status ?? 'New', LEAD_STATUSES, 'status');
  const draft = {
    id: uid('lead'),
    restaurantId,
    name,
    category: requiredEnum(args.category, RESTAURANT_CATEGORIES, 'category'),
    phone: optionalString(args.phone, 60),
    email: optionalString(args.email, 160),
    website: optionalString(args.website, 300),
    address: requiredString(args.address, 'address', 300),
    city: requiredEnum(args.city, CITIES, 'city'),
    area: optionalString(args.area, 120),
    lat: optionalNumber(args.lat),
    lng: optionalNumber(args.lng),
    rating: optionalNumber(args.rating),
    reviewCount: optionalNumber(args.reviewCount),
    status,
    discoveredAt: now,
    lastContactedAt: status !== 'New' ? now : undefined,
    source: LEAD_SOURCES.includes('Manual') ? ('Manual' as const) : LEAD_SOURCES[0],
    notes: [] as Array<{ id: string; body: string; createdAt: string; author: string }>,
    activities: [] as ReturnType<typeof makeActivity>[],
  };

  draft.activities.push(makeActivity('created', `Created ${name} from the AI copilot`, ACTOR));

  const note = optionalString(args.note, 2000);
  if (note) {
    draft.notes.push({ id: uid('note'), body: note, createdAt: now, author: ACTOR });
    draft.activities.unshift(makeActivity('note', 'Added a note via the AI copilot', ACTOR));
  }

  const scored = {
    ...draft,
    score: scoreForLead(
      {
        rating: draft.rating,
        reviewCount: draft.reviewCount,
        phone: draft.phone,
        email: draft.email,
        website: draft.website,
        address: draft.address,
        city: draft.city,
        area: draft.area,
        lat: draft.lat,
        lng: draft.lng,
        category: draft.category,
      },
      settings.scoring,
    ),
  };

  const doc = await LeadModel.create(scored);
  const lead = toLead(doc.toObject());
  return { summary: `Added ${name} to the pipeline as ${status}.`, leads: [lead], createdLeadId: lead.id };
}

async function updateStatus(action: PendingAction): Promise<ExecutedAction> {
  const leadId = requiredString(action.args.leadId, 'leadId', 80);
  const status = requiredEnum(action.args.status, LEAD_STATUSES, 'status') as LeadStatus;
  const doc = await LeadModel.findOne({ id: leadId });
  if (!doc) throw new Error('That lead no longer exists.');

  const before = doc.status as LeadStatus;
  if (before === status) {
    return { summary: `${doc.name} is already ${status}.`, leads: [toLead(doc.toObject())] };
  }

  doc.status = status;
  if (status !== 'New') doc.lastContactedAt = new Date().toISOString();
  doc.activities.unshift(
    makeActivity('status', `Status changed from ${before} to ${status} via the AI copilot`, ACTOR),
  );
  await doc.save();

  return {
    summary: `Moved ${doc.name} from ${before} to ${status}.`,
    leads: [toLead(doc.toObject())],
  };
}

async function addNote(action: PendingAction): Promise<ExecutedAction> {
  const leadId = requiredString(action.args.leadId, 'leadId', 80);
  const body = requiredString(action.args.body, 'body', 2000);
  const doc = await LeadModel.findOne({ id: leadId });
  if (!doc) throw new Error('That lead no longer exists.');

  doc.notes.unshift({ id: uid('note'), body, createdAt: new Date().toISOString(), author: ACTOR });
  doc.activities.unshift(makeActivity('note', 'Added a note via the AI copilot', ACTOR));
  await doc.save();

  return { summary: `Added a note to ${doc.name}.`, leads: [toLead(doc.toObject())] };
}

async function logContact(action: PendingAction): Promise<ExecutedAction> {
  const leadId = requiredString(action.args.leadId, 'leadId', 80);
  const channel = requiredEnum(
    action.args.channel,
    ['call', 'whatsapp', 'email', 'website'] as const,
    'channel',
  );
  const note = optionalString(action.args.note, 1000);
  const doc = await LeadModel.findOne({ id: leadId });
  if (!doc) throw new Error('That lead no longer exists.');

  const labels = {
    call: 'Logged an outbound call',
    whatsapp: 'Logged a WhatsApp conversation',
    email: 'Logged an email',
    website: 'Visited the restaurant website',
  } as const;

  const now = new Date().toISOString();
  doc.lastContactedAt = now;
  doc.activities.unshift(makeActivity('contacted', `${labels[channel]} via the AI copilot`, ACTOR));
  if (note) {
    doc.notes.unshift({ id: uid('note'), body: note, createdAt: now, author: ACTOR });
    doc.activities.unshift(makeActivity('note', 'Added a contact note via the AI copilot', ACTOR));
  }
  await doc.save();

  return {
    summary: `Logged a ${channel} contact for ${doc.name}.`,
    leads: [toLead(doc.toObject())],
  };
}

async function bulkUpdateStatus(action: PendingAction): Promise<ExecutedAction> {
  const status = requiredEnum(action.args.status, LEAD_STATUSES, 'status') as LeadStatus;
  const ids = Array.isArray(action.args.leadIds)
    ? action.args.leadIds.filter((value): value is string => typeof value === 'string').slice(0, 25)
    : [];
  if (ids.length === 0) throw new Error('No leads were included in that action.');

  const docs = await LeadModel.find({ id: { $in: ids } });
  const changed: Lead[] = [];
  const now = new Date().toISOString();

  for (const doc of docs) {
    const before = doc.status as LeadStatus;
    if (before === status) continue;
    doc.status = status;
    if (status !== 'New') doc.lastContactedAt = now;
    doc.activities.unshift(
      makeActivity('status', `Status changed from ${before} to ${status} via the AI copilot`, ACTOR),
    );
    await doc.save();
    changed.push(toLead(doc.toObject()));
  }

  if (changed.length === 0) {
    return { summary: `No leads needed changing to ${status}.`, leads: [] };
  }

  return {
    summary: `Updated ${changed.length} lead${changed.length === 1 ? '' : 's'} to ${status}.`,
    leads: changed,
  };
}

export async function executePendingAction(action: PendingAction): Promise<ExecutedAction> {
  switch (action.tool) {
    case 'create_lead':
      return createLead(action);
    case 'update_lead_status':
      return updateStatus(action);
    case 'add_note':
      return addNote(action);
    case 'log_contact':
      return logContact(action);
    case 'bulk_update_status':
      return bulkUpdateStatus(action);
    default:
      throw new Error('Unsupported action.');
  }
}
