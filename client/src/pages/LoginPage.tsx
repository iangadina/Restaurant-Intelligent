import { useState, type FormEvent } from 'react';
import { ArrowRight, LockKeyhole, MapPin, Sparkles, TrendingUp } from 'lucide-react';
import { Logo } from '@/components/layout/Logo';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Form';
import { useAuth } from '@/context/AuthContext';

const HIGHLIGHTS = [
  { icon: MapPin, label: 'Discover venues across Kenya' },
  { icon: Sparkles, label: 'Score and qualify every lead' },
  { icon: TrendingUp, label: 'Track the pipeline in one place' },
];

export function LoginPage() {
  const { login, offline } = useAuth();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!password) {
      setError('Enter your workspace password.');
      return;
    }
    setSubmitting(true);
    setError(null);
    const result = await login(password);
    if (!result.ok) {
      setError(result.error ?? 'Sign-in failed. Try again.');
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen bg-ink-950">
      <aside className="relative hidden w-[46%] flex-col justify-between overflow-hidden p-12 lg:flex">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(70%_60%_at_20%_0%,rgba(239,130,16,0.22),transparent_65%)]" />
        <div className="pointer-events-none absolute -bottom-32 -right-24 h-96 w-96 rounded-full bg-brand-500/10 blur-3xl" />

        <div className="relative">
          <Logo />
        </div>

        <div className="relative max-w-md">
          <p className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] font-semibold text-brand-200">
            <LockKeyhole className="h-3.5 w-3.5" />
            Private single-operator workspace
          </p>
          <h1 className="font-display text-4xl font-extrabold leading-tight tracking-tight text-white">
            Find the restaurants worth your time.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-ink-300">
            One private workspace for you and your AI to discover venues, score leads,
            and keep every conversation moving.
          </p>

          <ul className="mt-8 space-y-3">
            {HIGHLIGHTS.map(({ icon: Icon, label }) => (
              <li key={label} className="flex items-center gap-3 text-sm text-ink-200">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/5 text-brand-300 ring-1 ring-white/10">
                  <Icon className="h-4 w-4" />
                </span>
                {label}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-[11px] text-ink-500">
          Restaurant Intelligence · Kenya · Demo workspace
        </p>
      </aside>

      <main className="relative flex flex-1 items-center justify-center bg-[#f5f6f8] px-5 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex justify-center lg:hidden">
            <div className="rounded-2xl bg-ink-950 px-4 py-3">
              <Logo />
            </div>
          </div>

          <div className="rounded-3xl border border-ink-200/70 bg-white p-7 shadow-card sm:p-8">
            <div className="mb-6">
              <h2 className="font-display text-2xl font-extrabold tracking-tight text-ink-950">
                Welcome back
              </h2>
              <p className="mt-1.5 text-sm text-ink-500">
                Enter the workspace password to continue.
              </p>
            </div>

            <form onSubmit={handleSubmit} data-testid="login-form" className="space-y-4">
              <Field label="Workspace password" error={error ?? undefined} required>
                <Input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  autoFocus
                  placeholder="••••••••"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  icon={<LockKeyhole className="h-4 w-4" />}
                  disabled={submitting}
                />
              </Field>

              <Button
                type="submit"
                size="lg"
                className="w-full"
                loading={submitting}
                icon={submitting ? undefined : <ArrowRight className="h-4 w-4" />}
              >
                Enter workspace
              </Button>
            </form>

            {offline ? (
              <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-700">
                The API server is unreachable. Start it to sign in with the configured password.
              </p>
            ) : null}

            <p className="mt-6 text-center text-[11px] leading-relaxed text-ink-400">
              Set <code className="rounded bg-ink-100 px-1 py-0.5 font-semibold text-ink-600">AUTH_PASSWORD</code>{' '}
              on the API server to change this password.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
