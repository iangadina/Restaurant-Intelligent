import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message?: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Restaurant Intelligence crashed', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#f5f6f8] p-6">
          <div className="w-full max-w-md rounded-3xl border border-ink-200 bg-white p-6 text-center shadow-float">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-500">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h1 className="mt-4 font-display text-xl font-extrabold text-ink-950">Something went wrong</h1>
            <p className="mt-1 text-sm leading-relaxed text-ink-500">
              The workspace hit an unexpected error. Your saved demo data is safe in LocalStorage and on the demo API.
            </p>
            {this.state.message ? (
              <p className="mt-3 rounded-xl bg-ink-50 px-3 py-2 text-left text-[10px] font-mono text-ink-500">
                {this.state.message}
              </p>
            ) : null}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-ink-950 px-4 text-sm font-semibold text-white transition hover:bg-ink-900"
            >
              <RefreshCw className="h-4 w-4" /> Reload workspace
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
