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
  deletedLeadIds?: string[];
  mailtoUrl?: string;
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
  const sourceUrl = optionalString(args.sourceUrl, 400);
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
    source: sourceUrl ? ('Website' as const) : LEAD_SOURCES.includes('Manual') ? ('Manual' as const) : LEAD_SOURCES[0],
    notes: [] as Array<{ id: string; body: string; createdAt: string; author: string }>,
    activities: [] as ReturnType<typeof makeActivity>[],
  };

  draft.activities.push(
    makeActivity(
      'created',
      sourceUrl
        ? `Created ${name} from ${sourceUrl} via the AI copilot`
        : `Created ${name} from the AI copilot`,
      ACTOR,
    ),
  );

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

function contactEmail(value: unknown): string | undefined {
  const email = optionalString(value, 160)?.toLowerCase();
  if (!email) return undefined;
  if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)) {
    throw new Error('That email address is not valid.');
  }
  return email;
}

function contactWebsite(value: unknown): string | undefined {
  const raw = optionalString(value, 300);
  if (!raw) return undefined;
  const website = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const url = new URL(website);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error();
    return url.toString();
  } catch {
    throw new Error('That website address is not valid.');
  }
}

async function rescoreLead(
  doc: InstanceType<typeof LeadModel>,
  settings: Awaited<ReturnType<typeof getWorkspaceSettings>>,
): Promise<void> {
  doc.score = scoreForLead(
    {
      rating: doc.rating,
      reviewCount: doc.reviewCount,
      phone: doc.phone ?? undefined,
      email: doc.email ?? undefined,
      website: doc.website ?? undefined,
      address: doc.address,
      city: doc.city,
      area: doc.area ?? undefined,
      lat: doc.lat,
      lng: doc.lng,
      category: doc.category,
    },
    settings.scoring,
  );
}

async function updateLeadContact(action: PendingAction): Promise<ExecutedAction> {
  const leadId = requiredString(action.args.leadId, 'leadId', 80);
  const doc = await LeadModel.findOne({ id: leadId });
  if (!doc) throw new Error('That lead no longer exists.');

  const changed: string[] = [];
  const phone = optionalString(action.args.phone, 60);
  const email = contactEmail(action.args.email);
  const website = contactWebsite(action.args.website);
  const address = optionalString(action.args.address, 300);
  const area = optionalString(action.args.area, 120);
  const category =
    action.args.category === undefined
      ? undefined
      : requiredEnum(action.args.category, RESTAURANT_CATEGORIES, 'category');

  if (phone && phone !== doc.phone) {
    doc.phone = phone;
    changed.push('phone');
  }
  if (email && email !== doc.email) {
    doc.email = email;
    changed.push('email');
  }
  if (website && website !== doc.website) {
    doc.website = website;
    changed.push('website');
  }
  if (address && address !== doc.address) {
    doc.address = address;
    changed.push('address');
  }
  if (area && area !== doc.area) {
    doc.area = area;
    changed.push('area');
  }
  if (category && category !== doc.category) {
    doc.category = category;
    changed.push('category');
  }

  if (changed.length === 0) {
    return { summary: `${doc.name} already has those details.`, leads: [toLead(doc.toObject())] };
  }

  await rescoreLead(doc, await getWorkspaceSettings());
  doc.activities.unshift(
    makeActivity('updated', `Updated ${changed.join(', ')} via the AI copilot`, ACTOR),
  );
  await doc.save();

  return {
    summary: `Updated ${changed.join(', ')} for ${doc.name}.`,
    leads: [toLead(doc.toObject())],
  };
}

