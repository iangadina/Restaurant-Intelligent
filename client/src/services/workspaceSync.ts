import type { AppData, AppSettings, Lead } from '@/types';
import { apiRequest, ApiError } from '@/services/api';

/**
 * Per-entity workspace sync.
 *
 * Instead of replacing the whole workspace on every keystroke, this module
 * diffs the local state against the last server-confirmed baseline and sends
 * only the leads (and settings) that actually changed. Writes are idempotent
 * upserts carrying the last known server version for optimistic concurrency.
 */

interface LeadBaseline {
  content: string;
  updatedAt?: string;
}

let leadBaselines = new Map<string, LeadBaseline>();
let settingsBaseline = '';
let latest: AppData | null = null;

let syncing = false;
let dirty = false;
let suspended = false;
let generation = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let retryDelay = 800;
const MAX_RETRY_DELAY = 30_000;

let onLeadSynced: ((lead: Lead) => void) | null = null;
let onLeadConflict: ((lead: Lead) => void) | null = null;

/** Stable stringify so server and client field order never creates false diffs. */
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stable(record[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function contentKey(lead: Lead): string {
  const { score: _score, updatedAt: _updatedAt, ...rest } = lead;
  return stable(rest);
}

function clearRetry(): void {
  if (retryTimer !== null) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
}

function scheduleRetry(): void {
  if (retryTimer !== null) return;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    void flush();
  }, retryDelay);
  retryDelay = Math.min(retryDelay * 2, MAX_RETRY_DELAY);
}

/** Establishes the server-confirmed baseline after a load or reset. */
export function initWorkspaceSync(data: AppData): void {
  leadBaselines = new Map(
    data.leads.map((lead) => [lead.id, { content: contentKey(lead), updatedAt: lead.updatedAt }]),
  );
  settingsBaseline = stable(data.settings);
  latest = data;
  retryDelay = 800;
  clearRetry();
}

export function setWorkspaceSyncHandlers(handlers: {
  onLeadSynced?: (lead: Lead) => void;
  onLeadConflict?: (lead: Lead) => void;
}): void {
  onLeadSynced = handlers.onLeadSynced ?? null;
  onLeadConflict = handlers.onLeadConflict ?? null;
}

/** Drops the queue and baseline, e.g. when the user signs out. */
export function clearWorkspaceSync(): void {
  generation += 1;
  leadBaselines = new Map();
  settingsBaseline = '';
  latest = null;
  syncing = false;
  dirty = false;
  suspended = false;
  retryDelay = 800;
  clearRetry();
}

/** Schedules a diff-and-sync pass against the latest local state. */
export function requestWorkspaceSync(data: AppData): void {
  latest = data;
  if (suspended) return;
  if (syncing) {
    dirty = true;
    return;
  }
  void flush();
}

function mergeById<T extends { id: string }>(...groups: T[][]): T[] {
  const merged = new Map<string, T>();
  for (const group of groups) {
    for (const item of group) merged.set(item.id, item);
  }
  return [...merged.values()];
}

/** Keeps the local scalar edits and unions notes/activity from both sides. */
function mergeConflict(local: Lead, server: Lead): Lead {
  const byDate = (a: { createdAt: string }, b: { createdAt: string }) =>
    b.createdAt.localeCompare(a.createdAt);
  return {
    ...server,
    ...local,
    notes: mergeById(server.notes, local.notes).sort(byDate),
    activities: mergeById(server.activities, local.activities).sort(byDate),
  };
}

async function putLead(lead: Lead, expectedUpdatedAt?: string): Promise<Lead> {
  try {
    const result = await apiRequest<{ lead: Lead }>(
      `/api/leads/${encodeURIComponent(lead.id)}`,
      {
        method: 'PUT',
        body: JSON.stringify({ lead, expectedUpdatedAt }),
      },
    );
    return result.lead;
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 409) throw error;

    const payload = error.payload as { lead?: Lead } | undefined;
    const serverLead = payload?.lead;
    if (!serverLead) throw error;

    const merged = mergeConflict(lead, serverLead);
    const forced = await apiRequest<{ lead: Lead }>(
      `/api/leads/${encodeURIComponent(lead.id)}`,
      {
        method: 'PUT',
        body: JSON.stringify({ lead: merged, force: true }),
      },
    );
    onLeadConflict?.(forced.lead);
    return forced.lead;
  }
}

async function deleteLead(id: string): Promise<void> {
  try {
    await apiRequest(`/api/leads/${encodeURIComponent(id)}`, { method: 'DELETE' });
  } catch (error) {
    // Already gone is success for a delete.
    if (!(error instanceof ApiError) || error.status !== 404) throw error;
  }
}

async function flush(): Promise<void> {
  if (syncing || suspended || !latest) return;
  const data = latest;
  const runGeneration = generation;
  syncing = true;
  dirty = false;

  try {
    const localIds = new Set(data.leads.map((lead) => lead.id));

    for (const id of [...leadBaselines.keys()]) {
      if (generation !== runGeneration) return;
      if (localIds.has(id)) continue;
      await deleteLead(id);
      leadBaselines.delete(id);
    }

    for (const lead of data.leads) {
      if (generation !== runGeneration) return;
      const baseline = leadBaselines.get(lead.id);
      const sentKey = contentKey(lead);
      if (baseline && baseline.content === sentKey) continue;

      const saved = await putLead(lead, baseline?.updatedAt);
      if (generation !== runGeneration) return;
      const savedKey = contentKey(saved);

      // Adopt the canonical record only if the user has not edited it again
      // while the request was in flight.
      const current = latest?.leads.find((item) => item.id === saved.id);
      if (current && contentKey(current) === sentKey) {
        onLeadSynced?.(saved);
      }

      leadBaselines.set(saved.id, { content: savedKey, updatedAt: saved.updatedAt });
    }

    if (generation !== runGeneration) return;
    const nextSettings = stable(data.settings);
    if (nextSettings !== settingsBaseline) {
      const result = await apiRequest<{ settings: AppSettings }>('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify(data.settings),
      });
      settingsBaseline = stable(result.settings);
    }

    retryDelay = 800;
  } catch (error) {
    console.info('[sync] workspace sync failed, retrying with backoff.', error);
    scheduleRetry();
  } finally {
    syncing = false;
    if (dirty && !suspended) {
      dirty = false;
      void flush();
    }
  }
}

/** Updates the baseline for records the server already applied (e.g. AI actions). */
export function adoptServerLeads(leads: Lead[]): void {
  for (const lead of leads) {
    leadBaselines.set(lead.id, { content: contentKey(lead), updatedAt: lead.updatedAt });
  }
}

async function waitForIdle(maxMs = 5_000): Promise<void> {
  const started = Date.now();
  while (syncing && Date.now() - started < maxMs) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

/** Clears the workspace on the server and adopts the empty result as the baseline. */
export async function resetRemoteWorkspace(): Promise<AppData | null> {
  generation += 1;
  suspended = true;
  clearRetry();
  await waitForIdle();
  try {
    const result = await apiRequest<{ data: AppData }>('/api/workspace/reset', {
      method: 'POST',
    });
    initWorkspaceSync(result.data);
    return result.data;
  } catch (error) {
    console.info('[sync] remote reset failed; continuing with local workspace data.', error);
    return null;
  } finally {
    suspended = false;
  }
}
