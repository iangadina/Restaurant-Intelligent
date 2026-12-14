import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Download,
  GripVertical,
  MapPin,
  MessageSquare,
  Plus,
  Search,
  Target,
  Trophy,
  UsersRound,
  TrendingUp,
} from 'lucide-react';
import type { City, Lead, LeadStatus } from '@/types';
import { CITIES, LEAD_STATUSES } from '@/types';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Form';
import { ScoreBadge, StatusBadge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/Feedback';
import { LeadFormModal } from '@/components/leads/LeadFormModal';
import { StatusMenu } from '@/components/leads/StatusMenu';
import { useAppData } from '@/context/AppDataContext';
import { useToast } from '@/context/ToastContext';
import { STATUS_META } from '@/lib/constants';
import { getActiveLeads, getLeadMetrics } from '@/lib/selectors';
import { cn, formatRelative } from '@/lib/utils';
import { exportLeadsCsv } from '@/services/csvService';

export function PipelinePage() {
  const { leads, settings, changeStatus } = useAppData();
  const toast = useToast();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [city, setCity] = useState<'All' | City>('All');
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<LeadStatus | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const activeLeads = useMemo(() => getActiveLeads(leads), [leads]);
  const metrics = useMemo(() => getLeadMetrics(activeLeads), [activeLeads]);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return activeLeads.filter((lead) => {
      if (city !== 'All' && lead.city !== city) return false;
      if (!normalized) return true;
      return [lead.name, lead.category, lead.city, lead.area, lead.phone]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(normalized);
    });
  }, [activeLeads, query, city]);

  const byStatus = useMemo(
    () =>
      LEAD_STATUSES.reduce(
        (acc, status) => ({
          ...acc,
          [status]: filtered.filter((lead) => lead.status === status),
        }),
        {} as Record<LeadStatus, Lead[]>,
      ),
    [filtered],
  );

  const handleDrop = (status: LeadStatus, leadId: string) => {
    const lead = leads.find((item) => item.id === leadId);
    if (!lead || lead.status === status) {
      setDragOver(null);
      setDraggingId(null);
      return;
    }
    changeStatus(leadId, status);
    toast.success('Lead moved', `${lead.name} moved to ${status}.`);
    setDragOver(null);
    setDraggingId(null);
  };

  const handleExport = () => {
    if (filtered.length === 0) {
      toast.error('Nothing to export', 'Adjust your pipeline filters first.');
      return;
    }
    exportLeadsCsv(filtered, settings.export);
    toast.success('Pipeline exported', `${filtered.length} leads downloaded as CSV.`);
  };

  return (
    <div className="page-enter space-y-5">
      <PageHeader
        title="Sales pipeline"
        subtitle="Drag restaurant cards between stages or use the status menu. Every change updates the dashboard and analytics."
        actions={
          <>
            <Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={handleExport}>
              Export pipeline
            </Button>
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setAddOpen(true)}>
              Add lead
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'Open pipeline', value: metrics.total - metrics.byStatus.Converted - metrics.byStatus.Rejected, icon: UsersRound, tone: 'bg-sky-50 text-sky-600' },
          { label: 'Interested', value: metrics.byStatus.Interested + metrics.byStatus['Follow-up'], icon: Target, tone: 'bg-amber-50 text-amber-600' },
          { label: 'Converted', value: metrics.byStatus.Converted, icon: Trophy, tone: 'bg-emerald-50 text-emerald-600' },
          { label: 'Win rate', value: `${metrics.winRate}%`, icon: TrendingUp, tone: 'bg-brand-50 text-brand-600' },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label} className="flex items-center gap-3 p-4">
              <span className={cn('flex h-9 w-9 items-center justify-center rounded-xl', item.tone)}>
                <Icon className="h-4 w-4" />
              </span>
              <div>
                <p className="font-display text-xl font-extrabold tabular-nums leading-none text-ink-950">{item.value}</p>
                <p className="mt-1 text-[10px] font-semibold text-ink-500">{item.label}</p>
              </div>
            </Card>
          );
        })}
      </div>

      <Card className="flex flex-col gap-2.5 p-3 sm:flex-row sm:items-center">
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search pipeline…"
          icon={<Search className="h-4 w-4" />}
          className="sm:max-w-xs"
        />
        <div className="flex items-center gap-2 sm:ml-auto">
          <Select
            value={city}
            onChange={(event) => setCity(event.target.value as 'All' | City)}
            className="h-9 text-xs"
            aria-label="Filter pipeline by city"
          >
            <option value="All">All cities</option>
            {CITIES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </Select>
          <span className="hidden text-[10px] text-ink-400 sm:block">{filtered.length} leads</span>
        </div>
      </Card>

      <div className="overflow-x-auto pb-4">
        <div className="flex min-w-[1680px] gap-3">
          {LEAD_STATUSES.map((status) => {
            const meta = STATUS_META[status];
            const columnLeads = byStatus[status];
            return (
              <div
                key={status}
                onDragOver={(event) => {
                  event.preventDefault();
                  setDragOver(status);
                }}
                onDragLeave={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragOver(null);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  const id = event.dataTransfer.getData('text/lead-id');
                  if (id) handleDrop(status, id);
                }}
                className={cn(
                  'flex w-[270px] shrink-0 flex-col rounded-2xl border bg-ink-50/60 transition-colors',
                  dragOver === status ? 'border-brand-400 bg-brand-50/70' : 'border-ink-200/70',
                )}
              >
                <div className="flex items-center justify-between gap-2 border-b border-ink-200/60 px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className={cn('h-2 w-2 rounded-full', meta.dot)} />
                    <span className="text-[11px] font-bold text-ink-800">{status}</span>
                  </div>
                  <span className="rounded-full bg-white px-1.5 py-0.5 text-[9px] font-bold tabular-nums text-ink-500 ring-1 ring-ink-200">
                    {columnLeads.length}
                  </span>
                </div>
                <div className="flex-1 space-y-2 p-2">
                  {columnLeads.length === 0 ? (
                    <div
                      className={cn(
                        'flex min-h-[120px] items-center justify-center rounded-xl border border-dashed px-3 text-center text-[10px]',
                        dragOver === status
                          ? 'border-brand-400 bg-brand-50 text-brand-700'
                          : 'border-ink-200 text-ink-400',
                      )}
                    >
                      {dragOver === status ? 'Drop lead here' : 'No leads in this stage'}
                    </div>
                  ) : (
                    columnLeads.map((lead) => {
                      return (
                        <div
                          key={lead.id}
                          draggable
                          onDragStart={(event) => {
                            event.dataTransfer.setData('text/lead-id', lead.id);
                            event.dataTransfer.effectAllowed = 'move';
                            setDraggingId(lead.id);
                          }}
                          onDragEnd={() => {
                            setDraggingId(null);
                            setDragOver(null);
                          }}
                          className={cn(
                            'group cursor-grab rounded-xl border border-ink-200/80 bg-white p-3 shadow-sm transition hover:-translate-y-0.5 hover:border-ink-300 hover:shadow-card active:cursor-grabbing',
                            draggingId === lead.id && 'opacity-40',
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => navigate(`/leads/${lead.id}`)}
                              className="min-w-0 text-left"
                            >
                              <p className="line-clamp-2 text-[11px] font-bold leading-snug text-ink-950 group-hover:text-brand-700">
                                {lead.name}
                              </p>
                              <p className="mt-0.5 text-[9px] text-ink-400">{lead.category}</p>
                            </button>
                            <div className="flex shrink-0 items-center gap-1">
                              <ScoreBadge score={lead.score} />
                              <GripVertical className="h-3.5 w-3.5 text-ink-300" />
                            </div>
                          </div>
                          <div className="mt-2 flex items-center gap-1 text-[9px] text-ink-400">
                            <MapPin className="h-2.5 w-2.5" />
                            {lead.area ? `${lead.area}, ` : ''}
                            {lead.city}
                          </div>
                          <div className="mt-2 flex items-center justify-between gap-2 border-t border-ink-100 pt-2">
                            <div className="flex items-center gap-1.5">
                              {lead.notes.length > 0 ? (
                                <span className="flex items-center gap-0.5 text-[9px] text-ink-400">
                                  <MessageSquare className="h-2.5 w-2.5" />
                                  {lead.notes.length}
                                </span>
                              ) : (
                                <span className="text-[9px] text-ink-300">No notes</span>
                              )}
                            </div>
                            <span className="text-[8px] text-ink-300">
                              {lead.lastContactedAt ? formatRelative(lead.lastContactedAt) : 'new'}
                            </span>
                          </div>
                          <div className="mt-2 flex items-center justify-between gap-2">
                            <div onClick={(event) => event.stopPropagation()}>
                              <StatusMenu
                                status={lead.status}
                                onChange={(next) => {
                                  changeStatus(lead.id, next);
                                  toast.success('Status updated', `${lead.name} moved to ${next}.`);
                                }}
                                compact
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() => navigate(`/leads/${lead.id}`)}
                              className="flex items-center gap-0.5 text-[9px] font-semibold text-ink-400 transition hover:text-brand-700"
                            >
                              Open <ArrowUpRight className="h-2.5 w-2.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
                <div className="border-t border-ink-200/60 px-3 py-2 text-[9px] text-ink-400">
                  Avg score{' '}
                  <span className="font-bold text-ink-600">
                    {columnLeads.length > 0
                      ? Math.round(columnLeads.reduce((sum, lead) => sum + lead.score, 0) / columnLeads.length)
                      : 0}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No leads match these filters"
          description="Clear the search or filters to see your pipeline."
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setQuery('');
                setCity('All');
              }}
            >
              Clear filters
            </Button>
          }
        />
      ) : null}

      <LeadFormModal open={addOpen} onClose={() => setAddOpen(false)} />
    </div>
  );
}
