import { apiRequest } from '@/services/api';

export interface SessionState {
  authenticated: boolean;
  authRequired: boolean;
  expiresAt: string | null;
}

export function fetchSession(): Promise<SessionState> {
  return apiRequest<SessionState>('/api/auth/session');
}

export function loginWithPassword(password: string): Promise<SessionState> {
  return apiRequest<SessionState>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
}

export function logoutSession(): Promise<{ authenticated: boolean }> {
  return apiRequest<{ authenticated: boolean }>('/api/auth/logout', { method: 'POST' });
}
