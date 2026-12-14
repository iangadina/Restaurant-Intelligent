import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  Download,
  Filter,
  Globe,
  LayoutGrid,
  List,
  Map as MapIcon,
  MapPin,
  Phone,
  Radar,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  Store,
  Tag,
  UserPlus,
  Check,
  Info,
  ArrowUpRight,
} from 'lucide-react';
import type {
  DiscoveryFilters,
  DiscoveryResult,
  DiscoverySweep,
  LeadStatus,
  Restaurant,
  RestaurantCategory,
  City,
} from '@/types';
import { CITIES, LEAD_STATUSES, RESTAURANT_CATEGORIES } from '@/types';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Checkbox, Field, Input, Select } from '@/components/ui/Form';
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { EmptyState, LoadingBlock, NoResults, Spinner } from '@/components/ui/Feedback';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { RestaurantCard } from '@/components/restaurants/RestaurantCard';
import { RestaurantAvatar } from '@/components/restaurants/RestaurantAvatar';
import { RestaurantDetailModal } from '@/components/restaurants/RestaurantDetailModal';
import { RestaurantMap } from '@/components/restaurants/RestaurantMap';
import { useAppData } from '@/context/AppDataContext';
import { useToast } from '@/context/ToastContext';
import { restaurantDiscoveryService, fetchDiscoveryStatus } from '@/services/restaurantDiscoveryService';
import { startDiscoverySweep, fetchDiscoverySweep } from '@/services/googlePlacesService';
import { exportRestaurantsCsv } from '@/services/csvService';
import { CITY_COORDS, KENYA_CENTER, STATUS_META } from '@/lib/constants';
import { cn, formatNumber, formatRelative } from '@/lib/utils';

type ViewMode = 'grid' | 'list' | 'map';
type StatusFilter = 'All' | 'Not in CRM' | LeadStatus;

interface FilterState {
  query: string;
  city: City | 'All';
  category: RestaurantCategory | 'All';
  minRating: number;
  minReviews: number;
  hasPhone: boolean;
  hasContact: boolean;
  hideChains: boolean;
  website: 'any' | 'has' | 'none';
  email: 'any' | 'has' | 'none';
}

