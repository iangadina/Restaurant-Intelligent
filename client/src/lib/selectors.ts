import type { AppData, Lead, LeadStatus, Restaurant } from '@/types';
import { STATUS_ORDER } from '@/lib/constants';
import { average, lastNMonths, monthKey, monthLabel, percent } from '@/lib/utils';

export interface LeadMetrics {
  total: number;
  byStatus: Record<LeadStatus, number>;
  conversionRate: number;
  winRate: number;
  highPotential: number;
  averageScore: number;
  withPhone: number;
  contactedOrBeyond: number;
}

export function getLeadMetrics(leads: Lead[]): LeadMetrics {
  const byStatus = STATUS_ORDER.reduce(
    (acc, status) => ({ ...acc, [status]: leads.filter((lead) => lead.status === status).length }),
    {} as Record<LeadStatus, number>,
  );
  const converted = byStatus.Converted;
  const closed = converted + byStatus.Rejected;
  const contactedOrBeyond = leads.filter((lead) => lead.status !== 'New').length;
  return {
    total: leads.length,
    byStatus,
    conversionRate: percent(converted, leads.length),
    winRate: percent(converted, closed),
    highPotential: leads.filter((lead) => lead.score >= 80).length,
    averageScore: Math.round(average(leads.map((lead) => lead.score))),
    withPhone: leads.filter((lead) => Boolean(lead.phone)).length,
    contactedOrBeyond,
  };
}

export interface MonthPoint {
  month: string;
  label: string;
  leads: number;
  converted: number;
  interested: number;
}

export function getMonthlyAcquisition(leads: Lead[], monthCount = 8): MonthPoint[] {
  const months = lastNMonths(monthCount);
  return months.map((month) => {
    const inMonth = leads.filter((lead) => monthKey(lead.discoveredAt) === month);
    return {
      month,
      label: monthLabel(month),
      leads: inMonth.length,
      converted: inMonth.filter((lead) => lead.status === 'Converted').length,
      interested: inMonth.filter((lead) => lead.status === 'Interested' || lead.status === 'Follow-up').length,
    };
  });
}

export interface StatusPoint {
  status: LeadStatus;
  count: number;
  percentage: number;
}

export function getStatusDistribution(leads: Lead[]): StatusPoint[] {
  return STATUS_ORDER.map((status) => {
    const count = leads.filter((lead) => lead.status === status).length;
    return { status, count, percentage: percent(count, leads.length) };
  });
}

export interface LocationStat {
  city: string;
  leads: number;
  converted: number;
  interested: number;
  conversionRate: number;
  averageScore: number;
}

export function getCityStats(leads: Lead[]): LocationStat[] {
  const cities = Array.from(new Set(leads.map((lead) => lead.city)));
  return cities
    .map((city) => {
      const cityLeads = leads.filter((lead) => lead.city === city);
      const converted = cityLeads.filter((lead) => lead.status === 'Converted').length;
      return {
        city,
        leads: cityLeads.length,
        converted,
        interested: cityLeads.filter(
          (lead) => lead.status === 'Interested' || lead.status === 'Follow-up',
        ).length,
        conversionRate: percent(converted, cityLeads.length),
        averageScore: Math.round(average(cityLeads.map((lead) => lead.score))),
      };
    })
    .sort((a, b) => b.converted - a.converted || b.leads - a.leads);
}

export interface CategoryStat {
  category: string;
  count: number;
  converted: number;
  averageScore: number;
}

export function getCategoryStats(leads: Lead[]): CategoryStat[] {
  const categories = Array.from(new Set(leads.map((lead) => lead.category)));
  return categories
    .map((category) => {
      const categoryLeads = leads.filter((lead) => lead.category === category);
      return {
        category,
        count: categoryLeads.length,
        converted: categoryLeads.filter((lead) => lead.status === 'Converted').length,
        averageScore: Math.round(average(categoryLeads.map((lead) => lead.score))),
      };
    })
    .sort((a, b) => b.count - a.count);
}

export interface SourceStat {
  source: string;
  count: number;
  converted: number;
  conversionRate: number;
}

export function getSourceStats(leads: Lead[]): SourceStat[] {
  const sources = Array.from(new Set(leads.map((lead) => lead.source)));
  return sources
    .map((source) => {
      const sourceLeads = leads.filter((lead) => lead.source === source);
      const converted = sourceLeads.filter((lead) => lead.status === 'Converted').length;
      return {
        source,
        count: sourceLeads.length,
        converted,
        conversionRate: percent(converted, sourceLeads.length),
      };
    })
    .sort((a, b) => b.count - a.count);
}

export interface ActivityPoint {
  month: string;
  label: string;
  calls: number;
  notes: number;
  statusChanges: number;
  total: number;
}

export function getActivitySeries(leads: Lead[], monthCount = 6): ActivityPoint[] {
  const months = lastNMonths(monthCount);
  return months.map((month) => {
    const activities = leads
      .flatMap((lead) => lead.activities)
      .filter((item) => monthKey(item.createdAt) === month);
    return {
      month,
      label: monthLabel(month),
      calls: activities.filter((item) => item.type === 'contacted').length,
      notes: activities.filter((item) => item.type === 'note').length,
      statusChanges: activities.filter((item) => item.type === 'status').length,
      total: activities.length,
    };
  });
}

