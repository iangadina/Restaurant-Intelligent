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
  readonly payload?: unknown;

  constructor(status: number, message: string, payload?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.payload = payload;
  }
}

export const UNAUTHORIZED_EVENT = 'ri:unauthorized';

function payloadMessage(payload: unknown, fallback: string): string {
  if (payload && typeof payload === 'object' && 'error' in payload) {
    const message = (payload as { error?: unknown }).error;
    if (typeof message === 'string' && message.trim()) return message;
  }
  return fallback;
}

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
    let payload: unknown;
    try {
      payload = text ? JSON.parse(text) : undefined;
    } catch {
      payload = undefined;
    }

    const error = new ApiError(
      response.status,
      payloadMessage(payload, text || response.statusText),
      payload,
    );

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
    console.info('[api] workspace unavailable, using the local workspace snapshot.', error);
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
