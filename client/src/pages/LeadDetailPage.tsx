import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CircleMarker, MapContainer, Popup, TileLayer } from 'react-leaflet';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Building2,
  CalendarClock,
  CalendarDays,
  Clock3,
  Edit3,
  ExternalLink,
  Globe,
  Mail,
  MapPin,
  MessageCircle,
  Navigation,
  Phone,
  Plus,
  Save,
  Send,
  Sparkles,
  Star,
  Target,
  Trash2,
  UserRound,
  UsersRound,
} from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge, CategoryBadge, StatusBadge } from '@/components/ui/Badge';
import { ScoreRing } from '@/components/ui/ScoreRing';
import { Avatar } from '@/components/ui/Avatar';
import { Textarea } from '@/components/ui/Form';
import { EmptyState } from '@/components/ui/Feedback';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { LeadFormModal } from '@/components/leads/LeadFormModal';
import { StatusMenu } from '@/components/leads/StatusMenu';
import { ActivityIcon } from '@/components/leads/ActivityIcon';
import { ResearchPanel } from '@/components/research/ResearchPanel';
import { EmailFinder } from '@/components/leads/EmailFinder';
import { useAppData } from '@/context/AppDataContext';
import { useToast } from '@/context/ToastContext';
import { scoreLead } from '@/services/leadScoringService';
import { SCORE_TIERS } from '@/lib/constants';
import { MAP_TILE_ATTRIBUTION, MAP_TILE_MAX_ZOOM, MAP_TILE_URL } from '@/lib/mapTiles';
import { cn, formatDate, formatDateTime, formatNumber, formatRelative, percent, phoneDigits, scoreTone } from '@/lib/utils';

