import { useMemo } from 'react';
import {
  Activity,
  BarChart3,
  Download,
  MapPin,
  PieChart,
  Target,
  TrendingUp,
  Trophy,
  UsersRound,
} from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { AcquisitionChart } from '@/components/charts/AcquisitionChart';
import { StatusDonut } from '@/components/charts/StatusDonut';
import { ActivityChart, CategoryChart, LocationChart, SourceChart } from '@/components/charts/AnalyticsCharts';
import { FunnelChart } from '@/components/dashboard/FunnelChart';
import { useAppData } from '@/context/AppDataContext';
import { useToast } from '@/context/ToastContext';
import {
  getActivitySeries,
  getCategoryStats,
  getCityStats,
  getFunnel,
  getActiveLeads,
  getLeadMetrics,
  getMonthlyAcquisition,
  getSourceStats,
  getStatusDistribution,
} from '@/lib/selectors';
import { formatNumber } from '@/lib/utils';
import { exportLeadsCsv } from '@/services/csvService';

export function AnalyticsPage() {
  const { leads, restaurants, settings } = useAppData();
  const toast = useToast();
  const activeLeads = useMemo(() => getActiveLeads(leads), [leads]);
  const metrics = useMemo(() => getLeadMetrics(activeLeads), [activeLeads]);
  const monthly = useMemo(() => getMonthlyAcquisition(activeLeads, 8), [activeLeads]);
  const statuses = useMemo(() => getStatusDistribution(activeLeads), [activeLeads]);
  const cities = useMemo(() => getCityStats(activeLeads), [activeLeads]);
  const categories = useMemo(() => getCategoryStats(activeLeads), [activeLeads]);
  const sources = useMemo(() => getSourceStats(activeLeads), [activeLeads]);
  const activity = useMemo(() => getActivitySeries(activeLeads, 6), [activeLeads]);
  const funnel = useMemo(() => getFunnel(activeLeads), [activeLeads]);
  const activitiesTotal = useMemo(
    () => activeLeads.reduce((sum, lead) => sum + lead.activities.length, 0),
    [activeLeads],
  );

  const handleExport = () => {
    exportLeadsCsv(activeLeads, settings.export);
    toast.success('Analytics data exported', `${activeLeads.length} leads downloaded as CSV.`);
  };

  return (
    <div className="page-enter space-y-5">
      <PageHeader
        title="Analytics"
        subtitle="Every chart is calculated from your live workspace data — no hardcoded values."
        actions={
          <Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={handleExport}>
            Export data
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[
          {
            label: 'Total leads',
            value: metrics.total,
            icon: UsersRound,
            tone: 'bg-sky-50 text-sky-600',
            hint: `${formatNumber(restaurants.length)} restaurants discovered`,
          },
          {
            label: 'Conversion rate',
            value: `${metrics.conversionRate}%`,
            icon: Trophy,
            tone: 'bg-emerald-50 text-emerald-600',
            hint: `${metrics.byStatus.Converted} converted leads`,
          },
          {
            label: 'Win rate',
            value: `${metrics.winRate}%`,
            icon: Target,
            tone: 'bg-brand-50 text-brand-600',
            hint: 'Converted vs closed',
          },
          {
            label: 'Average score',
            value: metrics.averageScore,
            icon: TrendingUp,
            tone: 'bg-indigo-50 text-indigo-600',
            hint: `${metrics.highPotential} high potential`,
          },
          {
            label: 'Activities logged',
            value: formatNumber(activitiesTotal),
            icon: Activity,
            tone: 'bg-rose-50 text-rose-600',
            hint: 'Calls, notes & updates',
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label} className="p-4">
              <div className="flex items-start justify-between">
                <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${item.tone}`}>
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-3 font-display text-2xl font-extrabold tabular-nums leading-none text-ink-950">
                {item.value}
              </p>
              <p className="mt-1.5 text-[10px] font-semibold text-ink-500">{item.label}</p>
              <p className="mt-0.5 truncate text-[9px] text-ink-400">{item.hint}</p>
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Monthly lead acquisition"
            subtitle="New leads and conversions across the last 8 months"
            icon={<BarChart3 className="h-4 w-4" />}
            action={
              <div className="flex items-center gap-3 text-[10px] text-ink-500">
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
            <AcquisitionChart data={monthly} />
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Leads by status"
            subtitle="Distribution across the sales pipeline"
            icon={<PieChart className="h-4 w-4" />}
          />
          <CardBody className="pt-3">
            <StatusDonut data={statuses} />
          </CardBody>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader
            title="Leads by location"
            subtitle="Volume and conversions by city"
            icon={<MapPin className="h-4 w-4" />}
          />
          <CardBody className="pt-2">
            <LocationChart data={cities} />
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Leads by category"
            subtitle="Which restaurant segments drive your pipeline"
            icon={<BarChart3 className="h-4 w-4" />}
          />
          <CardBody className="pt-2">
            <CategoryChart data={categories} />
          </CardBody>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Sales activity"
            subtitle="Calls, notes and status changes over the last 6 months"
            icon={<Activity className="h-4 w-4" />}
          />
          <CardBody className="pt-2">
            <ActivityChart data={activity} />
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Lead source statistics"
            subtitle="Where your leads come from, with conversion rate"
            icon={<Target className="h-4 w-4" />}
          />
          <CardBody className="pt-4">
            <SourceChart data={sources} />
          </CardBody>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card>
          <CardHeader
            title="Conversion funnel"
            subtitle="Discovery through to signed customers"
            icon={<Trophy className="h-4 w-4" />}
          />
          <CardBody className="pt-4">
            <FunnelChart data={funnel} />
          </CardBody>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader
            title="City performance"
            subtitle="Conversion efficiency and lead quality by location"
            icon={<MapPin className="h-4 w-4" />}
          />
          <CardBody className="pt-4">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-left">
                <thead>
                  <tr className="border-b border-ink-100 text-[9px] font-bold uppercase tracking-widest text-ink-400">
                    <th className="py-2">City</th>
                    <th className="py-2 text-right">Leads</th>
                    <th className="py-2 text-right">Interested</th>
                    <th className="py-2 text-right">Converted</th>
                    <th className="py-2 text-right">Conversion</th>
                    <th className="py-2 text-right">Avg score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {cities.map((city) => (
                    <tr key={city.city} className="text-[11px]">
                      <td className="py-2.5 font-semibold text-ink-800">{city.city}</td>
                      <td className="py-2.5 text-right tabular-nums text-ink-600">{city.leads}</td>
                      <td className="py-2.5 text-right tabular-nums text-ink-600">{city.interested}</td>
                      <td className="py-2.5 text-right tabular-nums font-semibold text-emerald-600">
                        {city.converted}
                      </td>
                      <td className="py-2.5 text-right">
                        <span className="rounded-full bg-ink-50 px-2 py-0.5 font-semibold tabular-nums text-ink-700">
                          {city.conversionRate}%
                        </span>
                      </td>
                      <td className="py-2.5 text-right tabular-nums font-semibold text-ink-800">
                        {city.averageScore}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
