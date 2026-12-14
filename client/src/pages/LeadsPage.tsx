import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Archive,
  ArchiveRestore,
  ArrowUpDown,
  CalendarClock,
  Download,
  Edit3,
  Eye,
  Filter,
  MoreHorizontal,
  Plus,
  Search,
  Trash2,
  UsersRound,
  Target,
  Trophy,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Phone,
  X,
} from 'lucide-react';
import type { Lead, LeadStatus, City } from '@/types';
import { CITIES, LEAD_SOURCES, LEAD_STATUSES } from '@/types';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Checkbox, Input, Select } from '@/components/ui/Form';
import { StatusBadge, ScoreBadge } from '@/components/ui/Badge';
import { Popover, MenuItem, MenuSeparator } from '@/components/ui/Popover';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState, NoResults } from '@/components/ui/Feedback';
import { LeadFormModal } from '@/components/leads/LeadFormModal';
import { StatusMenu } from '@/components/leads/StatusMenu';
import { useAppData } from '@/context/AppDataContext';
import { useToast } from '@/context/ToastContext';
import { getLeadMetrics } from '@/lib/selectors';
import { cn, formatDate, formatNumber, formatRelative, percent } from '@/lib/utils';
import { exportLeadsCsv } from '@/services/csvService';

type SortKey = 'score' | 'newest' | 'name' | 'contacted';

const PAGE_SIZE = 10;

