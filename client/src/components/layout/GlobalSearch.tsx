import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  Building2,
  Compass,
  KanbanSquare,
  MapPin,
  Search,
  Settings,
  Star,
  UsersRound,
} from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { StatusBadge } from '@/components/ui/Badge';
import { useAppData } from '@/context/AppDataContext';
import { CATEGORY_META, SCORE_TIERS } from '@/lib/constants';
import { cn, scoreTone } from '@/lib/utils';

const QUICK_LINKS = [
  { label: 'Dashboard overview', to: '/', icon: BarChart3 },
  { label: 'Discover restaurants', to: '/discover', icon: Compass },
  { label: 'Manage leads', to: '/leads', icon: UsersRound },
  { label: 'Sales pipeline', to: '/pipeline', icon: KanbanSquare },
  { label: 'Workspace settings', to: '/settings', icon: Settings },
];

export function GlobalSearch({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { leads, restaurants } = useAppData();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    const timer = window.setTimeout(() => inputRef.current?.focus(), 60);
    return () => window.clearTimeout(timer);
  }, [open]);

  const normalized = query.trim().toLowerCase();

  const matchedLeads = useMemo(() => {
    if (!normalized) return [];
    return leads
      .filter((lead) =>
        [lead.name, lead.city, lead.area, lead.category, lead.phone, lead.status]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(normalized),
      )
      .slice(0, 5);
  }, [leads, normalized]);

  const matchedRestaurants = useMemo(() => {
    if (!normalized) return [];
    return restaurants
      .filter((restaurant) =>
        [restaurant.name, restaurant.city, restaurant.area, restaurant.category, restaurant.address]
          .join(' ')
          .toLowerCase()
          .includes(normalized),
      )
      .slice(0, 5);
  }, [restaurants, normalized]);

  const highPotential = useMemo(
    () => [...leads].sort((a, b) => b.score - a.score).slice(0, 4),
    [leads],
  );

  const go = (path: string) => {
    navigate(path);
    onClose();
  };

  const firstResult = matchedLeads[0]
    ? `/leads/${matchedLeads[0].id}`
    : matchedRestaurants[0]
      ? `/discover?focus=${matchedRestaurants[0].id}`
      : null;

  return (
    <Modal open={open} onClose={onClose} title="Search workspace" size="lg" className="sm:max-h-[80vh]">
      <div className="-mt-1">
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-400" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && firstResult) go(firstResult);
            }}
            placeholder="Search by restaurant, town, category or phone…"
            className="h-12 w-full rounded-2xl border border-ink-200 bg-ink-50/50 pl-11 pr-4 text-sm text-ink-900 placeholder:text-ink-400 focus:border-brand-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand-500/10"
          />
        </div>

        <div className="mt-5 max-h-[52vh] overflow-y-auto">
          {!normalized ? (
            <div className="space-y-6">
              <div>
                <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-ink-400">
                  Jump to
                </p>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {QUICK_LINKS.map((link) => {
                    const Icon = link.icon;
                    return (
                      <button
                        key={link.to}
                        type="button"
                        onClick={() => go(link.to)}
                        className="flex items-center gap-2.5 rounded-xl border border-ink-100 bg-white px-3 py-2.5 text-left text-xs font-medium text-ink-700 transition hover:border-brand-200 hover:bg-brand-50/50"
                      >
                        <Icon className="h-4 w-4 text-ink-400" />
                        <span className="flex-1">{link.label}</span>
                        <ArrowRight className="h-3.5 w-3.5 text-ink-300" />
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-ink-400">
                  High-potential leads
                </p>
                <div className="space-y-1">
                  {highPotential.map((lead) => {
                    const tone = SCORE_TIERS[
                      scoreTone(lead.score) === 'high'
                        ? 'High Potential'
                        : scoreTone(lead.score) === 'medium'
                          ? 'Medium Potential'
                          : 'Low Potential'
                    ];
                    return (
                      <button
                        key={lead.id}
                        type="button"
                        onClick={() => go(`/leads/${lead.id}`)}
                        className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition hover:bg-ink-50"
                      >
                        <span
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-[11px] font-bold"
                          style={{ backgroundColor: `${tone.hex}18`, color: tone.hex }}
                        >
                          {lead.score}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-semibold text-ink-900">
                            {lead.name}
                          </span>
                          <span className="block text-[10px] text-ink-400">
                            {lead.category} · {lead.city}
                          </span>
                        </span>
                        <StatusBadge status={lead.status} />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : matchedLeads.length === 0 && matchedRestaurants.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-ink-200 bg-ink-50/50 px-6 py-10 text-center">
              <Search className="mx-auto h-6 w-6 text-ink-300" />
              <p className="mt-2 text-sm font-semibold text-ink-800">No results for “{query}”</p>
              <p className="mt-1 text-xs text-ink-500">
                Try a restaurant name, town, estate or category.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {matchedLeads.length > 0 ? (
                <div>
                  <p className="mb-1.5 text-[10px] font-bold uppercase tracking-widest text-ink-400">
                    Leads · {matchedLeads.length}
                  </p>
                  {matchedLeads.map((lead) => (
                    <button
                      key={lead.id}
                      type="button"
                      onClick={() => go(`/leads/${lead.id}`)}
                      className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition hover:bg-ink-50"
                    >
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-ink-100 text-ink-500">
                        <Building2 className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-semibold text-ink-900">
                          {lead.name}
                        </span>
                        <span className="block text-[10px] text-ink-400">
                          {lead.category} · {lead.area ? `${lead.area}, ` : ''}{lead.city}
                        </span>
                      </span>
                      <StatusBadge status={lead.status} />
                      <span className="hidden text-[11px] font-bold tabular-nums text-ink-500 sm:block">
                        {lead.score}
                      </span>
                    </button>
                  ))}
                </div>
              ) : null}

              {matchedRestaurants.length > 0 ? (
                <div>
                  <p className="mb-1.5 text-[10px] font-bold uppercase tracking-widest text-ink-400">
                    Discovered restaurants · {matchedRestaurants.length}
                  </p>
                  {matchedRestaurants.map((restaurant) => {
                    const meta = CATEGORY_META[restaurant.category];
                    return (
                      <button
                        key={restaurant.id}
                        type="button"
                        onClick={() => go(`/discover?focus=${restaurant.id}`)}
                        className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition hover:bg-ink-50"
                      >
                        <span
                          className={cn(
                            'flex h-8 w-8 items-center justify-center rounded-lg',
                            meta?.soft ?? 'bg-ink-100',
                            meta?.text ?? 'text-ink-500',
                          )}
                        >
                          <MapPin className="h-4 w-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-semibold text-ink-900">
                            {restaurant.name}
                          </span>
                          <span className="block text-[10px] text-ink-400">
                            {restaurant.category} · {restaurant.area}, {restaurant.city}
                          </span>
                        </span>
                        <span className="flex items-center gap-1 text-[11px] font-semibold text-ink-500">
                          <Star className="h-3 w-3 fill-brand-400 text-brand-400" />
                          {restaurant.rating.toFixed(1)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          )}
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-ink-100 pt-3 text-[10px] text-ink-400">
          <span className="flex items-center gap-3">
            <span>
              <kbd className="rounded border border-ink-200 bg-ink-50 px-1 py-0.5 font-semibold">↵</kbd> open first
            </span>
            <span>
              <kbd className="rounded border border-ink-200 bg-ink-50 px-1 py-0.5 font-semibold">esc</kbd> close
            </span>
          </span>
          <span>DEMO DATA · synced</span>
        </div>
      </div>
    </Modal>
  );
}