export function DiscoveryPage() {
  const {
    leads,
    settings,
    addRestaurantToLeads,
    addRestaurantsToLeads,
    getLeadForRestaurant,
    updateLead,
  } = useAppData();
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const focusId = searchParams.get('focus');

  const initialFilters: FilterState = {
    query: '',
    city: settings.defaultCity,
    category: 'All',
    minRating: 0,
    minReviews: 0,
    hasPhone: false,
    hasContact: false,
    hideChains: false,
    website: 'any',
    email: 'any',
  };

  const [filters, setFilters] = useState<FilterState>(initialFilters);
  const [result, setResult] = useState<DiscoveryResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [liveAvailable, setLiveAvailable] = useState<boolean | null>(null);
  const [view, setView] = useState<ViewMode>('grid');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [sort, setSort] = useState<'rating' | 'reviews' | 'newest' | 'name'>('rating');
  const [selectedId, setSelectedId] = useState<string | undefined>();
  const [detail, setDetail] = useState<Restaurant | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [autoQualifyOpen, setAutoQualifyOpen] = useState(false);
  const runId = useRef(0);
  const hasRun = useRef(false);
  const listRef = useRef<HTMLDivElement>(null);

  const [sweep, setSweep] = useState<DiscoverySweep | null>(null);
  const [sweepStarting, setSweepStarting] = useState(false);
  const [sweepConfirmOpen, setSweepConfirmOpen] = useState(false);
  const [sweepAvailable, setSweepAvailable] = useState(false);

  const runDiscovery = useCallback(async (next: FilterState, refresh = false) => {
    const currentRun = ++runId.current;
    setLoading(true);
    setError(null);
    try {
      const discoveryFilters: DiscoveryFilters = {
        query: next.query,
        city: next.city,
        category: next.category,
        minRating: next.minRating,
        minReviews: next.minReviews,
        hasPhone: next.hasPhone,
        hasContact: next.hasContact,
        hideChains: next.hideChains,
        hasWebsite: next.website === 'has',
        missingWebsite: next.website === 'none',
        hasEmail: next.email === 'has',
        missingEmail: next.email === 'none',
        refresh,
      };
      const nextResult = await restaurantDiscoveryService.search(discoveryFilters);
      if (currentRun !== runId.current) return;
      setResult(nextResult);
      setSelectedIds((current) =>
        current.filter((id) => nextResult.restaurants.some((restaurant) => restaurant.id === id)),
      );
      setSelectedId((current) => {
        if (current && nextResult.restaurants.some((restaurant) => restaurant.id === current)) return current;
        return undefined;
      });
      hasRun.current = true;
    } catch (discoveryError) {
      if (currentRun !== runId.current) return;
      setError(discoveryError instanceof Error ? discoveryError.message : 'Discovery failed. Please try again.');
    } finally {
      if (currentRun === runId.current) setLoading(false);
    }
  }, []);

  const defaultSweepCity: City = filters.city === 'All' ? settings.defaultCity : filters.city;

  const startSweep = useCallback(async () => {
    setSweepConfirmOpen(false);
    setSweepStarting(true);
    try {
      const job = await startDiscoverySweep(defaultSweepCity);
      setSweep(job);
      toast.info(
        'Full city sweep started',
        `${job.city}: ${job.totalSteps} area, category and chain checks running in the background.`,
      );
    } catch (sweepError) {
      toast.error(
        'Sweep could not start',
        sweepError instanceof Error ? sweepError.message : 'Please try again.',
      );
    } finally {
      setSweepStarting(false);
    }
  }, [defaultSweepCity, toast]);

  // Poll the running sweep and refresh stored venues when it finishes.
  useEffect(() => {
    if (!sweep || sweep.status !== 'running') return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const next = await fetchDiscoverySweep(sweep.id);
        if (cancelled) return;
        setSweep(next);
        if (next.status === 'done') {
          toast.success(
            'City sweep finished',
            `${next.uniqueVenues} venues checked · ${next.newCount ?? 0} new · ${next.existingCount ?? 0} already known.`,
          );
          void runDiscovery(filters);
        } else if (next.status === 'error') {
          toast.error('City sweep failed', next.error ?? 'Try again shortly.');
        }
      } catch {
        // Keep the last known state; the next poll retries.
      }
    }, 1500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sweep?.id, sweep?.status, sweep?.completedSteps]);
  useEffect(() => {
    void runDiscovery(initialFilters);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ask the API whether live Google Places credentials are configured.
  useEffect(() => {
    let cancelled = false;
    fetchDiscoveryStatus().then((status) => {
      if (!cancelled) {
        setLiveAvailable(status?.live ?? false);
        setSweepAvailable(Boolean(status?.sweep));
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Re-run when structured filters change (not the free-text query).
  useEffect(() => {
    if (!hasRun.current) return;
    const timer = window.setTimeout(() => {
      void runDiscovery(filters);
    }, 450);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    filters.city,
    filters.category,
    filters.minRating,
    filters.minReviews,
    filters.hasPhone,
    filters.hasContact,
    filters.hideChains,
    filters.website,
    filters.email,
  ]);

  // Deep link from global search or dashboard.
  useEffect(() => {
    if (!focusId || !result) return;
    const restaurant = result.restaurants.find((item) => item.id === focusId);
    if (restaurant) {
      setSelectedId(restaurant.id);
      setDetail(restaurant);
    } else {
      const allFilters = { ...filters, city: 'All' as const, category: 'All' as const, minRating: 0 };
      setFilters(allFilters);
      void runDiscovery(allFilters);
    }
    setSearchParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId, result]);

  useEffect(() => {
    if (!selectedId || view !== 'map') return;
    const element = listRef.current?.querySelector(`[data-restaurant-id="${selectedId}"]`);
    element?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [selectedId, view]);

  const displayed = useMemo(() => {
    const items = (result?.restaurants ?? []).filter((restaurant) => {
      if (statusFilter === 'All') return true;
      const lead = getLeadForRestaurant(restaurant.id);
      if (statusFilter === 'Not in CRM') return !lead;
      return lead?.status === statusFilter;
    });
    return [...items].sort((a, b) => {
      if (sort === 'rating') return b.rating - a.rating || b.reviewCount - a.reviewCount;
      if (sort === 'reviews') return b.reviewCount - a.reviewCount;
      if (sort === 'newest') return new Date(b.discoveredAt).getTime() - new Date(a.discoveredAt).getTime();
      return a.name.localeCompare(b.name);
    });
  }, [result, statusFilter, sort, getLeadForRestaurant]);

  const selectedRestaurants = displayed.filter((restaurant) =>
    selectedIds.includes(restaurant.id),
  );
  const autoQualifyCandidates = displayed.filter((restaurant) => {
    if (getLeadForRestaurant(restaurant.id)) return false;
    if (restaurant.chain) return false;
    if (restaurant.rating < 4) return false;
    if (restaurant.reviewCount < 20) return false;
    return Boolean(restaurant.phone || restaurant.website || restaurant.email);
  });

  const selected = displayed.find((restaurant) => restaurant.id === selectedId) ?? null;
  const mapCenter = filters.city === 'All' ? KENYA_CENTER : CITY_COORDS[filters.city];
  const isLive = result ? !result.meta.isDemo : Boolean(liveAvailable);
  const liveProviderLabel =
    result?.meta.provider === 'serpapi'
      ? 'SerpAPI'
      : result?.meta.provider === 'google'
        ? 'Google Places'
        : 'Live discovery';
  const activeFilterCount = [
    filters.city !== 'All',
    filters.category !== 'All',
    filters.minRating > 0,
    filters.minReviews > 0,
    filters.hasPhone,
    filters.hasContact,
    filters.hideChains,
    filters.website !== 'any',
    filters.email !== 'any',
    statusFilter !== 'All',
  ].filter(Boolean).length;

  const update = <K extends keyof FilterState>(key: K, value: FilterState[K]) => {
    setFilters((current) => ({ ...current, [key]: value }));
  };

  const clearFilters = () => {
    const cleared: FilterState = {
      query: '',
      city: 'All',
      category: 'All',
      minRating: 0,
      minReviews: 0,
      hasPhone: false,
      hasContact: false,
      hideChains: false,
      website: 'any',
      email: 'any',
    };
    setFilters(cleared);
    setStatusFilter('All');
    setSelectedIds([]);
    void runDiscovery(cleared);
  };

  const handleAdd = (restaurant: Restaurant) => {
    const added = addRestaurantToLeads(restaurant);
    if (added.existed) {
      toast.info('Already in CRM', `${restaurant.name} is already a lead.`);
    } else {
      toast.success('Lead added', `${restaurant.name} was added to your pipeline.`);
    }
  };

  const toggleSelect = (id: string, checked: boolean) => {
    setSelectedIds((current) =>
      checked ? Array.from(new Set([...current, id])) : current.filter((item) => item !== id),
    );
  };

  const toggleSelectAll = (checked: boolean) => {
    setSelectedIds(checked ? displayed.map((restaurant) => restaurant.id) : []);
  };

  const handleAddSelected = () => {
    if (selectedRestaurants.length === 0) return;
    const result = addRestaurantsToLeads(selectedRestaurants);
    toast.success(
      result.added > 0 ? 'Leads added' : 'Already in CRM',
      `${result.added} added${result.skipped > 0 ? ` · ${result.skipped} already in your pipeline` : ''}.`,
    );
    setSelectedIds([]);
  };

  const handleAutoQualify = () => {
    const result = addRestaurantsToLeads(autoQualifyCandidates);
    toast.success(
      result.added > 0 ? 'Qualified leads added' : 'No new qualified venues',
      result.added > 0
        ? `${result.added} venue${result.added === 1 ? '' : 's'} met the 4.0★, 20+ review and contactable bar${
            result.skipped > 0 ? ` · ${result.skipped} skipped` : ''
          }.`
        : 'Every qualifying venue in this view is already in the CRM.',
    );
    setAutoQualifyOpen(false);
  };

  const handleExport = () => {
    if (displayed.length === 0) {
      toast.error('Nothing to export', 'Run a discovery search first.');
      return;
    }
    exportRestaurantsCsv(displayed);
    toast.success('Results exported', `${displayed.length} restaurants downloaded as CSV.`);
  };

  const handleView = (restaurant: Restaurant) => {
    setSelectedId(restaurant.id);
    setDetail(restaurant);
  };

  return (
    <div className="page-enter space-y-5">
      <PageHeader
        title="Discover restaurants"
        subtitle="Search the Kenyan market by name, city, estate or category, then add high-potential venues to your pipeline."
        actions={
          <>
            <Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={handleExport}>
              Export results
            </Button>
            <Button
              variant="primary"
              icon={<Sparkles className="h-4 w-4" />}
              loading={loading}
              onClick={() => void runDiscovery(filters, true)}
            >
              Run discovery
            </Button>
          </>
        }
      />

      <div className="flex flex-col gap-2 rounded-2xl border border-ink-200 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
            <Info className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs font-semibold text-ink-900">
              {isLive ? 'Live discovery enabled' : 'Simulated discovery · DEMO DATA'}
            </p>
            <p className="mt-0.5 text-[11px] text-ink-500">
              {result?.meta.note
                ? result.meta.note
                : isLive
                  ? 'Results are proxied through your API server. API keys are never exposed in the browser.'
                  : 'Fictional venues generated for this prototype. Set GOOGLE_PLACES_API_KEY or SERPAPI_API_KEY on the API server for live results.'}
            </p>
          </div>
        </div>
        <Badge tone={isLive ? 'success' : 'brand'} className="shrink-0">
          {isLive ? liveProviderLabel : 'Demo data'}
        </Badge>
      </div>

      {result && !loading && !result.meta.isDemo && result.meta.stored ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-ink-200 bg-ink-50/60 px-4 py-2.5 text-[11px] text-ink-600">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-400" />
          <p>
            <span className="font-semibold">Showing stored venues.</span> Filters reuse results from
            earlier searches without spending another SerpAPI request. Press{' '}
            <span className="font-semibold">Search</span> to check for new venues.
          </p>
        </div>
      ) : null}

      {result && !loading && !result.meta.isDemo && typeof result.meta.newCount === 'number' ? (
        <div
          className={cn(
            'flex items-start gap-2.5 rounded-xl border px-4 py-2.5 text-[11px]',
            result.meta.newCount > 0
              ? 'border-emerald-200 bg-emerald-50/60 text-emerald-800'
              : 'border-ink-200 bg-ink-50/60 text-ink-600',
          )}
        >
          <Check
            className={cn(
              'mt-0.5 h-3.5 w-3.5 shrink-0',
              result.meta.newCount > 0 ? 'text-emerald-600' : 'text-ink-400',
            )}
          />
          <p>
            {result.meta.newCount > 0 ? (
              <>
                <span className="font-semibold">
                  {result.meta.newCount} new venue{result.meta.newCount === 1 ? '' : 's'}
                </span>{' '}
                stored from this search. {formatNumber(result.meta.existingCount ?? 0)} were already known.
              </>
            ) : (
              <>
                <span className="font-semibold">No new venues.</span> All{' '}
                {formatNumber(result.meta.existingCount ?? 0)} results are already stored from earlier
                searches.
              </>
            )}
          </p>
        </div>
      ) : null}

      <Card className="p-4 sm:p-5">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void runDiscovery(filters, true);
          }}
          className="space-y-3"
        >
          <div className="grid gap-2.5 lg:grid-cols-[1fr_150px_170px_auto]">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
              <input
                value={filters.query}
                onChange={(event) => update('query', event.target.value)}
                placeholder="Restaurant name, town, estate or keyword…"
                className="h-10 w-full rounded-xl border border-ink-200 bg-white pl-10 pr-3.5 text-sm text-ink-900 placeholder:text-ink-400 shadow-sm transition focus:border-brand-400 focus:outline-none focus:ring-4 focus:ring-brand-500/10"
              />
            </div>
            <Select
              value={filters.city}
              onChange={(event) => update('city', event.target.value as FilterState['city'])}
              aria-label="City"
            >
              <option value="All">All Kenya</option>
              {CITIES.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </Select>
            <Select
              value={filters.category}
              onChange={(event) => update('category', event.target.value as FilterState['category'])}
              aria-label="Category"
            >
              <option value="All">All categories</option>
              {RESTAURANT_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </Select>
            <Button type="submit" variant="primary" loading={loading} icon={<Search className="h-4 w-4" />}>
              Search
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 border-t border-ink-100 pt-3">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-3.5 w-3.5 text-ink-400" />
              <span className="text-[10px] font-bold uppercase tracking-widest text-ink-400">Filters</span>
            </div>
            <label className="flex items-center gap-1.5 text-[11px] text-ink-600">
              Min rating
              <select
                value={filters.minRating}
                onChange={(event) => update('minRating', Number(event.target.value))}
                className="rounded-lg border border-ink-200 bg-white px-2 py-1 text-[11px] font-medium text-ink-700 focus:border-brand-400 focus:outline-none"
              >
                <option value={0}>Any</option>
                <option value={3}>3.0+</option>
                <option value={4}>4.0+</option>
                <option value={4.5}>4.5+</option>
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-[11px] text-ink-600">
              Min reviews
              <select
                value={filters.minReviews}
                onChange={(event) => update('minReviews', Number(event.target.value))}
                className="rounded-lg border border-ink-200 bg-white px-2 py-1 text-[11px] font-medium text-ink-700 focus:border-brand-400 focus:outline-none"
              >
                <option value={0}>Any</option>
                <option value={5}>5+</option>
                <option value={20}>20+</option>
                <option value={50}>50+</option>
                <option value={100}>100+</option>
              </select>
            </label>
            <Checkbox
              checked={filters.hasPhone}
              onChange={(checked) => update('hasPhone', checked)}
              label={<span className="text-[11px]">Has phone</span>}
            />
            <Checkbox
              checked={filters.hasContact}
              onChange={(checked) => update('hasContact', checked)}
              label={<span className="text-[11px]">Contactable only</span>}
            />
            <Checkbox
              checked={filters.hideChains}
              onChange={(checked) => update('hideChains', checked)}
              label={<span className="text-[11px]">Hide chains</span>}
            />
            <label className="flex items-center gap-1.5 text-[11px] text-ink-600">
              Website
              <select
                value={filters.website}
                onChange={(event) => update('website', event.target.value as FilterState['website'])}
                className="rounded-lg border border-ink-200 bg-white px-2 py-1 text-[11px] font-medium text-ink-700 focus:border-brand-400 focus:outline-none"
              >
                <option value="any">Any</option>
                <option value="has">Has website</option>
                <option value="none">No website</option>
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-[11px] text-ink-600">
              Email
              <select
                value={filters.email}
                onChange={(event) => update('email', event.target.value as FilterState['email'])}
                className="rounded-lg border border-ink-200 bg-white px-2 py-1 text-[11px] font-medium text-ink-700 focus:border-brand-400 focus:outline-none"
              >
                <option value="any">Any</option>
                <option value="has">Has email</option>
                <option value="none">No email</option>
              </select>
            </label>
            <span className="hidden h-3 w-px bg-ink-200 sm:block" />
            <label className="flex items-center gap-1.5 text-[11px] text-ink-600">
              Lead status
              <select
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
                className="rounded-lg border border-ink-200 bg-white px-2 py-1 text-[11px] font-medium text-ink-700 focus:border-brand-400 focus:outline-none"
              >
                <option value="All">All</option>
                <option value="Not in CRM">Not in CRM</option>
                {LEAD_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={clearFilters}
              className="ml-auto flex items-center gap-1 text-[11px] font-semibold text-ink-500 transition hover:text-brand-700"
            >
              <RotateCcw className="h-3 w-3" /> Reset filters
              {activeFilterCount > 0 ? (
                <span className="rounded-full bg-brand-100 px-1.5 py-0.5 text-[9px] font-bold text-brand-700">
                  {activeFilterCount}
                </span>
              ) : null}
            </button>
          </div>
        </form>
      </Card>

      {sweepAvailable ? (
        <Card className="p-4 sm:p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <Radar className="h-4 w-4" />
            </span>
            <div>
              <p className="text-sm font-semibold text-ink-900">
                Near-complete {defaultSweepCity} coverage
              </p>
              <p className="mt-0.5 max-w-2xl text-[11px] leading-relaxed text-ink-500">
                A single city search only sees Google&apos;s top ~100 ranked venues. The full sweep
                checks each {defaultSweepCity} neighbourhood, then sweeps cafés, fast food, pizza,
                chicken, bars and bakeries plus known chains such as Chicken Inn and Java House.
                Everything found is merged and stored.
              </p>
            </div>
          </div>
          <Button
            variant="secondary"
            icon={<Radar className="h-4 w-4" />}
            loading={sweepStarting || sweep?.status === 'running'}
            onClick={() => setSweepConfirmOpen(true)}
            className="shrink-0"
          >
            {sweep?.status === 'running' ? 'Sweeping…' : 'Run full city sweep'}
          </Button>
        </div>

        {sweep ? (
          <div className="mt-4 space-y-2.5 rounded-xl border border-ink-200 bg-ink-50/50 px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <p className="font-semibold text-ink-800">
                {sweep.status === 'running'
                  ? `${sweep.current} · ${sweep.completedSteps} / ${sweep.totalSteps} checks`
                  : sweep.status === 'done'
                    ? `${sweep.city} sweep finished`
                    : `${sweep.city} sweep failed`}
              </p>
              <p className="text-ink-500">
                {sweep.uniqueVenues} unique venue{sweep.uniqueVenues === 1 ? '' : 's'} found
              </p>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-ink-200">
              <div
                className={cn(
                  'h-full rounded-full transition-all',
                  sweep.status === 'error' ? 'bg-rose-500' : 'bg-brand-500',
                )}
                style={{
                  width: `${Math.max(4, Math.round((sweep.completedSteps / Math.max(1, sweep.totalSteps)) * 100))}%`,
                }}
              />
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-ink-500">
              <span className="flex items-center gap-1">
                <Building2 className="h-3 w-3" /> {sweep.areasCovered} areas
              </span>
              <span className="flex items-center gap-1">
                <Tag className="h-3 w-3" /> {sweep.categoriesChecked} categories
              </span>
              <span className="flex items-center gap-1">
                <Store className="h-3 w-3" /> {sweep.brandsChecked} chains
              </span>
              {sweep.status === 'done' ? (
                <span className="flex items-center gap-1 font-semibold text-emerald-700">
                  <Check className="h-3 w-3" /> {sweep.newCount ?? 0} new ·{' '}
                  {sweep.existingCount ?? 0} already known
                </span>
              ) : null}
              {sweep.status === 'error' && sweep.error ? (
                <span className="text-rose-600">{sweep.error}</span>
              ) : null}
            </div>
            {sweep.warnings.length > 0 && sweep.status === 'done' ? (
              <p className="text-[10px] text-ink-400">
                {sweep.warnings.length} check{sweep.warnings.length === 1 ? '' : 's'} skipped (rate
                limit or no results).
              </p>
            ) : null}
          </div>
        ) : null}
        </Card>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-xs font-semibold text-ink-800">
            {loading ? 'Searching…' : `${displayed.length} venue${displayed.length === 1 ? '' : 's'} found`}
          </p>
          {result && !loading ? (
            <>
              <span className="text-[10px] text-ink-400">
                · {result.meta.provider === 'mock' ? 'simulated' : 'live'} ·{' '}
                {result.meta.stored ? 'stored' : `${result.meta.durationMs}ms`}
              </span>
              {result.meta.isDemo ? (
                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[9px] font-bold text-amber-700 ring-1 ring-inset ring-amber-200">
                  DEMO DATA
                </span>
              ) : null}
            </>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <Select
            value={sort}
            onChange={(event) => setSort(event.target.value as typeof sort)}
            className="h-8 w-[140px] text-xs"
            aria-label="Sort results"
          >
            <option value="rating">Top rated</option>
            <option value="reviews">Most reviewed</option>
            <option value="newest">Newest</option>
            <option value="name">Name A–Z</option>
          </Select>
          <div className="flex rounded-xl border border-ink-200 bg-white p-0.5 shadow-sm">
            {(
              [
                ['grid', LayoutGrid, 'Cards'],
                ['list', List, 'List'],
                ['map', MapIcon, 'Map'],
              ] as const
            ).map(([mode, Icon, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setView(mode)}
                className={cn(
                  'flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition',
                  view === mode ? 'bg-ink-950 text-white shadow-sm' : 'text-ink-500 hover:bg-ink-50',
                )}
                aria-pressed={view === mode}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-2 rounded-xl border border-ink-200 bg-white px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3 text-[10px] text-ink-500">
          <span>
            <span className="font-semibold text-ink-800">{displayed.length}</span> shown
          </span>
          <span className="flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            {displayed.filter((item) => item.phone || item.website || item.email).length} contactable
          </span>
          <span className="flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-violet-500" />
            {displayed.filter((item) => item.chain).length} chain branches
          </span>
          <span className="flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
            {displayed.filter((item) => item.reviewCount < 20).length} low-signal
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {selectedIds.length > 0 ? (
            <>
              <span className="text-[10px] font-bold text-brand-800">
                {selectedIds.length} selected
              </span>
              <Button size="sm" variant="primary" onClick={handleAddSelected}>
                Add selected
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setSelectedIds([])}>
                Clear
              </Button>
            </>
          ) : (
            <Button
              size="sm"
              variant="secondary"
              icon={<Sparkles className="h-3.5 w-3.5" />}
              disabled={loading || autoQualifyCandidates.length === 0}
              onClick={() => setAutoQualifyOpen(true)}
            >
              Auto-qualify {autoQualifyCandidates.length}
            </Button>
          )}
        </div>
      </div>

      {error ? (
        <EmptyState
          icon={<Info className="h-5 w-5" />}
          title="Discovery could not complete"
          description={error}
          action={
            <Button size="sm" variant="secondary" onClick={() => void runDiscovery(filters)}>
              Try again
            </Button>
          }
        />
      ) : loading ? (
        view === 'map' ? (
          <div className="grid min-h-[560px] grid-cols-1 gap-3 lg:grid-cols-[360px_1fr]">
            <Card className="p-4">
              <LoadingBlock label="Searching demo restaurants…" />
            </Card>
            <Card className="flex items-center justify-center">
              <Spinner className="h-7 w-7" />
            </Card>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <Card key={index} className="p-4">
                <div className="flex animate-pulse gap-3">
                  <div className="h-14 w-14 rounded-2xl bg-ink-100" />
                  <div className="flex-1 space-y-2 py-1">
                    <div className="h-3 w-2/3 rounded bg-ink-100" />
                    <div className="h-2.5 w-1/2 rounded bg-ink-100" />
                    <div className="h-2.5 w-1/3 rounded bg-ink-100" />
                  </div>
                </div>
                <div className="mt-4 h-8 rounded-lg bg-ink-100" />
                <div className="mt-3 h-8 rounded-lg bg-ink-100" />
              </Card>
            ))}
          </div>
        )
      ) : displayed.length === 0 ? (
        <NoResults query={filters.query} onClear={clearFilters} />
      ) : view === 'map' ? (
        <div className="grid min-h-[600px] grid-cols-1 gap-3 lg:h-[calc(100vh-260px)] lg:grid-cols-[380px_1fr]">
          <Card className="flex max-h-[600px] flex-col overflow-hidden lg:max-h-none">
            <div className="border-b border-ink-100 px-4 py-3">
              <p className="text-xs font-bold text-ink-900">Map results</p>
              <p className="text-[10px] text-ink-400">
                {displayed.length} venues · click a marker to sync
              </p>
            </div>
            <div ref={listRef} className="flex-1 space-y-1 overflow-y-auto p-2">
              {displayed.map((restaurant) => {
                const lead = getLeadForRestaurant(restaurant.id);
                return (
                  <button
                    key={restaurant.id}
                    type="button"
                    data-restaurant-id={restaurant.id}
                    onClick={() => setSelectedId(restaurant.id)}
                    className={cn(
                      'flex w-full items-start gap-2.5 rounded-xl border p-2.5 text-left transition',
                      selectedId === restaurant.id
                        ? 'border-brand-300 bg-brand-50/60'
                        : 'border-transparent hover:bg-ink-50',
                    )}
                  >
                    <RestaurantAvatar category={restaurant.category} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[11px] font-semibold text-ink-900">
                        {restaurant.name}
                      </span>
                      <span className="mt-0.5 block truncate text-[10px] text-ink-400">
                        {restaurant.area || 'Area unknown'}, {restaurant.city}
                      </span>
                      <span className="mt-1 flex items-center gap-2">
                        <span className="flex items-center gap-0.5 text-[10px] font-semibold text-ink-600">
                          <Star className="h-2.5 w-2.5 fill-brand-400 text-brand-400" />
                          {restaurant.rating.toFixed(1)}
                        </span>
                        {lead ? <StatusBadge status={lead.status} /> : null}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </Card>
          <Card className="relative min-h-[420px] overflow-hidden p-0">
            <RestaurantMap
              restaurants={displayed}
              leads={leads}
              selectedId={selectedId}
              onSelect={(restaurant) => setSelectedId(restaurant.id)}
              onView={handleView}
              center={mapCenter}
              zoom={'zoom' in mapCenter ? mapCenter.zoom : 6}
              fitKey={`${filters.city}-${filters.category}-${filters.minRating}-${displayed.length}`}
            />
            {selected ? (
              <div className="pointer-events-none absolute bottom-4 left-4 right-4 z-[400] flex justify-center sm:justify-start">
                <div className="pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl border border-ink-200 bg-white/95 p-3 shadow-float backdrop-blur">
                  <RestaurantAvatar category={selected.category} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-ink-950">{selected.name}</p>
                    <p className="truncate text-[10px] text-ink-500">
                      {selected.area}, {selected.city} · {selected.rating.toFixed(1)} ★
                    </p>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => handleView(selected)}>
                    Details
                  </Button>
                  {!getLeadForRestaurant(selected.id) ? (
                    <Button size="sm" variant="primary" onClick={() => handleAdd(selected)}>
                      Add lead
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => navigate(`/leads/${getLeadForRestaurant(selected.id)?.id}`)}
                    >
                      Open lead
                    </Button>
                  )}
                </div>
              </div>
            ) : null}
          </Card>
        </div>
      ) : view === 'grid' ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {displayed.map((restaurant) => (
            <RestaurantCard
              key={restaurant.id}
              restaurant={restaurant}
              lead={getLeadForRestaurant(restaurant.id)}
              selected={selectedIds.includes(restaurant.id)}
              onToggleSelect={(checked) => toggleSelect(restaurant.id, checked)}
              onAdd={() => handleAdd(restaurant)}
              onView={() => handleView(restaurant)}
            />
          ))}
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="hidden grid-cols-[28px_1.6fr_1fr_0.8fr_0.9fr_auto] gap-3 border-b border-ink-100 bg-ink-50/60 px-5 py-2.5 text-[9px] font-bold uppercase tracking-widest text-ink-400 md:grid">
            <Checkbox
              checked={displayed.length > 0 && displayed.every((item) => selectedIds.includes(item.id))}
              indeterminate={
                selectedIds.length > 0 &&
                !displayed.every((item) => selectedIds.includes(item.id))
              }
              onChange={toggleSelectAll}
            />
            <span>Restaurant</span>
            <span>Location</span>
            <span>Rating</span>
            <span>CRM status</span>
            <span className="text-right">Actions</span>
          </div>
          <div className="divide-y divide-ink-100">
            {displayed.map((restaurant) => {
              const lead = getLeadForRestaurant(restaurant.id);
              return (
                <div
                  key={restaurant.id}
                  className="flex flex-col gap-3 px-4 py-3 transition hover:bg-ink-50/50 md:grid md:grid-cols-[28px_1.6fr_1fr_0.8fr_0.9fr_auto] md:items-center md:gap-3 md:px-5"
                >
                  <div onClick={(event) => event.stopPropagation()}>
                    <Checkbox
                      checked={selectedIds.includes(restaurant.id)}
                      onChange={(checked) => toggleSelect(restaurant.id, checked)}
                    />
                  </div>
                  <div className="flex items-center gap-3">
                    <RestaurantAvatar category={restaurant.category} size="sm" />
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => handleView(restaurant)}
                        className="block truncate text-left text-xs font-semibold text-ink-900 hover:text-brand-700"
                      >
                        {restaurant.name}
                      </button>
                      <p className="truncate text-[10px] text-ink-400">
                        {restaurant.category} · {formatNumber(restaurant.reviewCount)} reviews
                        {restaurant.chain ? ` · Chain · ${restaurant.brand}` : ''}
                        {!restaurant.phone && !restaurant.website && !restaurant.email
                          ? ' · No contact'
                          : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 text-[11px] text-ink-500">
                    <MapPin className="h-3 w-3 shrink-0 text-ink-400" />
                    <span className="truncate">
                      {restaurant.area || 'Area unknown'}, {restaurant.city}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 text-[11px] font-semibold text-ink-700">
                    <Star className="h-3 w-3 fill-brand-400 text-brand-400" />
                    {restaurant.rating.toFixed(1)}
                    <span className="ml-1 text-[10px] font-normal text-ink-400">
                      ({formatNumber(restaurant.reviewCount)})
                    </span>
                  </div>
                  <div>
                    {lead ? (
                      <StatusBadge status={lead.status} />
                    ) : (
                      <span className="text-[10px] font-medium text-ink-400">Not in CRM</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 md:justify-end">
                    <button
                      type="button"
                      onClick={() => handleView(restaurant)}
                      className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[10px] font-semibold text-ink-500 transition hover:bg-ink-100 hover:text-ink-900"
                    >
                      Details <ArrowUpRight className="h-3 w-3" />
                    </button>
                    {lead ? (
                      <button
                        type="button"
                        onClick={() => navigate(`/leads/${lead.id}`)}
                        className="inline-flex h-7 items-center gap-1 rounded-lg bg-emerald-50 px-2 text-[10px] font-semibold text-emerald-700"
                      >
                        <Check className="h-3 w-3" /> Open lead
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleAdd(restaurant)}
                        className="inline-flex h-7 items-center gap-1 rounded-lg bg-ink-950 px-2 text-[10px] font-semibold text-white transition hover:bg-ink-900"
                      >
                        <UserPlus className="h-3 w-3" /> Add lead
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl border border-ink-200 bg-white px-4 py-3 text-[10px] text-ink-400">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-emerald-500" /> Converted
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-amber-500" /> Interested / Follow-up
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-sky-500" /> New / Contacted
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-slate-400" /> Not in CRM
        </span>
        <span className="ml-auto flex items-center gap-1.5">
          <Globe className="h-3 w-3" /> OpenStreetMap · venues
        </span>
      </div>

      <ConfirmDialog
        open={sweepConfirmOpen}
        onClose={() => setSweepConfirmOpen(false)}
        onConfirm={() => void startSweep()}
        title={`Run a full ${defaultSweepCity} sweep?`}
        description={`This checks every ${defaultSweepCity} neighbourhood plus key categories and known chains. It spends roughly 40–50 SerpAPI searches, runs in the background for a few minutes, and stores everything it finds. Filters stay free afterwards.`}
        confirmLabel="Start sweep"
        tone="primary"
        loading={sweepStarting}
      />

      <ConfirmDialog
        open={autoQualifyOpen}
        onClose={() => setAutoQualifyOpen(false)}
        onConfirm={handleAutoQualify}
        title={`Add ${autoQualifyCandidates.length} qualified venue${autoQualifyCandidates.length === 1 ? '' : 's'}?`}
        description="These venues are rated 4.0 or higher, have at least 20 reviews, are contactable, are not chain branches, and are not already in your CRM. They will be added as New leads."
        confirmLabel="Add qualified leads"
        tone="primary"
      />

      <RestaurantDetailModal
        restaurant={detail}
        lead={detail ? getLeadForRestaurant(detail.id) : undefined}
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        onAddLead={() => {
          if (detail) {
            handleAdd(detail);
            setDetail(null);
          }
        }}
        onOpenLead={(lead) => {
          setDetail(null);
          navigate(`/leads/${lead.id}`);
        }}
        onEmailSaved={(email) => {
          setResult((current) =>
            current
              ? {
                  ...current,
                  restaurants: current.restaurants.map((restaurant) =>
                    restaurant.id === detail?.id ? { ...restaurant, email } : restaurant,
                  ),
                }
              : current,
          );
          setDetail((current) => (current ? { ...current, email } : current));
          const linkedLead = detail ? getLeadForRestaurant(detail.id) : undefined;
          if (linkedLead) {
            updateLead(linkedLead.id, { email }, 'Email saved from public web research');
          }
        }}
      />
    </div>
  );
}