export function LeadDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const toast = useToast();
  const {
    leads,
    settings,
    updateLead,
    deleteLead,
    changeStatus,
    addNote,
    deleteNote,
    logContact,
    archiveLead,
    setFollowUp,
  } = useAppData();
  const lead = leads.find((item) => item.id === id);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [followUpDate, setFollowUpDate] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [noteToDelete, setNoteToDelete] = useState<string | null>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);

  const scoring = useMemo(
    () => (lead ? scoreLead(lead, settings.scoring) : null),
    [lead, settings.scoring],
  );

  useEffect(() => {
    setFollowUpDate(lead?.nextFollowUpAt ? lead.nextFollowUpAt.slice(0, 10) : '');
  }, [lead?.id, lead?.nextFollowUpAt]);

  if (!lead || !scoring) {
    return (
      <div className="page-enter">
        <EmptyState
          icon={<UsersRound className="h-5 w-5" />}
          title="Lead not found"
          description="This lead may have been deleted or the link is incorrect."
          action={
            <Link to="/leads">
              <Button variant="secondary" icon={<ArrowLeft className="h-4 w-4" />}>
                Back to leads
              </Button>
            </Link>
          }
        />
      </div>
    );
  }

  const tier = SCORE_TIERS[scoring.tier];
  const waNumber = phoneDigits(lead.phone);
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${lead.lat},${lead.lng}`;
  const sortedNotes = [...lead.notes].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
  const sortedActivities = [...lead.activities].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  const handleAddNote = () => {
    if (!noteBody.trim()) {
      toast.error('Note is empty', 'Write a note before saving.');
      return;
    }
    const result = addNote(lead.id, noteBody);
    if (result.ok) {
      setNoteBody('');
      toast.success('Note added', 'The note was saved to this lead.');
    } else {
      toast.error('Could not add note', result.error);
    }
  };

  const handleDelete = () => {
    deleteLead(lead.id);
    toast.success('Lead deleted', `${lead.name} was removed from the workspace.`);
    navigate('/leads');
  };

  const handleArchive = () => {
    const archived = !lead.archivedAt;
    archiveLead(lead.id, archived);
    toast.success(
      archived ? 'Lead archived' : 'Lead restored',
      archived
        ? 'It is hidden from the active list but can be restored any time.'
        : 'The lead is back in your active pipeline.',
    );
  };

  const handleFollowUp = () => {
    setFollowUp(lead.id, followUpDate || undefined);
    toast.success(
      followUpDate ? 'Follow-up scheduled' : 'Follow-up cleared',
      followUpDate ? `Next follow-up is ${formatDate(followUpDate)}.` : 'No follow-up date is set.',
    );
  };

  return (
    <div className="page-enter space-y-5">
      <div className="flex items-center gap-2 text-[11px] text-ink-400">
        <Link to="/leads" className="flex items-center gap-1 font-medium transition hover:text-brand-700">
          <ArrowLeft className="h-3.5 w-3.5" /> Leads
        </Link>
        <span>/</span>
        <span className="truncate font-semibold text-ink-700">{lead.name}</span>
      </div>

      <PageHeader
        eyebrow={
          <div className="flex flex-wrap items-center gap-2">
            <CategoryBadge category={lead.category} />
            <Badge tone="neutral">{lead.source}</Badge>
            {lead.archivedAt ? <Badge tone="neutral">Archived</Badge> : null}
            {lead.source === 'Google Places (Demo)' ? <Badge tone="brand">DEMO DATA</Badge> : null}
          </div>
        }
        title={lead.name}
        subtitle={`${lead.area ? `${lead.area}, ` : ''}${lead.city} · Discovered ${formatDate(lead.discoveredAt)} · ${formatNumber(lead.reviewCount)} reviews`}
        actions={
          <>
            <Button variant="secondary" icon={<Edit3 className="h-4 w-4" />} onClick={() => setEditOpen(true)}>
              Edit lead
            </Button>
            <Button
              variant="secondary"
              icon={
                lead.archivedAt ? (
                  <ArchiveRestore className="h-4 w-4" />
                ) : (
                  <Archive className="h-4 w-4" />
                )
              }
              onClick={handleArchive}
            >
              {lead.archivedAt ? 'Restore' : 'Archive'}
            </Button>
            <Button variant="danger" icon={<Trash2 className="h-4 w-4" />} onClick={() => setDeleteOpen(true)}>
              Delete
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <Card>
            <CardHeader
              title="Restaurant & contact"
              subtitle="Everything you need to reach this venue"
              icon={<Building2 className="h-4 w-4" />}
              action={
                <div className="flex items-center gap-2">
                  <span className="flex items-center gap-1 rounded-md bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-700">
                    <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
                    {lead.rating.toFixed(1)}
                  </span>
                  <StatusMenu status={lead.status} onChange={(next) => changeStatus(lead.id, next)} />
                </div>
              }
            />
            <CardBody className="pt-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-ink-100 bg-ink-50/50 p-3">
                  <p className="text-[9px] font-bold uppercase tracking-widest text-ink-400">Phone</p>
                  <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-ink-800">
                    <Phone className="h-3.5 w-3.5 shrink-0 text-ink-400" />
                    {lead.phone ?? 'No phone available'}
                  </p>
                </div>
                <div className="rounded-xl border border-ink-100 bg-ink-50/50 p-3">
                  <p className="text-[9px] font-bold uppercase tracking-widest text-ink-400">Email</p>
                  <p className="mt-1 flex items-center gap-1.5 truncate text-xs font-medium text-ink-800">
                    <Mail className="h-3.5 w-3.5 shrink-0 text-ink-400" />
                    {lead.email ?? 'No email available'}
                  </p>
                </div>
                <div className="rounded-xl border border-ink-100 bg-ink-50/50 p-3">
                  <p className="text-[9px] font-bold uppercase tracking-widest text-ink-400">Website</p>
                  <p className="mt-1 flex items-center gap-1.5 truncate text-xs font-medium text-ink-800">
                    <Globe className="h-3.5 w-3.5 shrink-0 text-ink-400" />
                    {lead.website ?? 'No website available'}
                  </p>
                </div>
                <div className="rounded-xl border border-ink-100 bg-ink-50/50 p-3">
                  <p className="text-[9px] font-bold uppercase tracking-widest text-ink-400">Address</p>
                  <p className="mt-1 flex items-start gap-1.5 text-xs font-medium text-ink-800">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-400" />
                    {lead.address}
                  </p>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <a
                  href={lead.phone ? `tel:${lead.phone}` : undefined}
                  onClick={() => lead.phone && logContact(lead.id, 'call')}
                  className={!lead.phone ? 'pointer-events-none opacity-40' : ''}
                >
                  <Button size="sm" variant="primary" icon={<Phone className="h-3.5 w-3.5" />}>
                    Call
                  </Button>
                </a>
                <a
                  href={waNumber ? `https://wa.me/${waNumber}` : undefined}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => waNumber && logContact(lead.id, 'whatsapp')}
                  className={!waNumber ? 'pointer-events-none opacity-40' : ''}
                >
                  <Button size="sm" variant="secondary" icon={<MessageCircle className="h-3.5 w-3.5" />}>
                    WhatsApp
                  </Button>
                </a>
                <a
                  href={lead.website}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => lead.website && logContact(lead.id, 'website')}
                  className={!lead.website ? 'pointer-events-none opacity-40' : ''}
                >
                  <Button size="sm" variant="secondary" icon={<Globe className="h-3.5 w-3.5" />}>
                    Open website
                  </Button>
                </a>
                <a href={mapsUrl} target="_blank" rel="noreferrer">
                  <Button size="sm" variant="outline" icon={<Navigation className="h-3.5 w-3.5" />}>
                    Open in Google Maps
                  </Button>
                </a>
                <Button
                  size="sm"
                  variant="outline"
                  icon={<Plus className="h-3.5 w-3.5" />}
                  onClick={() => {
                    noteRef.current?.focus();
                    noteRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  }}
                >
                  Add note
                </Button>
              </div>
            </CardBody>
          </Card>

          <EmailFinder
            kind="lead"
            id={lead.id}
            name={lead.name}
            currentEmail={lead.email}
          />

          <ResearchPanel lead={lead} />

          <Card>
            <CardHeader
              title="Notes"
              subtitle={`${sortedNotes.length} note${sortedNotes.length === 1 ? '' : 's'} on this lead`}
              icon={<Edit3 className="h-4 w-4" />}
            />
            <CardBody className="pt-4">
              <div className="rounded-xl border border-ink-200 bg-white p-2">
                <Textarea
                  ref={noteRef}
                  value={noteBody}
                  onChange={(event) => setNoteBody(event.target.value)}
                  placeholder="Add context from a call, meeting, demo or site visit…"
                  className="min-h-[80px] border-0 shadow-none focus:ring-0"
                />
                <div className="flex items-center justify-between gap-2 border-t border-ink-100 px-1 pt-2">
                  <p className="text-[10px] text-ink-400">Saved as {settings.profile.name}</p>
                  <Button
                    size="sm"
                    variant="primary"
                    icon={<Send className="h-3.5 w-3.5" />}
                    onClick={handleAddNote}
                    disabled={!noteBody.trim()}
                  >
                    Add note
                  </Button>
                </div>
              </div>

              {sortedNotes.length === 0 ? (
                <EmptyState
                  compact
                  icon={<Edit3 className="h-5 w-5" />}
                  title="No notes yet"
                  description="Capture the first conversation so you have context next time."
                  className="mt-4"
                />
              ) : (
                <div className="mt-4 space-y-2.5">
                  {sortedNotes.map((note) => (
                    <div key={note.id} className="group rounded-xl border border-ink-100 bg-white p-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Avatar name={note.author} size="xs" color="#0b1220" />
                          <div>
                            <p className="text-[10px] font-semibold text-ink-800">{note.author}</p>
                            <p className="text-[9px] text-ink-400">
                              {formatDateTime(note.createdAt)} · {formatRelative(note.createdAt)}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setNoteToDelete(note.id)}
                          className="rounded-lg p-1 text-ink-300 opacity-0 transition hover:bg-rose-50 hover:text-rose-500 group-hover:opacity-100"
                          aria-label="Delete note"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-ink-600">{note.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Activity history"
              subtitle="Calls, status changes and notes"
              icon={<Clock3 className="h-4 w-4" />}
            />
            <CardBody className="pt-4">
              <div className="relative space-y-4 before:absolute before:bottom-2 before:left-[15px] before:top-2 before:w-px before:bg-ink-100">
                {sortedActivities.map((activity) => (
                  <div key={activity.id} className="relative flex items-start gap-3">
                    <div className="relative z-10">
                      <ActivityIcon type={activity.type} />
                    </div>
                    <div className="min-w-0 flex-1 pt-0.5">
                      <p className="text-[11px] font-medium text-ink-800">{activity.message}</p>
                      <p className="mt-0.5 text-[9px] text-ink-400">
                        {activity.actor} · {formatDateTime(activity.createdAt)} · {formatRelative(activity.createdAt)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </CardBody>
          </Card>
        </div>

        <aside className="space-y-4">
          <Card>
            <CardBody className="text-center">
              <p className="text-[9px] font-bold uppercase tracking-widest text-ink-400">Lead score</p>
              <div className="mt-2 flex justify-center">
                <ScoreRing score={lead.score} size={100} strokeWidth={8} />
              </div>
              <span
                className="mt-2 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold"
                style={{ backgroundColor: `${tier.hex}18`, color: tier.hex }}
              >
                <Sparkles className="h-3 w-3" />
                {tier.label}
              </span>
              <p className="mt-2 text-[10px] leading-relaxed text-ink-400">
                Weighted from rating, reviews, contactability, category fit and completeness.
              </p>
              <div className="mt-4 space-y-2 text-left">
                {(
                  [
                    ['Rating', scoring.breakdown.rating, settings.scoring.rating],
                    ['Reviews', scoring.breakdown.reviews, settings.scoring.reviews],
                    ['Contactability', scoring.breakdown.contact, settings.scoring.contact],
                    ['Category fit', scoring.breakdown.category, settings.scoring.category],
                    ['Completeness', scoring.breakdown.completeness, settings.scoring.completeness],
                  ] as const
                ).map(([label, value, max]) => (
                  <div key={label}>
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-ink-500">{label}</span>
                      <span className="font-semibold tabular-nums text-ink-800">
                        {value.toFixed(1)} / {max}
                      </span>
                    </div>
                    <div className="mt-1 h-1 overflow-hidden rounded-full bg-ink-100">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${max > 0 ? (value / max) * 100 : 0}%`,
                          backgroundColor:
                            scoreTone(lead.score) === 'high'
                              ? '#10b981'
                              : scoreTone(lead.score) === 'medium'
                                ? '#f59e0b'
                                : '#94a3b8',
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Pipeline details" icon={<Target className="h-4 w-4" />} />
            <CardBody className="space-y-3 pt-4">
              <div>
                <p className="mb-1 text-[9px] font-bold uppercase tracking-widest text-ink-400">Status</p>
                <StatusMenu status={lead.status} onChange={(next) => changeStatus(lead.id, next)} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl bg-ink-50 p-2.5">
                  <p className="text-[9px] font-bold uppercase tracking-widest text-ink-400">Discovered</p>
                  <p className="mt-1 text-[11px] font-semibold text-ink-800">{formatDate(lead.discoveredAt)}</p>
                </div>
                <div className="rounded-xl bg-ink-50 p-2.5">
                  <p className="text-[9px] font-bold uppercase tracking-widest text-ink-400">Last contact</p>
                  <p className="mt-1 text-[11px] font-semibold text-ink-800">
                    {lead.lastContactedAt ? formatRelative(lead.lastContactedAt) : 'Never'}
                  </p>
                </div>
                <div className="rounded-xl bg-ink-50 p-2.5">
                  <p className="text-[9px] font-bold uppercase tracking-widest text-ink-400">Source</p>
                  <p className="mt-1 truncate text-[11px] font-semibold text-ink-800">{lead.source}</p>
                </div>
                <div className="rounded-xl bg-ink-50 p-2.5">
                  <p className="text-[9px] font-bold uppercase tracking-widest text-ink-400">Reviews</p>
                  <p className="mt-1 text-[11px] font-semibold text-ink-800">{formatNumber(lead.reviewCount)}</p>
                </div>
              </div>
              <div className="rounded-xl border border-ink-100 p-2.5">
                <p className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-widest text-ink-400">
                  <CalendarClock className="h-3 w-3" /> Next follow-up
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <input
                    type="date"
                    value={followUpDate}
                    onChange={(event) => setFollowUpDate(event.target.value)}
                    className="h-8 rounded-lg border border-ink-200 bg-white px-2 text-[11px] text-ink-700 focus:border-brand-400 focus:outline-none"
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<Save className="h-3 w-3" />}
                    onClick={handleFollowUp}
                  >
                    Save
                  </Button>
                  {lead.nextFollowUpAt ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setFollowUpDate('');
                        setFollowUp(lead.id, undefined);
                        toast.info('Follow-up cleared', 'No follow-up date is set.');
                      }}
                    >
                      Clear
                    </Button>
                  ) : null}
                </div>
                {lead.nextFollowUpAt ? (
                  <p
                    className={cn(
                      'mt-1 text-[9px] font-semibold',
                      new Date(lead.nextFollowUpAt).getTime() < Date.now()
                        ? 'text-rose-600'
                        : 'text-brand-700',
                    )}
                  >
                    {new Date(lead.nextFollowUpAt).getTime() < Date.now()
                      ? 'Overdue'
                      : 'Scheduled'}{' '}
                    · {formatDate(lead.nextFollowUpAt)}
                  </p>
                ) : null}
              </div>
              <div className="rounded-xl border border-ink-100 p-2.5">
                <p className="text-[9px] font-bold uppercase tracking-widest text-ink-400">Conversion likelihood</p>
                <div className="mt-1.5 flex items-center justify-between">
                  <span className="text-[10px] text-ink-500">
                    {lead.status === 'Converted' ? 'Won' : lead.status === 'Rejected' ? 'Lost' : 'Open opportunity'}
                  </span>
                  <span className="text-xs font-bold tabular-nums text-ink-900">{percent(lead.score, 100)}%</span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink-100">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-brand-400 to-emerald-500"
                    style={{ width: `${lead.score}%` }}
                  />
                </div>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Location" icon={<MapPin className="h-4 w-4" />} />
            <div className="p-3">
              <div className="h-[190px] overflow-hidden rounded-xl border border-ink-200">
                <MapContainer
                  center={[lead.lat, lead.lng]}
                  zoom={15}
                  scrollWheelZoom={false}
                  className="h-full w-full"
                  attributionControl
                >
                  <TileLayer
                    attribution={MAP_TILE_ATTRIBUTION}
                    url={MAP_TILE_URL}
                    maxZoom={MAP_TILE_MAX_ZOOM}
                  />
                  <CircleMarker
                    center={[lead.lat, lead.lng]}
                    radius={9}
                    pathOptions={{ color: '#ef8210', fillColor: '#ef8210', fillOpacity: 0.9, weight: 3 }}
                  >
                    <Popup>{lead.name}</Popup>
                  </CircleMarker>
                </MapContainer>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2">
                <p className="truncate text-[10px] text-ink-500">{lead.address}</p>
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex shrink-0 items-center gap-1 text-[10px] font-semibold text-brand-600 hover:text-brand-700"
                >
                  Directions <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          </Card>
        </aside>
      </div>

      <LeadFormModal open={editOpen} lead={lead} onClose={() => setEditOpen(false)} />

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={handleDelete}
        title="Delete this lead?"
        description={`${lead.name} and all of its notes and activity history will be permanently removed. This cannot be undone.`}
        confirmLabel="Delete lead"
      />

      <ConfirmDialog
        open={Boolean(noteToDelete)}
        onClose={() => setNoteToDelete(null)}
        onConfirm={() => {
          if (noteToDelete) {
            deleteNote(lead.id, noteToDelete);
            toast.success('Note deleted', 'The note was removed from this lead.');
          }
          setNoteToDelete(null);
        }}
        title="Delete note?"
        description="This note will be permanently removed from the lead."
        confirmLabel="Delete note"
      />
    </div>
  );
}