async function saveLeadEmails(action: PendingAction): Promise<ExecutedAction> {
  const entries = Array.isArray(action.args.emails)
    ? action.args.emails
        .slice(0, 15)
        .flatMap((item) => {
          if (!item || typeof item !== 'object') return [];
          const entry = item as Record<string, unknown>;
          const leadId = optionalString(entry.leadId, 80);
          const email = contactEmail(entry.email);
          if (!leadId || !email) return [];
          return [{ leadId, email, source: optionalString(entry.source, 400) }];
        })
    : [];
  if (entries.length === 0) throw new Error('No valid email addresses were included.');

  const settings = await getWorkspaceSettings();
  const leads: Lead[] = [];
  let saved = 0;

  for (const entry of entries) {
    const doc = await LeadModel.findOne({ id: entry.leadId });
    if (!doc || doc.email === entry.email) continue;
    doc.email = entry.email;
    await rescoreLead(doc, settings);
    doc.activities.unshift(
      makeActivity(
        'updated',
        `Saved ${entry.email}${entry.source ? ` from ${entry.source}` : ''} via the AI copilot`,
        ACTOR,
      ),
    );
    await doc.save();
    leads.push(toLead(doc.toObject()));
    saved += 1;
  }

  if (saved === 0) {
    return { summary: 'Those leads already have those email addresses.', leads: [] };
  }

  return {
    summary: `Saved ${saved} email address${saved === 1 ? '' : 'es'} across ${leads.length} lead${leads.length === 1 ? '' : 's'}.`,
    leads,
  };
}

async function saveResearch(action: PendingAction): Promise<ExecutedAction> {
  const leadId = requiredString(action.args.leadId, 'leadId', 80);
  const research = action.args.research;
  if (!research || typeof research !== 'object' || Array.isArray(research)) {
    throw new Error('No research was included.');
  }
  const doc = await LeadModel.findOne({ id: leadId });
  if (!doc) throw new Error('That lead no longer exists.');

  doc.set('research', research);
  doc.activities.unshift(makeActivity('updated', 'Saved public web research via the AI copilot', ACTOR));
  await doc.save();

  return {
    summary: `Saved web research for ${doc.name}.`,
    leads: [toLead(doc.toObject())],
  };
}

async function deleteLead(action: PendingAction): Promise<ExecutedAction> {
  const leadId = requiredString(action.args.leadId, 'leadId', 80);
  const doc = await LeadModel.findOne({ id: leadId });
  if (!doc) throw new Error('That lead no longer exists.');
  const name = doc.name;
  await LeadModel.deleteOne({ id: leadId });
  return {
    summary: `Deleted ${name} permanently.`,
    leads: [],
    deletedLeadIds: [leadId],
  };
}

async function prepareEmail(action: PendingAction): Promise<ExecutedAction> {
  const leadId = requiredString(action.args.leadId, 'leadId', 80);
  const to = contactEmail(action.args.to);
  const subject = requiredString(action.args.subject, 'subject', 200);
  const body = requiredString(action.args.body, 'body', 6000);
  if (!to) throw new Error('A recipient email is required.');
  const doc = await LeadModel.findOne({ id: leadId });
  if (!doc) throw new Error('That lead no longer exists.');

  const draft = `To: ${to}\nSubject: ${subject}\n\n${body}`;
  doc.notes.unshift({
    id: uid('note'),
    body: `Email draft prepared via the AI copilot\n\n${draft}`,
    createdAt: new Date().toISOString(),
    author: ACTOR,
  });
  doc.activities.unshift(makeActivity('note', 'Prepared an email draft via the AI copilot', ACTOR));
  await doc.save();

  const mailtoUrl = `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  return {
    summary: `Saved an email draft for ${doc.name}. Email sending is not connected yet — open it in your mail app or copy it from the note.`,
    leads: [toLead(doc.toObject())],
    mailtoUrl,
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
    case 'update_lead_contact':
      return updateLeadContact(action);
    case 'save_lead_emails':
      return saveLeadEmails(action);
    case 'save_research':
      return saveResearch(action);
    case 'delete_lead':
      return deleteLead(action);
    case 'prepare_email':
      return prepareEmail(action);
    default:
      throw new Error('Unsupported action.');
  }
}
