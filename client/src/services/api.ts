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

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export const UNAUTHORIZED_EVENT = 'ri:unauthorized';

/** Shared JSON request helper. Sends session cookies and normalises errors. */
export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    const error = new ApiError(response.status, text || response.statusText);

    // Let the auth gate know the session expired (but not for login attempts).
    if (response.status === 401 && !path.startsWith('/api/auth/')) {
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
    }

    throw error;
  }

  return (await response.json()) as T;
}

export async function fetchWorkspaceFromApi(): Promise<AppData | null> {
  try {
    const data = await apiRequest<AppData>('/api/workspace');
    if (!data || !Array.isArray(data.leads) || !Array.isArray(data.restaurants)) {
      return null;
    }
    return data;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    console.info('[api] workspace unavailable, using local demo data.', error);
    return null;
  }
}

export async function checkApiHealth(): Promise<ApiHealth | null> {
  try {
    return await apiRequest<ApiHealth>('/health');
  } catch {
    return null;
  }
}

let pendingSave: AppData | null = null;
let sending = false;
let retryTimer: number | null = null;
let retryDelay = 1_000;
const MAX_RETRY_DELAY = 30_000;

function scheduleRetry(): void {
  if (retryTimer !== null) return;
  retryTimer = window.setTimeout(() => {
    retryTimer = null;
    void flushSaves();
  }, retryDelay);
  retryDelay = Math.min(retryDelay * 2, MAX_RETRY_DELAY);
}

async function flushSaves(): Promise<void> {
  if (sending || !pendingSave) return;
  sending = true;

  while (pendingSave) {
    const snapshot = pendingSave;
    pendingSave = null;

    try {
      await apiRequest<{ syncedAt: string }>('/api/workspace', {
        method: 'PUT',
        body: JSON.stringify(snapshot),
      });
      retryDelay = 1_000;
    } catch (error) {
      // A missing session is terminal until the user signs back in; the auth
      // gate already surfaced the login screen via the unauthorized event.
      if (error instanceof ApiError && error.status === 401) {
        pendingSave = null;
        break;
      }

      // Re-queue the snapshot unless a newer edit arrived while sending.
      if (!pendingSave) pendingSave = snapshot;
      console.info('[api] workspace sync failed, retrying with backoff.', error);
      scheduleRetry();
      break;
    }
  }

  sending = false;
}

/**
 * Persists the latest workspace snapshot to the API. Calls are coalesced: only
 * the most recent snapshot is sent, and failed syncs retry with exponential
 * backoff instead of disabling persistence for the rest of the session.
 */
export function queueWorkspaceSync(data: AppData): void {
  pendingSave = data;
  void flushSaves();
}

/** Drops any queued snapshot, e.g. after signing out. */
export function resetSyncQueue(): void {
  pendingSave = null;
  retryDelay = 1_000;
  if (retryTimer !== null) {
    window.clearTimeout(retryTimer);
    retryTimer = null;
  }
}

export function hasPendingSync(): boolean {
  return pendingSave !== null || sending;
}
