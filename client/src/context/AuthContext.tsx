import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  fetchSession,
  loginWithPassword,
  logoutSession,
  type SessionState,
} from '@/services/authService';
import { ApiError, UNAUTHORIZED_EVENT } from '@/services/api';
import { clearWorkspaceSync } from '@/services/workspaceSync';

type AuthStatus = 'loading' | 'ready';

interface LoginResult {
  ok: boolean;
  error?: string;
}

interface AuthContextValue {
  status: AuthStatus;
  session: SessionState | null;
  /** True when the API could not be reached, so local data remains usable. */
  offline: boolean;
  authenticated: boolean;
  authRequired: boolean;
  login: (password: string) => Promise<LoginResult>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const OFFLINE_SESSION: SessionState = {
  authenticated: true,
  authRequired: false,
  expiresAt: null,
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [session, setSession] = useState<SessionState | null>(null);
  const [offline, setOffline] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const next = await fetchSession();
      setSession(next);
      setOffline(false);
    } catch {
      // The API may simply be offline during local development. Keep the app
      // usable with the browser's cached workspace instead of locking it out.
      setSession((current) => current ?? OFFLINE_SESSION);
      setOffline(true);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    refresh().finally(() => {
      if (!cancelled) setStatus('ready');
    });

    const onUnauthorized = () => {
      setSession((current) => ({
        authenticated: false,
        authRequired: current?.authRequired ?? true,
        expiresAt: null,
      }));
      clearWorkspaceSync();
    };

    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => {
      cancelled = true;
      window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    };
  }, [refresh]);

  const login = useCallback(async (password: string): Promise<LoginResult> => {
    try {
      const next = await loginWithPassword(password);
      setSession(next);
      setOffline(false);
      return { ok: true };
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 401) return { ok: false, error: 'Incorrect password. Try again.' };
        if (error.status === 429) {
          return { ok: false, error: 'Too many attempts. Wait a few minutes and try again.' };
        }
        return { ok: false, error: 'Sign-in failed. Check the API server and try again.' };
      }
      return { ok: false, error: 'Cannot reach the API server. Check your connection.' };
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutSession();
    } catch {
      // Signing out locally is still correct if the API is unreachable.
    }
    clearWorkspaceSync();
    setSession({ authenticated: false, authRequired: true, expiresAt: null });
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      session,
      offline,
      authenticated: Boolean(session?.authenticated),
      authRequired: Boolean(session?.authRequired),
      login,
      logout,
      refresh,
    }),
    [status, session, offline, login, logout, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
