import { Globe, Mail, MapPin, Phone, Star, UserPlus, ArrowUpRight, Check } from 'lucide-react';
import type { Lead, Restaurant } from '@/types';
import { RestaurantAvatar } from '@/components/restaurants/RestaurantAvatar';
import { StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Form';
import { formatNumber } from '@/lib/utils';
import { cn } from '@/lib/utils';

export function RestaurantCard({
  restaurant,
  lead,
  selected = false,
  onToggleSelect,
  onAdd,
  onView,
  className,
}: {
  restaurant: Restaurant;
  lead?: Lead;
  selected?: boolean;
  onToggleSelect?: (checked: boolean) => void;
  onAdd: () => void;
  onView: () => void;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'group flex flex-col rounded-2xl border bg-white p-4 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-ink-300 hover:shadow-float',
        selected ? 'border-brand-400 ring-2 ring-brand-500/15' : 'border-ink-200/70',
        className,
      )}
    >
      <div className="flex items-start gap-3">
        {onToggleSelect ? (
          <span className="mt-1 shrink-0" onClick={(event) => event.stopPropagation()}>
            <Checkbox checked={selected} onChange={onToggleSelect} />
          </span>
        ) : null}
        <RestaurantAvatar category={restaurant.category} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <button
              type="button"
              onClick={onView}
              className="min-w-0 text-left font-display text-sm font-bold leading-snug text-ink-950 transition hover:text-brand-700"
            >
              <span className="line-clamp-1">{restaurant.name}</span>
            </button>
            <span className="flex shrink-0 items-center gap-0.5 rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-700">
              <Star className="h-2.5 w-2.5 fill-amber-500 text-amber-500" />
              {restaurant.rating.toFixed(1)}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] font-medium text-ink-500">
            {restaurant.category} · {formatNumber(restaurant.reviewCount)} reviews
          </p>
          <p className="mt-1 flex items-center gap-1 text-[10px] text-ink-400">
            <MapPin className="h-3 w-3 shrink-0" />
            <span className="truncate">
              {restaurant.area || 'Area unknown'}, {restaurant.city}
            </span>
          </p>
          {restaurant.chain || !restaurant.phone && !restaurant.website && !restaurant.email || restaurant.reviewCount < 5 ? (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {restaurant.chain ? (
                <span className="rounded bg-violet-50 px-1.5 py-0.5 text-[9px] font-bold text-violet-700">
                  Chain · {restaurant.brand}
                </span>
              ) : null}
              {!restaurant.phone && !restaurant.website && !restaurant.email ? (
                <span className="rounded bg-rose-50 px-1.5 py-0.5 text-[9px] font-bold text-rose-700">
                  No contact
                </span>
              ) : null}
              {restaurant.reviewCount < 5 ? (
                <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold text-amber-700">
                  Low signal
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-ink-50/70 px-2.5 py-1.5 text-[10px] text-ink-500">
        <span
          className={cn(
            'flex items-center gap-1',
            restaurant.phone ? 'text-emerald-600' : 'text-ink-300',
          )}
          title={restaurant.phone ?? 'No phone'}
        >
          <Phone className="h-3 w-3" />
          {restaurant.phone ? 'Phone' : 'No phone'}
        </span>
        <span className="h-2.5 w-px bg-ink-200" />
        <span
          className={cn(
            'flex items-center gap-1',
            restaurant.website ? 'text-emerald-600' : 'text-ink-300',
          )}
          title={restaurant.website ?? 'No website'}
        >
          <Globe className="h-3 w-3" />
          {restaurant.website ? 'Website' : 'No site'}
        </span>
        <span className="h-2.5 w-px bg-ink-200" />
        <span
          className={cn(
            'flex items-center gap-1',
            restaurant.email ? 'text-emerald-600' : 'text-ink-300',
          )}
          title={restaurant.email ?? 'No email'}
        >
          <Mail className="h-3 w-3" />
          {restaurant.email ? 'Email' : 'No email'}
        </span>
        <span className="ml-auto rounded bg-white px-1.5 py-0.5 text-[9px] font-bold text-ink-400 ring-1 ring-ink-100">
          {restaurant.isDemo ? 'DEMO' : restaurant.source === 'serpapi' ? 'SERPAPI' : 'LIVE'}
        </span>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-ink-100 pt-3">
        {lead ? (
          <div className="flex min-w-0 items-center gap-2">
            <StatusBadge status={lead.status} />
            <span className="text-[10px] font-bold tabular-nums text-ink-500">{lead.score}</span>
          </div>
        ) : (
          <span className="text-[10px] font-medium text-ink-400">Not in your CRM</span>
        )}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onView}
            className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold text-ink-500 transition hover:bg-ink-100 hover:text-ink-900"
          >
            Details
            <ArrowUpRight className="h-3 w-3" />
          </button>
          {lead ? (
            <span className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-50 px-2.5 text-[11px] font-semibold text-emerald-700">
              <Check className="h-3 w-3" />
              In CRM
            </span>
          ) : (
            <Button size="sm" variant="primary" icon={<UserPlus className="h-3.5 w-3.5" />} onClick={onAdd}>
              Add lead
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