export function LeadsPage() {
  const { leads, settings, changeStatus, bulkUpdateStatus, bulkDelete, archiveLead } = useAppData();
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<'All' | LeadStatus>(
    (searchParams.get('status') as LeadStatus) || 'All',
  );
  const [city, setCity] = useState<'All' | City>('All');
  const [source, setSource] = useState('All');
  const [sort, setSort] = useState<SortKey>('score');
  const [showArchived, setShowArchived] = useState(false);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [addOpen, setAddOpen] = useState(false);
  const [editLead, setEditLead] = useState<Lead | null>(null);
  const [deleteState, setDeleteState] = useState<{ ids: string[]; label: string } | null>(null);
  const [bulkStatus, setBulkStatus] = useState<LeadStatus | ''>('');

  useEffect(() => {
    const param = searchParams.get('status') as LeadStatus | null;
    setStatus(param && LEAD_STATUSES.includes(param) ? param : 'All');
  }, [searchParams]);

  useEffect(() => {
    setPage(1);
  }, [query, status, city, source, sort, showArchived]);

  const activeLeads = useMemo(() => leads.filter((lead) => !lead.archivedAt), [leads]);
  const archivedLeads = useMemo(() => leads.filter((lead) => Boolean(lead.archivedAt)), [leads]);
  const metrics = useMemo(() => getLeadMetrics(activeLeads), [activeLeads]);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const pool = showArchived ? archivedLeads : activeLeads;
    return pool
      .filter((lead) => {
        if (status !== 'All' && lead.status !== status) return false;
        if (city !== 'All' && lead.city !== city) return false;
        if (source !== 'All' && lead.source !== source) return false;
        if (!normalized) return true;
        return [
          lead.name,
          lead.category,
          lead.city,
          lead.area,
          lead.address,
          lead.phone,
          lead.email,
          lead.source,
          lead.notes.map((note) => note.body).join(' '),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(normalized);
      })
      .sort((a, b) => {
        if (sort === 'score') return b.score - a.score;
        if (sort === 'newest') return new Date(b.discoveredAt).getTime() - new Date(a.discoveredAt).getTime();
        if (sort === 'contacted') {
          const aTime = a.lastContactedAt ? new Date(a.lastContactedAt).getTime() : 0;
          const bTime = b.lastContactedAt ? new Date(b.lastContactedAt).getTime() : 0;
          return bTime - aTime;
        }
        return a.name.localeCompare(b.name);
      });
  }, [activeLeads, archivedLeads, showArchived, query, status, city, source, sort]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const allOnPageSelected = pageItems.length > 0 && pageItems.every((lead) => selected.includes(lead.id));
  const someOnPageSelected = pageItems.some((lead) => selected.includes(lead.id));

  const updateStatusFilter = (next: 'All' | LeadStatus) => {
    setStatus(next);
    const params = new URLSearchParams(searchParams);
    if (next === 'All') params.delete('status');
    else params.set('status', next);
    setSearchParams(params, { replace: true });
  };

  const toggleAllOnPage = (checked: boolean) => {
    const ids = pageItems.map((lead) => lead.id);
    setSelected((current) =>
      checked ? Array.from(new Set([...current, ...ids])) : current.filter((id) => !ids.includes(id)),
    );
  };

  const clearFilters = () => {
    setQuery('');
    setStatus('All');
    setCity('All');
    setSource('All');
    setSort('score');
    setSearchParams({}, { replace: true });
  };

  const handleExport = (items: Lead[] = selected.length > 0 ? leads.filter((lead) => selected.includes(lead.id)) : filtered) => {
    if (items.length === 0) {
      toast.error('Nothing to export', 'Adjust your filters or select leads first.');
      return;
    }
    exportLeadsCsv(items, settings.export);
    toast.success('Leads exported', `${items.length} leads downloaded as CSV.`);
  };

  const handleBulkStatus = () => {
    if (!bulkStatus || selected.length === 0) return;
    bulkUpdateStatus(selected, bulkStatus);
    toast.success('Status updated', `${selected.length} leads moved to ${bulkStatus}.`);
    setBulkStatus('');
  };

  const confirmDelete = () => {
    if (!deleteState) return;
    bulkDelete(deleteState.ids);
    setSelected((current) => current.filter((id) => !deleteState.ids.includes(id)));
    toast.success('Lead deleted', `${deleteState.label} removed from the workspace.`);
    setDeleteState(null);
  };

  const handleArchive = (id: string, archived: boolean) => {
    archiveLead(id, archived);
    setSelected((current) => current.filter((item) => item !== id));
    toast.success(
      archived ? 'Lead archived' : 'Lead restored',
      archived
        ? 'It is hidden from the active pipeline but can be restored any time.'
        : 'The lead is back in your active pipeline.',
    );
  };

  const handleBulkArchive = () => {
    if (selected.length === 0) return;
    const archived = !showArchived;
    selected.forEach((id) => archiveLead(id, archived));
    toast.success(
      archived ? 'Leads archived' : 'Leads restored',
      `${selected.length} lead${selected.length === 1 ? '' : 's'} ${
        archived ? 'moved to the archive' : 'returned to the pipeline'
      }.`,
    );
    setSelected([]);
  };

  const activeFilters = [status !== 'All', city !== 'All', source !== 'All', Boolean(query)].filter(
    Boolean,
  ).length;

  return (
    <div className="page-enter space-y-5">
      <PageHeader
        title="Leads"
        subtitle={`${metrics.total} restaurants in your CRM · ${metrics.byStatus.New} new · ${metrics.byStatus.Converted} converted`}
        actions={
          <>
            <Button
              variant="secondary"
              icon={<Download className="h-4 w-4" />}
              onClick={() => handleExport()}
            >
              Export CSV
            </Button>
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setAddOpen(true)}>
              Add lead
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          {
            label: 'Total leads',
            value: metrics.total,
            icon: UsersRound,
            tone: 'bg-sky-50 text-sky-600',
            onClick: () => updateStatusFilter('All'),
            hint: `${metrics.withPhone} with phone numbers`,
          },
          {
            label: 'New leads',
            value: metrics.byStatus.New,
            icon: Sparkles,
            tone: 'bg-indigo-50 text-indigo-600',
            onClick: () => updateStatusFilter('New'),
            hint: 'Awaiting first contact',
          },
          {
            label: 'High potential',
            value: metrics.highPotential,
            icon: Target,
            tone: 'bg-emerald-50 text-emerald-600',
            onClick: () => setSort('score'),
            hint: `Avg score ${metrics.averageScore}/100`,
          },
          {
            label: 'Converted',
            value: metrics.byStatus.Converted,
            icon: Trophy,
            tone: 'bg-brand-50 text-brand-600',
            onClick: () => updateStatusFilter('Converted'),
            hint: `${metrics.conversionRate}% conversion rate`,
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.label}
              type="button"
              onClick={item.onClick}
              className="flex items-center gap-3 rounded-2xl border border-ink-200/70 bg-white p-4 text-left shadow-card transition hover:-translate-y-0.5 hover:border-ink-300 hover:shadow-float"
            >
              <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', item.tone)}>
                <Icon className="h-4 w-4" />
              </span>
              <span className="min-w-0">
                <span className="block font-display text-xl font-extrabold tabular-nums leading-none text-ink-950">
                  {item.value}
                </span>
                <span className="mt-1 block text-[10px] font-semibold text-ink-500">{item.label}</span>
                <span className="mt-0.5 block truncate text-[9px] text-ink-400">{item.hint}</span>
              </span>
            </button>
          );
        })}
      </div>

      <Card>
        <div className="flex flex-col gap-2.5 border-b border-ink-100 p-4 lg:flex-row lg:items-center">
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search name, phone, city or note…"
            icon={<Search className="h-4 w-4" />}
            className="lg:max-w-sm"
          />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:ml-auto">
            <Select
              value={status}
              onChange={(event) => updateStatusFilter(event.target.value as 'All' | LeadStatus)}
              className="h-10 text-xs"
              aria-label="Filter by status"
            >
              <option value="All">All statuses</option>
              {LEAD_STATUSES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </Select>
            <Select
              value={city}
              onChange={(event) => setCity(event.target.value as 'All' | City)}
              className="h-10 text-xs"
              aria-label="Filter by city"
            >
              <option value="All">All cities</option>
              {CITIES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </Select>
            <Select
              value={source}
              onChange={(event) => setSource(event.target.value)}
              className="h-10 text-xs"
              aria-label="Filter by source"
            >
              <option value="All">All sources</option>
              {LEAD_SOURCES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-b border-ink-100 bg-ink-50/40 px-4 py-2.5">
          <span className="flex items-center gap-1.5 text-[10px] font-semibold text-ink-500">
            <Filter className="h-3 w-3" />
            {filtered.length} result{filtered.length === 1 ? '' : 's'}
            {activeFilters > 0 ? ` · ${activeFilters} filter${activeFilters === 1 ? '' : 's'} active` : ''}
          </span>
          <button
            type="button"
            onClick={() => {
              setShowArchived((value) => !value);
              setSelected([]);
              setPage(1);
            }}
            className={cn(
              'flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold transition',
              showArchived
                ? 'bg-ink-950 text-white'
                : 'text-ink-500 hover:bg-ink-100 hover:text-ink-800',
            )}
            aria-pressed={showArchived}
          >
            {showArchived ? <ArchiveRestore className="h-3 w-3" /> : <Archive className="h-3 w-3" />}
            {showArchived ? 'Showing archived' : `Archived (${archivedLeads.length})`}
          </button>
          <div className="ml-auto flex items-center gap-2">
            <span className="flex items-center gap-1 text-[10px] text-ink-400">
              <ArrowUpDown className="h-3 w-3" /> Sort
            </span>
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value as SortKey)}
              className="rounded-lg border border-ink-200 bg-white px-2 py-1 text-[10px] font-medium text-ink-700 focus:border-brand-400 focus:outline-none"
            >
              <option value="score">Highest score</option>
              <option value="newest">Newest discovered</option>
              <option value="contacted">Recently contacted</option>
              <option value="name">Name A–Z</option>
            </select>
            {activeFilters > 0 ? (
              <button
                type="button"
                onClick={clearFilters}
                className="flex items-center gap-1 text-[10px] font-semibold text-ink-500 hover:text-brand-700"
              >
                <X className="h-3 w-3" /> Clear
              </button>
            ) : null}
          </div>
        </div>

        {selected.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 border-b border-brand-200 bg-brand-50 px-4 py-2.5">
            <span className="text-[11px] font-bold text-brand-800">{selected.length} selected</span>
            <span className="hidden h-4 w-px bg-brand-200 sm:block" />
            <div className="flex items-center gap-1.5">
              <select
                value={bulkStatus}
                onChange={(event) => setBulkStatus(event.target.value as LeadStatus | '')}
                className="rounded-lg border border-brand-200 bg-white px-2 py-1 text-[10px] font-medium text-ink-700"
              >
                <option value="">Change status…</option>
                {LEAD_STATUSES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!bulkStatus}
                onClick={handleBulkStatus}
                className="rounded-lg bg-ink-950 px-2.5 py-1 text-[10px] font-semibold text-white disabled:opacity-40"
              >
                Apply
              </button>
            </div>
            <div className="ml-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleExport(leads.filter((lead) => selected.includes(lead.id)))}
                className="flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold text-brand-800 hover:bg-brand-100"
              >
                <Download className="h-3 w-3" /> Export
              </button>
              <button
                type="button"
                onClick={handleBulkArchive}
                className="flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold text-ink-700 hover:bg-ink-200"
              >
                {showArchived ? (
                  <ArchiveRestore className="h-3 w-3" />
                ) : (
                  <Archive className="h-3 w-3" />
                )}
                {showArchived ? 'Restore' : 'Archive'}
              </button>
              <button
                type="button"
                onClick={() =>
                  setDeleteState({
                    ids: selected,
                    label: `${selected.length} selected lead${selected.length === 1 ? '' : 's'}`,
                  })
                }
                className="flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold text-rose-700 hover:bg-rose-100"
              >
                <Trash2 className="h-3 w-3" /> Delete
              </button>
              <button
                type="button"
                onClick={() => setSelected([])}
                className="rounded-lg p-1 text-brand-700 hover:bg-brand-100"
                aria-label="Clear selection"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ) : null}

        {filtered.length === 0 ? (
          <div className="p-5">
            <NoResults query={query} onClear={clearFilters} />
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full min-w-[980px] text-left">
                <thead>
                  <tr className="border-b border-ink-100 bg-white text-[9px] font-bold uppercase tracking-widest text-ink-400">
                    <th className="w-10 px-4 py-2.5">
                      <Checkbox
                        checked={allOnPageSelected}
                        indeterminate={someOnPageSelected && !allOnPageSelected}
                        onChange={toggleAllOnPage}
                      />
                    </th>
                    <th className="px-2 py-2.5">Restaurant</th>
                    <th className="px-2 py-2.5">Location</th>
                    <th className="px-2 py-2.5">Status</th>
                    <th className="px-2 py-2.5">Score</th>
                    <th className="px-2 py-2.5">Last contact</th>
                    <th className="w-12 px-4 py-2.5" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {pageItems.map((lead) => {
                    return (
                      <tr
                        key={lead.id}
                        onClick={() => navigate(`/leads/${lead.id}`)}
                        className="group cursor-pointer bg-white transition hover:bg-ink-50/60"
                      >
                        <td className="px-4 py-3" onClick={(event) => event.stopPropagation()}>
                          <Checkbox
                            checked={selected.includes(lead.id)}
                            onChange={(checked) =>
                              setSelected((current) =>
                                checked ? [...current, lead.id] : current.filter((id) => id !== lead.id),
                              )
                            }
                          />
                        </td>
                        <td className="px-2 py-3">
                          <div className="flex items-center gap-2.5">
                            <span
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-500 text-[10px] font-bold text-white"
                            >
                              {lead.name.slice(0, 2).toUpperCase()}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-ink-900 group-hover:text-brand-700">
                                {lead.name}
                              </p>
                              <p className="truncate text-[10px] text-ink-400">
                                {lead.category} · {formatNumber(lead.reviewCount)} reviews
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-2 py-3">
                          <p className="text-[11px] font-medium text-ink-700">{lead.city}</p>
                          <p className="text-[10px] text-ink-400">{lead.area ?? '—'}</p>
                        </td>
                        <td className="px-2 py-3" onClick={(event) => event.stopPropagation()}>
                          <StatusMenu status={lead.status} onChange={(next) => changeStatus(lead.id, next)} />
                        </td>
                        <td className="px-2 py-3">
                          <ScoreBadge score={lead.score} />
                        </td>
                        <td className="px-2 py-3">
                          <p className="text-[10px] text-ink-500">
                            {lead.lastContactedAt ? formatRelative(lead.lastContactedAt) : 'Never'}
                          </p>
                          {lead.nextFollowUpAt ? (
                            <p
                              className={cn(
                                'flex items-center gap-1 text-[9px] font-semibold',
                                new Date(lead.nextFollowUpAt).getTime() < Date.now()
                                  ? 'text-rose-600'
                                  : 'text-brand-700',
                              )}
                            >
                              <CalendarClock className="h-2.5 w-2.5" />
                              {formatDate(lead.nextFollowUpAt)}
                            </p>
                          ) : (
                            <p className="text-[9px] text-ink-400">Added {formatDate(lead.discoveredAt)}</p>
                          )}
                        </td>
                        <td className="px-4 py-3" onClick={(event) => event.stopPropagation()}>
                          <Popover
                            trigger={({ toggle }) => (
                              <button
                                type="button"
                                onClick={toggle}
                                className="rounded-lg p-1.5 text-ink-400 transition hover:bg-ink-100 hover:text-ink-800"
                                aria-label="Lead actions"
                              >
                                <MoreHorizontal className="h-4 w-4" />
                              </button>
                            )}
                          >
                            {({ close }) => (
                              <>
                                <MenuItem
                                  icon={<Eye className="h-3.5 w-3.5" />}
                                  onClick={() => {
                                    navigate(`/leads/${lead.id}`);
                                    close();
                                  }}
                                >
                                  View profile
                                </MenuItem>
                                <MenuItem
                                  icon={<Edit3 className="h-3.5 w-3.5" />}
                                  onClick={() => {
                                    setEditLead(lead);
                                    close();
                                  }}
                                >
                                  Edit lead
                                </MenuItem>
                                <MenuItem
                                  icon={<Phone className="h-3.5 w-3.5" />}
                                  onClick={() => {
                                    navigate(`/leads/${lead.id}`);
                                    close();
                                  }}
                                >
                                  Log contact
                                </MenuItem>
                                <MenuItem
                                  icon={
                                    lead.archivedAt ? (
                                      <ArchiveRestore className="h-3.5 w-3.5" />
                                    ) : (
                                      <Archive className="h-3.5 w-3.5" />
                                    )
                                  }
                                  onClick={() => {
                                    handleArchive(lead.id, !lead.archivedAt);
                                    close();
                                  }}
                                >
                                  {lead.archivedAt ? 'Restore lead' : 'Archive lead'}
                                </MenuItem>
                                <MenuSeparator />
                                <MenuItem
                                  danger
                                  icon={<Trash2 className="h-3.5 w-3.5" />}
                                  onClick={() => {
                                    setDeleteState({ ids: [lead.id], label: lead.name });
                                    close();
                                  }}
                                >
                                  Delete lead
                                </MenuItem>
                              </>
                            )}
                          </Popover>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="divide-y divide-ink-100 lg:hidden">
              {pageItems.map((lead) => {
                return (
                  <div key={lead.id} className="p-4">
                    <div className="flex items-start gap-3">
                      <Checkbox
                        checked={selected.includes(lead.id)}
                        onChange={(checked) =>
                          setSelected((current) =>
                            checked ? [...current, lead.id] : current.filter((id) => id !== lead.id),
                          )
                        }
                      />
                      <button
                        type="button"
                        onClick={() => navigate(`/leads/${lead.id}`)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="truncate text-xs font-bold text-ink-900">{lead.name}</p>
                        <p className="mt-0.5 text-[10px] text-ink-400">
                          {lead.category} · {lead.area ? `${lead.area}, ` : ''}
                          {lead.city}
                        </p>
                      </button>
                      <ScoreBadge score={lead.score} />
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center gap-2 pl-7">
                      <StatusMenu status={lead.status} onChange={(next) => changeStatus(lead.id, next)} compact />
                      <span className="flex items-center gap-1 text-[10px] text-ink-400">
                        <MapPin className="h-3 w-3" /> {lead.city}
                      </span>
                      <span className="text-[10px] text-ink-400">
                        {lead.lastContactedAt ? formatRelative(lead.lastContactedAt) : 'Not contacted'}
                      </span>
                    </div>
                    <div className="mt-2.5 flex items-center justify-between gap-2 pl-7">
                      <span className="text-[10px] text-ink-400">{lead.source}</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setEditLead(lead)}
                          className="rounded-lg p-1.5 text-ink-400 hover:bg-ink-100 hover:text-ink-800"
                          aria-label="Edit lead"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteState({ ids: [lead.id], label: lead.name })}
                          className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-50 hover:text-rose-600"
                          aria-label="Delete lead"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-col items-center justify-between gap-3 border-t border-ink-100 px-4 py-3 sm:flex-row">
              <p className="text-[10px] text-ink-400">
                Showing <span className="font-semibold text-ink-700">{(safePage - 1) * PAGE_SIZE + 1}</span>–
                <span className="font-semibold text-ink-700">
                  {Math.min(safePage * PAGE_SIZE, filtered.length)}
                </span>{' '}
                of <span className="font-semibold text-ink-700">{filtered.length}</span> leads
              </p>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={safePage === 1}
                  onClick={() => setPage(safePage - 1)}
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-ink-200 text-ink-500 transition hover:bg-ink-50 disabled:opacity-40"
                  aria-label="Previous page"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                {Array.from({ length: totalPages }).map((_, index) => {
                  const pageNumber = index + 1;
                  if (totalPages > 7 && Math.abs(pageNumber - safePage) > 1 && pageNumber !== 1 && pageNumber !== totalPages) {
                    if (pageNumber === 2 || pageNumber === totalPages - 1) {
                      return (
                        <span key={pageNumber} className="px-1 text-[10px] text-ink-300">
                          …
                        </span>
                      );
                    }
                    return null;
                  }
                  return (
                    <button
                      key={pageNumber}
                      type="button"
                      onClick={() => setPage(pageNumber)}
                      className={cn(
                        'flex h-7 min-w-7 items-center justify-center rounded-lg px-1.5 text-[10px] font-semibold transition',
                        pageNumber === safePage
                          ? 'bg-ink-950 text-white'
                          : 'border border-ink-200 text-ink-500 hover:bg-ink-50',
                      )}
                    >
                      {pageNumber}
                    </button>
                  );
                })}
                <button
                  type="button"
                  disabled={safePage === totalPages}
                  onClick={() => setPage(safePage + 1)}
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-ink-200 text-ink-500 transition hover:bg-ink-50 disabled:opacity-40"
                  aria-label="Next page"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </Card>

      <LeadFormModal open={addOpen} onClose={() => setAddOpen(false)} />
      <LeadFormModal
        open={Boolean(editLead)}
        lead={editLead ?? undefined}
        onClose={() => setEditLead(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteState)}
        onClose={() => setDeleteState(null)}
        onConfirm={confirmDelete}
        title="Delete lead?"
        description={`This will permanently remove ${deleteState?.label ?? 'the selected lead'}. Activity history and notes will be lost. This action cannot be undone.`}
        confirmLabel="Delete lead"
      />
    </div>
  );
}
