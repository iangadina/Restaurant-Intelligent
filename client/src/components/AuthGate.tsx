import type { ReactNode } from 'react';
import { Spinner } from '@/components/ui/Feedback';
import { useAuth } from '@/context/AuthContext';
import { LoginPage } from '@/pages/LoginPage';

/**
 * Blocks the app until the session check completes. When the API enforces
 * authentication, unauthenticated visitors only ever see the login screen.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const { status, authenticated } = useAuth();

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f5f6f8]">
        <div className="flex flex-col items-center gap-3 text-sm text-ink-500">
          <Spinner className="h-6 w-6" />
          Checking your session…
        </div>
      </div>
    );
  }

  if (!authenticated) return <LoginPage />;

  return <>{children}</>;
}
