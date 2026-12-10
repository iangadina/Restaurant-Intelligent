import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Check,
  Download,
  Globe,
  MapPin,
  Search,
  Star,
  UserPlus,
  UsersRound,
} from 'lucide-react';
import type { City, LeadStatus, Restaurant, RestaurantCategory } from '@/types';
import { CITIES, LEAD_STATUSES, RESTAURANT_CATEGORIES } from '@/types';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Form';
import { StatusBadge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/Feedback';
import { RestaurantAvatar } from '@/components/restaurants/RestaurantAvatar';
import { RestaurantMap } from '@/components/restaurants/RestaurantMap';
import { RestaurantDetailModal } from '@/components/restaurants/RestaurantDetailModal';
import { useAppData } from '@/context/AppDataContext';
import { useToast } from '@/context/ToastContext';
import { CITY_COORDS, KENYA_CENTER } from '@/lib/constants';
import { cn, formatNumber } from '@/lib/utils';
import { exportRestaurantsCsv } from '@/services/csvService';

export function MapExplorerPage() {
  const { restaurants, leads, addRestaurantToLeads, getLeadForRestaurant } = useAppData();
  const toast = useToast();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [city, setCity] = useState<'All' | City>('All');
  const [category, setCategory] = useState<'All' | RestaurantCategory>('All');
  const [status, setStatus] = useState<'All' | 'Not in CRM' | LeadStatus>('All');
  const [minRating, setMinRating] = useState(0);
  const [selectedId, setSelectedId] = useState<string | undefined>();
  const [detail, setDetail] = useState<Restaurant | null>(null);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return restaurants.filter((restaurant) => {
      if (city !== 'All' && restaurant.city !== city) return false;
      if (category !== 'All' && restaurant.category !== category) return false;
      if (restaurant.rating < minRating) return false;
      if (normalized) {
        const haystack = [restaurant.name, restaurant.area, restaurant.city, restaurant.address, restaurant.category]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(normalized)) return false;
      }
      if (status === 'All') return true;
      const lead = getLeadForRestaurant(restaurant.id);
      if (status === 'Not in CRM') return !lead;
      return lead?.status === status;
    });
  }, [restaurants, query, city, category, status, minRating, getLeadForRestaurant]);

  const selected = filtered.find((restaurant) => restaurant.id === selectedId) ?? null;
  const mapCenter = city === 'All' ? KENYA_CENTER : CITY_COORDS[city];
  const leadsOnMap = filtered.filter((restaurant) => getLeadForRestaurant(restaurant.id)).length;

  const handleAdd = (restaurant: Restaurant) => {
    const result = addRestaurantToLeads(restaurant);
    if (result.existed) {
      toast.info('Already in CRM', `${restaurant.name} is already a lead.`);
    } else {
      toast.success('Lead added', `${restaurant.name} was added to your pipeline.`);
    }
  };

  const handleExport = () => {
    if (filtered.length === 0) {
      toast.error('Nothing to export', 'Adjust your map filters first.');
      return;
    }
    exportRestaurantsCsv(filtered);
    toast.success('Map data exported', `${filtered.length} demo venues downloaded as CSV.`);
  };

  return (
    <div className="page-enter space-y-4">
      <PageHeader
        title="Map explorer"
        subtitle="Explore the Kenyan market geographically, spot clusters of high-potential venues and open leads in context."
        actions={
          <Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={handleExport}>
            Export map data
          </Button>
        }
      />

      <Card className="flex flex-col gap-2 p-3 xl:flex-row xl:items-center">
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search venue, estate or town…"
          icon={<Search className="h-4 w-4" />}
          className="xl:max-w-xs"
        />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:ml-auto">
          <Select
            value={city}
            onChange={(event) => setCity(event.target.value as 'All' | City)}
            className="h-9 text-xs"
            aria-label="Map city"
          >
            <option value="All">All Kenya</option>
            {CITIES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </Select>
          <Select
            value={category}
            onChange={(event) => setCategory(event.target.value as 'All' | RestaurantCategory)}
            className="h-9 text-xs"
            aria-label="Map category"
          >
            <option value="All">All categories</option>
            {RESTAURANT_CATEGORIES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </Select>
          <Select
            value={status}
            onChange={(event) => setStatus(event.target.value as typeof status)}
            className="h-9 text-xs"
            aria-label="Map CRM status"
          >
            <option value="All">All CRM statuses</option>
            <option value="Not in CRM">Not in CRM</option>
            {LEAD_STATUSES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </Select>
          <Select
            value={minRating}
            onChange={(event) => setMinRating(Number(event.target.value))}
            className="h-9 text-xs"
            aria-label="Minimum rating"
          >
            <option value={0}>Any rating</option>
            <option value={3}>3.0+</option>
            <option value={4}>4.0+</option>
            <option value={4.5}>4.5+</option>
          </Select>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-3 lg:h-[calc(100vh-250px)] lg:min-h-[620px] lg:grid-cols-[370px_1fr]">
        <Card className="flex max-h-[560px] flex-col overflow-hidden lg:max-h-none">
          <div className="border-b border-ink-100 px-4 py-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-ink-900">Venues on map</p>
              <span className="rounded-full bg-ink-100 px-2 py-0.5 text-[10px] font-bold text-ink-500">
                {filtered.length}
              </span>
            </div>
            <div className="mt-2 flex items-center gap-3 text-[10px] text-ink-400">
              <span className="flex items-center gap-1">
                <UsersRound className="h-3 w-3" /> {leadsOnMap} in CRM
              </span>
              <span className="flex items-center gap-1">
                <Globe className="h-3 w-3" /> {formatNumber(filtered.length)} demo venues
              </span>
            </div>
          </div>
          <div className="flex-1 space-y-1 overflow-y-auto p-2">
            {filtered.length === 0 ? (
              <EmptyState
                compact
                title="No venues match"
                description="Try a different city, category or status."
                action={
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setQuery('');
                      setCity('All');
                      setCategory('All');
                      setStatus('All');
                      setMinRating(0);
                    }}
                  >
                    Clear filters
                  </Button>
                }
              />
            ) : (
              filtered.map((restaurant) => {
                const lead = getLeadForRestaurant(restaurant.id);
                return (
                  <button
                    key={restaurant.id}
                    type="button"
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
                        {restaurant.area}, {restaurant.city}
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
              })
            )}
          </div>
        </Card>

        <Card className="relative min-h-[440px] overflow-hidden p-0">
          <RestaurantMap
            restaurants={filtered}
            leads={leads}
            selectedId={selectedId}
            onSelect={(restaurant) => setSelectedId(restaurant.id)}
            onView={(restaurant) => {
              setSelectedId(restaurant.id);
              setDetail(restaurant);
            }}
            center={mapCenter}
            zoom={'zoom' in mapCenter ? mapCenter.zoom : 6}
            fitKey={`${city}-${category}-${status}-${minRating}-${filtered.length}`}
          />

          <div className="pointer-events-none absolute left-3 top-3 z-[400] flex flex-wrap gap-1.5">
            <span className="rounded-full bg-white/95 px-2.5 py-1 text-[10px] font-bold text-ink-700 shadow-sm ring-1 ring-ink-200 backdrop-blur">
              {filtered.length} venues
            </span>
            <span className="rounded-full bg-white/95 px-2.5 py-1 text-[10px] font-semibold text-emerald-700 shadow-sm ring-1 ring-emerald-200 backdrop-blur">
              {leadsOnMap} leads
            </span>
          </div>

          {selected ? (
            <div className="absolute bottom-3 left-3 right-3 z-[400]">
              <div className="flex items-center gap-3 rounded-2xl border border-ink-200 bg-white/95 p-3 shadow-float backdrop-blur">
                <RestaurantAvatar category={selected.category} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-ink-950">{selected.name}</p>
                  <p className="truncate text-[10px] text-ink-500">
                    {selected.area}, {selected.city} · {selected.rating.toFixed(1)} ★ ·{' '}
                    {formatNumber(selected.reviewCount)} reviews
                  </p>
                  <div className="mt-1 flex items-center gap-2">
                    {getLeadForRestaurant(selected.id) ? (
                      <StatusBadge status={getLeadForRestaurant(selected.id)!.status} />
                    ) : (
                      <span className="text-[9px] font-medium text-ink-400">Not in CRM</span>
                    )}
                    <span className="text-[9px] text-ink-400">
                      {selected.phone ? 'Phone available' : 'No phone'} ·{' '}
                      {selected.website ? 'Website available' : 'No website'}
                    </span>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button size="sm" variant="secondary" onClick={() => setDetail(selected)}>
                    Details
                  </Button>
                  {getLeadForRestaurant(selected.id) ? (
                    <Button
                      size="sm"
                      variant="primary"
                      icon={<ArrowUpRight className="h-3.5 w-3.5" />}
                      onClick={() => navigate(`/leads/${getLeadForRestaurant(selected.id)!.id}`)}
                    >
                      Open lead
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="primary"
                      icon={<UserPlus className="h-3.5 w-3.5" />}
                      onClick={() => handleAdd(selected)}
                    >
                      Add lead
                    </Button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="pointer-events-none absolute inset-x-0 bottom-4 z-[400] flex justify-center">
              <span className="rounded-full bg-white/95 px-3 py-1.5 text-[10px] font-medium text-ink-500 shadow-sm ring-1 ring-ink-200 backdrop-blur">
                <MapPin className="mr-1 inline h-3 w-3" />
                Select a marker or venue to see details
              </span>
            </div>
          )}
        </Card>
      </div>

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
      />
    </div>
  );
}
