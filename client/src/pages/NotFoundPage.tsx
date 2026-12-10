import { Link } from 'react-router-dom';
import { ArrowLeft, Compass, LayoutDashboard } from 'lucide-react';
import { Button } from '@/components/ui/Button';

export function NotFoundPage() {
  return (
    <div className="page-enter flex min-h-[60vh] flex-col items-center justify-center text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-3xl bg-brand-50 text-brand-600">
        <Compass className="h-7 w-7" />
      </span>
      <p className="mt-4 font-display text-4xl font-extrabold tracking-tight text-ink-950">404</p>
      <h1 className="mt-1 text-sm font-semibold text-ink-800">This page is not on the map</h1>
      <p className="mt-1 max-w-sm text-xs leading-relaxed text-ink-500">
        The page you are looking for may have moved or never existed. Head back to the dashboard or continue discovering restaurants.
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Link to="/">
          <Button variant="primary" icon={<LayoutDashboard className="h-4 w-4" />}>
            Dashboard
          </Button>
        </Link>
        <Link to="/discover">
          <Button variant="secondary" icon={<ArrowLeft className="h-4 w-4" />}>
            Discover restaurants
          </Button>
        </Link>
      </div>
    </div>
  );
}