export interface ActivityFeedItem {
  id: string;
  leadId: string;
  leadName: string;
  message: string;
  actor: string;
  type: string;
  createdAt: string;
}

export function getRecentActivities(leads: Lead[], limit = 8): ActivityFeedItem[] {
  return leads
    .flatMap((lead) =>
      lead.activities.map((item) => ({
        id: item.id,
        leadId: lead.id,
        leadName: lead.name,
        message: item.message,
        actor: item.actor,
        type: item.type,
        createdAt: item.createdAt,
      })),
    )
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, limit);
}

export interface RecentDiscovery {
  restaurant: Restaurant;
  lead?: Lead;
}

export function getRecentDiscoveries(
  restaurants: Restaurant[],
  leads: Lead[],
  limit = 6,
): RecentDiscovery[] {
  return [...restaurants]
    .sort((a, b) => new Date(b.discoveredAt).getTime() - new Date(a.discoveredAt).getTime())
    .slice(0, limit)
    .map((restaurant) => ({
      restaurant,
      lead: leads.find(
        (lead) => lead.restaurantId === restaurant.id || lead.name === restaurant.name,
      ),
    }));
}

export interface FunnelStage {
  stage: string;
  count: number;
  percentage: number;
}

export function getFunnel(leads: Lead[]): FunnelStage[] {
  const total = leads.length;
  const reached = (status: LeadStatus) => {
    if (status === 'New') return total;
    if (status === 'Contacted') return leads.filter((lead) => lead.status !== 'New').length;
    if (status === 'Interested') {
      return leads.filter((lead) => ['Interested', 'Follow-up', 'Converted'].includes(lead.status)).length;
    }
    if (status === 'Converted') return leads.filter((lead) => lead.status === 'Converted').length;
    return 0;
  };
  return [
    { stage: 'Discovered', count: total, percentage: 100 },
    { stage: 'Contacted', count: reached('Contacted'), percentage: percent(reached('Contacted'), total) },
    { stage: 'Interested', count: reached('Interested'), percentage: percent(reached('Interested'), total) },
    { stage: 'Converted', count: reached('Converted'), percentage: percent(reached('Converted'), total) },
  ];
}

export interface SparkPoint {
  week: string;
  value: number;
}

export function getWeeklySparkline(leads: Lead[], weeks = 8): SparkPoint[] {
  const now = new Date();
  const points: SparkPoint[] = [];
  for (let i = weeks - 1; i >= 0; i -= 1) {
    const end = new Date(now);
    end.setDate(end.getDate() - i * 7);
    const start = new Date(end);
    start.setDate(start.getDate() - 7);
    const value = leads.filter((lead) => {
      const created = new Date(lead.discoveredAt);
      return created >= start && created < end;
    }).length;
    points.push({ week: `W${weeks - i}`, value });
  }
  return points;
}

export interface DashboardStats {
  totalRestaurants: number;
  newRestaurants30d: number;
  metrics: LeadMetrics;
  leadsThisMonth: number;
  leadsLastMonth: number;
  leadDelta: number;
  monthly: MonthPoint[];
  statusDistribution: StatusPoint[];
  cityStats: LocationStat[];
  recentDiscoveries: RecentDiscovery[];
  recentActivities: ActivityFeedItem[];
  funnel: FunnelStage[];
  weekly: SparkPoint[];
}

export function getActiveLeads(leads: AppData['leads']): AppData['leads'] {
  return leads.filter((lead) => !lead.archivedAt);
}

export function getDashboardStats(data: AppData): DashboardStats {
  const restaurants = data.restaurants;
  const leads = getActiveLeads(data.leads);
  const now = new Date();
  const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const previous = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastMonth = `${previous.getFullYear()}-${String(previous.getMonth() + 1).padStart(2, '0')}`;
  const leadsThisMonth = leads.filter((lead) => monthKey(lead.discoveredAt) === thisMonth).length;
  const leadsLastMonth = leads.filter((lead) => monthKey(lead.discoveredAt) === lastMonth).length;
  const newRestaurants30d = restaurants.filter((restaurant) => {
    const diff = now.getTime() - new Date(restaurant.discoveredAt).getTime();
    return diff <= 30 * 24 * 60 * 60 * 1000;
  }).length;

  return {
    totalRestaurants: restaurants.length,
    newRestaurants30d,
    metrics: getLeadMetrics(leads),
    leadsThisMonth,
    leadsLastMonth,
    leadDelta: leadsLastMonth === 0 ? leadsThisMonth : Math.round(((leadsThisMonth - leadsLastMonth) / leadsLastMonth) * 100),
    monthly: getMonthlyAcquisition(leads),
    statusDistribution: getStatusDistribution(leads),
    cityStats: getCityStats(leads),
    recentDiscoveries: getRecentDiscoveries(restaurants, leads),
    recentActivities: getRecentActivities(leads, 7),
    funnel: getFunnel(leads),
    weekly: getWeeklySparkline(leads),
  };
}
