import type { AppData } from '@/types';

const configuredBase = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/$/, '');

/** Same-origin by default so Vite's proxy and the production Express host both work. */
export const apiBaseUrl = configuredBase;

export interface ApiHealth {
  status: 'ok' | 'degraded';
  database: 'connected' | 'disconnected';
  uptime: number;
  environment: string;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`API ${response.status}: ${text || response.statusText}`);
  }

  return (await response.json()) as T;
}

export async function fetchWorkspaceFromApi(): Promise<AppData | null> {
  try {
    const data = await request<AppData>('/api/workspace');
    if (!data || !Array.isArray(data.leads) || !Array.isArray(data.restaurants)) {
      return null;
    }
    return data;
  } catch (error) {
    console.info('[api] workspace unavailable, using local demo data.', error);
    return null;
  }
}

export async function checkApiHealth(): Promise<ApiHealth | null> {
  try {
    return await request<ApiHealth>('/health');
  } catch {
    return null;
  }
}

let syncDisabled = false;
let pendingSave: AppData | null = null;
let sending = false;

async function flushSaves(): Promise<void> {
  if (sending) return;
  sending = true;

  while (pendingSave) {
    const snapshot = pendingSave;
    pendingSave = null;
    try {
      await request<{ syncedAt: string }>('/api/workspace', {
        method: 'PUT',
        body: JSON.stringify(snapshot),
      });
    } catch (error) {
      syncDisabled = true;
      console.info('[api] background sync disabled for this session.', error);
      break;
    }
  }

  sending = false;
}

/**
 * Persists the latest workspace snapshot to the API. Calls are coalesced: only
 * the most recent snapshot is sent, and a failed sync disables retries until
 * the next page load so the demo keeps working offline.
 */
export function queueWorkspaceSync(data: AppData): void {
  if (syncDisabled) return;
  pendingSave = data;
  void flushSaves();
}

export function isApiSyncDisabled(): boolean {
  return syncDisabled;
}
