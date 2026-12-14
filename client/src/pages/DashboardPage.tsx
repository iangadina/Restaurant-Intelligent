import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Download,
  MapPin,
  Star,
  Target,
  TrendingUp,
  Trophy,
  UserPlus,
  UsersRound,
  Compass,
  Building2,
  PhoneCall,
  Sparkles,
} from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { KpiCard } from '@/components/dashboard/KpiCard';
import { FunnelChart } from '@/components/dashboard/FunnelChart';
import { AcquisitionChart } from '@/components/charts/AcquisitionChart';
import { StatusDonut } from '@/components/charts/StatusDonut';
import { RestaurantAvatar } from '@/components/restaurants/RestaurantAvatar';
import { StatusBadge } from '@/components/ui/Badge';
import { ActivityIcon } from '@/components/leads/ActivityIcon';
import { useAppData } from '@/context/AppDataContext';
import { useToast } from '@/context/ToastContext';
import { getActiveLeads, getDashboardStats } from '@/lib/selectors';
import { formatNumber, formatRelative, percent } from '@/lib/utils';
import { exportLeadsCsv } from '@/services/csvService';
import { scoreTone } from '@/lib/utils';
import { SCORE_TIERS } from '@/lib/constants';

export function DashboardPage() {
  const { data, leads, restaurants, settings, addRestaurantToLeads } = useAppData();
  const toast = useToast();
  const navigate = useNavigate();
  const stats = useMemo(() => getDashboardStats(data), [data]);
  const metrics = stats.metrics;
  const firstName = settings.profile.name.split(' ')[0];
  const now = new Date();
  const greeting = now.getHours() < 12 ? 'Good morning' : now.getHours() < 17 ? 'Good afternoon' : 'Good evening';
  const maxCityLeads = Math.max(1, ...stats.cityStats.map((city) => city.leads));

  const handleExport = () => {
    const active = getActiveLeads(leads);
    exportLeadsCsv(active, settings.export);
    toast.success('Report exported', `${active.length} leads downloaded as CSV.`);
  };

  const handleAddDiscovery = (restaurantId: string, name: string) => {
    const restaurant = restaurants.find((item) => item.id === restaurantId);
    if (!restaurant) return;
    const result = addRestaurantToLeads(restaurant);
    if (result.existed) {
      toast.info('Already in CRM', `${name} is already a lead.`);
    } else {
      toast.success('Lead added', `${name} was added to the pipeline.`);
    }
  };

  return (
    <div className="page-enter space-y-6">
      <PageHeader
        title={`${greeting}, ${firstName}`}
        subtitle={`Here is what is happening across your restaurant pipeline. ${now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}`}
        actions={
          <>
            <Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={handleExport}>
              Export report
            </Button>
            <Link to="/discover">
              <Button variant="primary" icon={<Compass className="h-4 w-4" />}>
                Discover restaurants
              </Button>
            </Link>
          </>
        }
      />

      <div className="flex flex-col gap-3 rounded-2xl border border-brand-200/70 bg-gradient-to-r from-brand-50 via-white to-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-100 text-brand-700">
            <Sparkles className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs font-semibold text-ink-900">
              {restaurants.length > 0
                ? `${restaurants.length} saved venues in this workspace`
                : 'Your workspace is ready for real venues'}
            </p>
            <p className="mt-0.5 text-[11px] text-ink-500">
              {restaurants.length > 0
                ? 'Discover live restaurants, score them and manage every lead in one pipeline.'
                : 'Run a live discovery search, then add the restaurants you want to work to your pipeline.'}
            </p>
          </div>
        </div>
        <Link
          to={restaurants.length > 0 ? '/settings' : '/discover'}
          className="shrink-0 text-[11px] font-semibold text-brand-700 transition hover:text-brand-800"
        >
          {restaurants.length > 0 ? 'Manage workspace →' : 'Start discovering →'}
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <KpiCard
          label="Total Restaurants"
          value={formatNumber(stats.totalRestaurants)}
          icon={Building2}
          tone="brand"
          trend={{ label: `+${stats.newRestaurants30d} / 30d`, direction: 'up' }}
          hint="Sample venues discovered"
          to="/discover"
        />
        <KpiCard
          label="Total Leads"
          value={formatNumber(metrics.total)}
          icon={UsersRound}
          tone="sky"
          trend={{
            label: `${stats.leadDelta >= 0 ? '+' : ''}${stats.leadDelta}%`,
            direction: stats.leadDelta >= 0 ? 'up' : 'down',
          }}
          hint={`${stats.leadsThisMonth} added this month`}
          spark={stats.weekly}
          sparkColor="#0ea5e9"
          to="/leads"
        />
        <KpiCard
          label="New Leads"
          value={metrics.byStatus.New}
          icon={Sparkles}
          tone="indigo"
          trend={{ label: `${percent(metrics.byStatus.New, metrics.total)}% of pipeline`, direction: 'neutral' }}
          hint="Awaiting first contact"
          spark={stats.weekly}
          sparkColor="#6366f1"
          to="/leads?status=New"
        />
        <KpiCard
          label="Contacted Leads"
          value={metrics.byStatus.Contacted}
          icon={PhoneCall}
          tone="amber"
          trend={{ label: `${percent(metrics.byStatus.Contacted, metrics.total)}% of pipeline`, direction: 'neutral' }}
          hint="Outreach in progress"
          spark={stats.weekly}
          sparkColor="#f59e0b"
          to="/leads?status=Contacted"
        />
        <KpiCard
          label="Interested Leads"
          value={metrics.byStatus.Interested}
          icon={Target}
          tone="rose"
          trend={{ label: `${percent(metrics.byStatus.Interested, metrics.total)}% of pipeline`, direction: 'neutral' }}
          hint="Demo or quote requested"
          spark={stats.weekly}
          sparkColor="#f43f5e"
          to="/leads?status=Interested"
        />
        <KpiCard
          label="Converted Leads"
          value={metrics.byStatus.Converted}
          icon={Trophy}
          tone="emerald"
          trend={{ label: `${metrics.conversionRate}% rate`, direction: 'up' }}
          hint="Signed POS customers"
          spark={stats.weekly}
          sparkColor="#10b981"
          to="/leads?status=Converted"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Lead acquisition"
            subtitle="New leads discovered vs converted over the last 8 months"
            icon={<TrendingUp className="h-4 w-4" />}
            action={
              <div className="flex items-center gap-3 text-[10px] font-medium text-ink-500">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-brand-500" /> Leads
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" /> Converted
                </span>
              </div>
            }
          />
          <CardBody className="pt-2">
            <AcquisitionChart data={stats.monthly} />
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Lead status distribution"
            subtitle="Current pipeline mix"
            icon={<UsersRound className="h-4 w-4" />}
          />
          <CardBody className="pt-3">
            <StatusDonut
              data={stats.statusDistribution}
              onSelect={(status) => navigate(`/leads?status=${status}`)}
            />
          </CardBody>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Recent restaurant discoveries"
            subtitle="Fresh venues from your demo discovery feed"
            icon={<MapPin className="h-4 w-4" />}
            action={
              <Link
                to="/discover"
                className="flex items-center gap-1 text-[11px] font-semibold text-brand-600 transition hover:text-brand-700"
              >
                View all <ArrowRight className="h-3 w-3" />
              </Link>
            }
          />
          <div className="mt-2 divide-y divide-ink-100">
            {stats.recentDiscoveries.map(({ restaurant, lead }) => (
              <div
                key={restaurant.id}
                role="button"
                tabIndex={0}
                onClick={() =>
                  navigate(lead ? `/leads/${lead.id}` : `/discover?focus=${restaurant.id}`)
                }
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    navigate(lead ? `/leads/${lead.id}` : `/discover?focus=${restaurant.id}`);
                  }
                }}
                className="group flex cursor-pointer items-center gap-3 px-5 py-3 transition hover:bg-ink-50/60 sm:px-6"
              >
                <RestaurantAvatar category={restaurant.category} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-xs font-semibold text-ink-900 group-hover:text-brand-700">
                      {restaurant.name}
                    </p>
                    <span className="hidden rounded bg-ink-100 px-1 py-0.5 text-[8px] font-bold text-ink-400 sm:inline">
                      {restaurant.isDemo ? 'DEMO' : 'LIVE'}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-[10px] text-ink-400">
                    {restaurant.category} · {restaurant.area}, {restaurant.city}
                  </p>
                </div>
                <span className="hidden items-center gap-1 text-[11px] font-semibold text-ink-600 sm:flex">
                  <Star className="h-3 w-3 fill-brand-400 text-brand-400" />
                  {restaurant.rating.toFixed(1)}
                  <span className="font-normal text-ink-400">({formatNumber(restaurant.reviewCount)})</span>
                </span>
                {lead ? (
                  <StatusBadge status={lead.status} className="hidden sm:inline-flex" />
                ) : (
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      handleAddDiscovery(restaurant.id, restaurant.name);
                    }}
                    className="hidden h-7 items-center gap-1 rounded-lg border border-ink-200 px-2 text-[10px] font-semibold text-ink-600 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700 sm:flex"
                  >
                    <UserPlus className="h-3 w-3" /> Add
                  </button>
                )}
                <span className="text-[10px] font-medium text-ink-400">
                  {formatRelative(restaurant.discoveredAt)}
                </span>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Recent sales activity"
            subtitle="Latest updates from your workspace"
            icon={<CalendarDays className="h-4 w-4" />}
            action={
              <Link
                to="/pipeline"
                className="flex items-center gap-1 text-[11px] font-semibold text-brand-600 transition hover:text-brand-700"
              >
                Pipeline <ArrowRight className="h-3 w-3" />
              </Link>
            }
          />
          <div className="mt-2 space-y-0.5 p-2">
            {stats.recentActivities.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(`/leads/${item.leadId}`)}
                className="flex w-full items-start gap-2.5 rounded-xl p-2 text-left transition hover:bg-ink-50"
              >
                <ActivityIcon type={item.type} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[11px] font-semibold text-ink-900">
                    {item.leadName}
                  </span>
                  <span className="mt-0.5 block text-[10px] leading-snug text-ink-500">{item.message}</span>
                  <span className="mt-0.5 block text-[9px] text-ink-400">
                    {item.actor} · {formatRelative(item.createdAt)}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card>
          <CardHeader
            title="Top-performing locations"
            subtitle="Lead volume and conversion by city"
            icon={<MapPin className="h-4 w-4" />}
            action={
              <Link to="/analytics" className="text-[11px] font-semibold text-brand-600 hover:text-brand-700">
                Analytics
              </Link>
            }
          />
          <CardBody className="space-y-4 pt-4">
            {stats.cityStats.slice(0, 5).map((city) => (
              <div key={city.city}>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-ink-800">{city.city}</span>
                  <span className="flex items-center gap-2 text-ink-400">
                    <span className="font-bold tabular-nums text-ink-700">{city.leads}</span>
                    <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-700">
                      {city.conversionRate}%
                    </span>
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink-100">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-brand-400 to-brand-600"
                    style={{ width: `${Math.max(6, (city.leads / maxCityLeads) * 100)}%` }}
                  />
                </div>
                <p className="mt-1 text-[9px] text-ink-400">
                  {city.converted} converted · {city.interested} in progress · avg score {city.averageScore}
                </p>
              </div>
            ))}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Lead conversion funnel"
            subtitle="From first discovery to signed customer"
            icon={<Target className="h-4 w-4" />}
          />
          <CardBody className="pt-4">
            <FunnelChart data={stats.funnel} />
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Conversion statistics"
            subtitle="Pipeline health at a glance"
            icon={<Trophy className="h-4 w-4" />}
          />
          <CardBody className="space-y-3 pt-4">
            <div className="rounded-2xl bg-gradient-to-br from-ink-950 to-ink-900 p-4 text-white">
              <p className="text-[9px] font-bold uppercase tracking-widest text-ink-400">Conversion rate</p>
              <div className="mt-1 flex items-end justify-between">
                <p className="font-display text-3xl font-extrabold tabular-nums">{metrics.conversionRate}%</p>
                <span className="rounded-full bg-emerald-400/15 px-2 py-1 text-[10px] font-bold text-emerald-300">
                  {metrics.byStatus.Converted} converted
                </span>
              </div>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-brand-400 to-emerald-400"
                  style={{ width: `${Math.max(3, metrics.conversionRate)}%` }}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-ink-100 bg-ink-50/50 p-3">
                <p className="text-[9px] font-bold uppercase tracking-widest text-ink-400">Win rate</p>
                <p className="mt-1 font-display text-lg font-extrabold tabular-nums text-ink-950">
                  {metrics.winRate}%
                </p>
                <p className="text-[9px] text-ink-400">of closed leads</p>
              </div>
              <div className="rounded-xl border border-ink-100 bg-ink-50/50 p-3">
                <p className="text-[9px] font-bold uppercase tracking-widest text-ink-400">Avg. score</p>
                <p className="mt-1 font-display text-lg font-extrabold tabular-nums text-ink-950">
                  {metrics.averageScore}
                </p>
                <p className="text-[9px] text-ink-400">
                  {metrics.highPotential} high potential
                </p>
              </div>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-ink-100 px-3 py-2.5">
              <span className="flex items-center gap-2 text-[11px] text-ink-500">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: SCORE_TIERS[scoreTone(metrics.averageScore) === 'high' ? 'High Potential' : scoreTone(metrics.averageScore) === 'medium' ? 'Medium Potential' : 'Low Potential'].hex }}
                />
                Contactable leads
              </span>
              <span className="text-[11px] font-bold tabular-nums text-ink-900">
                {metrics.withPhone} / {metrics.total}
              </span>
            </div>
            <Link
              to="/analytics"
              className="flex items-center justify-center gap-1 rounded-xl border border-ink-200 py-2 text-[11px] font-semibold text-ink-600 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700"
            >
              Explore full analytics <ArrowUpRight className="h-3 w-3" />
            </Link>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
