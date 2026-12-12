import type { AppData } from '@/types';
import { defaultSettings } from '@/data/settings';

const STORAGE_KEY = 'restaurant-intelligence:data:v2';
const DATA_VERSION = 3;

interface StoredEnvelope {
  version: number;
  savedAt: string;
  data: AppData;
}

/**
 * Instant-render fallback before the API responds. A fresh workspace is empty:
 * real venues arrive from live discovery, and demo fixtures are opt-in on the
 * server via SEED_DEMO_DATA.
 */
export function createInitialData(): AppData {
  return {
    restaurants: [],
    leads: [],
    settings: defaultSettings,
  };
}

function isValidData(value: unknown): value is AppData {
  if (!value || typeof value !== 'object') return false;
  const data = value as Partial<AppData>;
  return Array.isArray(data.restaurants) && Array.isArray(data.leads) && Boolean(data.settings);
}

/** Strips legacy sales-team fields from any snapshot read from storage. */
function normalizeData(data: AppData): AppData {
  const rawLeads = (data.leads ?? []) as unknown as Array<Record<string, unknown>>;
  const leads = rawLeads.map((lead) => {
    const cleanLead = { ...lead };
    delete cleanLead.assignedTo;
    return cleanLead as unknown as AppData['leads'][number];
  });
  return { restaurants: data.restaurants, leads, settings: data.settings };
}

export function loadAppData(): AppData | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredEnvelope;
    if (parsed.version !== DATA_VERSION || !isValidData(parsed.data)) {
      return null;
    }
    return normalizeData({
      ...parsed.data,
      settings: {
        ...defaultSettings,
        ...parsed.data.settings,
        scoring: { ...defaultSettings.scoring, ...parsed.data.settings?.scoring },
        export: { ...defaultSettings.export, ...parsed.data.settings?.export },
      },
    });
  } catch (error) {
    console.warn('Could not read saved workspace, starting with an empty workspace.', error);
    return null;
  }
}

export function saveAppData(data: AppData): void {
  try {
    const envelope: StoredEnvelope = {
      version: DATA_VERSION,
      savedAt: new Date().toISOString(),
      data,
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(envelope));
  } catch (error) {
    console.warn('Could not persist workspace to localStorage.', error);
  }
}

export function clearAppData(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch (error) {
    console.warn('Could not clear saved workspace.', error);
  }
}

export function getStorageSummary(): { savedAt: string | null; bytes: number } {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { savedAt: null, bytes: 0 };
    const parsed = JSON.parse(raw) as StoredEnvelope;
    return { savedAt: parsed.savedAt ?? null, bytes: new Blob([raw]).size };
  } catch {
    return { savedAt: null, bytes: 0 };
  }
}
