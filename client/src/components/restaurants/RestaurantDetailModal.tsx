import { useState } from 'react';
import { CircleMarker, MapContainer, Popup, TileLayer } from 'react-leaflet';
import {
  Building2,
  Globe,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  Navigation,
  Phone,
  Star,
  UserPlus,
  ArrowUpRight,
  Search,
  Sparkles,
} from 'lucide-react';
import type { Lead, Restaurant, VenueResearch } from '@/types';
import { MAP_TILE_ATTRIBUTION, MAP_TILE_MAX_ZOOM, MAP_TILE_URL } from '@/lib/mapTiles';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/ui/Badge';
import { ScoreRing } from '@/components/ui/ScoreRing';
import { RestaurantAvatar } from '@/components/restaurants/RestaurantAvatar';
import { EmailFinder } from '@/components/leads/EmailFinder';
import { useAppData } from '@/context/AppDataContext';
import { useToast } from '@/context/ToastContext';
import { scoreLead } from '@/services/leadScoringService';
import { researchVenue } from '@/services/researchService';
import { SCORE_TIERS, STATUS_META } from '@/lib/constants';
import { formatNumber, phoneDigits, scoreTone } from '@/lib/utils';

export function RestaurantDetailModal({
  restaurant,
  lead,
  open,
  onClose,
  onAddLead,
  onOpenLead,
  onEmailSaved,
}: {
  restaurant: Restaurant | null;
  lead?: Lead;
  open: boolean;
  onClose: () => void;
  onAddLead: () => void;
  onOpenLead: (lead: Lead) => void;
  onEmailSaved?: (email: string) => void;
}) {
  const { settings, updateLead } = useAppData();
  const toast = useToast();
  const [research, setResearch] = useState<VenueResearch | null>(null);
  const [researching, setResearching] = useState(false);
  const [researchError, setResearchError] = useState<string | null>(null);

  if (!restaurant) return null;
  const scoring = scoreLead(restaurant, settings.scoring);
  const tier = SCORE_TIERS[scoring.tier];
  const waNumber = phoneDigits(restaurant.phone);
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${restaurant.lat},${restaurant.lng}`;

  const runResearch = async () => {
    setResearching(true);
    setResearchError(null);
    try {
      const result = await researchVenue({
        name: restaurant.name,
        city: restaurant.city,
        website: restaurant.website,
      });
      setResearch(result.research);
      if (result.research.warnings.length > 0) {
        toast.info('Research finished with warnings', result.research.warnings[0]);
      }
    } catch (error) {
      setResearchError(
        error instanceof Error ? error.message : 'Research failed. Please try again.',
      );
    } finally {
      setResearching(false);
    }
  };

  const saveResearch = () => {
    if (!lead || !research) return;
    updateLead(lead.id, { research }, 'Research saved from venue detail');
    toast.success('Research saved', `Public-web facts were saved to ${lead.name}.`);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={restaurant.name}
      description={`${restaurant.category} · ${restaurant.area || 'Area unknown'}, ${restaurant.city}${restaurant.isDemo ? ' · DEMO DATA' : ''}`}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          {lead ? (
            <Button variant="primary" icon={<ArrowUpRight className="h-4 w-4" />} onClick={() => onOpenLead(lead)}>
              Open lead profile
            </Button>
          ) : (
            <Button variant="primary" icon={<UserPlus className="h-4 w-4" />} onClick={onAddLead}>
              Add to leads
            </Button>
          )}
        </>
      }
    >
      <div className="grid gap-5 sm:grid-cols-[1fr_220px]">
        <div className="space-y-5">
          <div className="flex items-start gap-3">
            <RestaurantAvatar category={restaurant.category} size="lg" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex items-center gap-1 rounded-md bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-700">
                  <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
                  {restaurant.rating.toFixed(1)}
                </span>
                <span className="text-[11px] text-ink-500">
                  {formatNumber(restaurant.reviewCount)} Google reviews
                  {restaurant.isDemo ? ' (demo)' : ''}
                </span>
                {lead ? <StatusBadge status={lead.status} /> : null}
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
              <p className="mt-2 text-xs leading-relaxed text-ink-600">
                {restaurant.description ?? 'A sample restaurant discovered for this prototype.'}
              </p>
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <div className="rounded-xl border border-ink-100 bg-ink-50/50 p-3">
              <p className="text-[9px] font-bold uppercase tracking-widest text-ink-400">Address</p>
              <p className="mt-1 flex items-start gap-1.5 text-xs text-ink-700">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-400" />
                {restaurant.address}
              </p>
            </div>
            <div className="rounded-xl border border-ink-100 bg-ink-50/50 p-3">
              <p className="text-[9px] font-bold uppercase tracking-widest text-ink-400">Contact</p>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-700">
                <Phone className="h-3.5 w-3.5 shrink-0 text-ink-400" />
                {restaurant.phone ?? 'No phone available'}
              </p>
              <p className="mt-1 flex items-center gap-1.5 truncate text-xs text-ink-700">
                <Globe className="h-3.5 w-3.5 shrink-0 text-ink-400" />
                {restaurant.website ?? 'No website available'}
              </p>
              <p className="mt-1 flex items-center gap-1.5 truncate text-xs text-ink-700">
                <Mail className="h-3.5 w-3.5 shrink-0 text-ink-400" />
                {restaurant.email ? (
                  <a href={`mailto:${restaurant.email}`} className="truncate hover:text-brand-700">
                    {restaurant.email}
                  </a>
                ) : (
                  'No email available'
                )}
              </p>
            </div>
          </div>

          <EmailFinder
            kind="venue"
            id={restaurant.id}
            name={restaurant.name}
            currentEmail={restaurant.email}
            onSaved={onEmailSaved}
          />

          <div className="rounded-xl border border-ink-200 bg-white p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold text-ink-900">Research this venue</p>
                <p className="text-[10px] text-ink-400">
                  Reads public pages and web results. Nothing is saved without approval.
                </p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                loading={researching}
                icon={researching ? <Loader2 className="h-3.5 w-3.5" /> : <Search className="h-3.5 w-3.5" />}
                onClick={() => void runResearch()}
              >
                Research
              </Button>
            </div>
            {researchError ? (
              <p className="mt-2 text-[10px] text-rose-600">{researchError}</p>
            ) : null}
            {research ? (
              <div className="mt-2.5 space-y-2 rounded-lg bg-ink-50/70 p-2.5">
                <p className="text-[11px] leading-relaxed text-ink-700">{research.summary}</p>
                {research.highlights.length > 0 ? (
                  <ul className="list-disc space-y-0.5 pl-4 text-[10px] text-ink-600">
                    {research.highlights.slice(0, 4).map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                ) : null}
                {research.sources.length > 0 ? (
                  <p className="flex flex-wrap gap-x-2 gap-y-0.5 text-[9px] text-ink-400">
                    <span className="flex items-center gap-1">
                      <Building2 className="h-2.5 w-2.5" /> Sources:
                    </span>
                    {research.sources.slice(0, 3).map((source) => (
                      <a
                        key={source.url}
                        href={source.url}
                        target="_blank"
                        rel="noreferrer"
                        className="underline-offset-2 hover:text-brand-700 hover:underline"
                      >
                        {source.title}
                      </a>
                    ))}
                  </p>
                ) : null}
                {lead ? (
                  <Button size="sm" variant="primary" onClick={saveResearch}>
                    Save research to lead
                  </Button>
                ) : (
                  <p className="text-[9px] text-ink-400">
                    Add this venue as a lead to save the research.
                  </p>
                )}
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-2">
            <a
              href={restaurant.phone ? `tel:${restaurant.phone}` : undefined}
              aria-disabled={!restaurant.phone}
              className={!restaurant.phone ? 'pointer-events-none opacity-40' : ''}
            >
              <Button size="sm" variant="secondary" icon={<Phone className="h-3.5 w-3.5" />}>
                Call
              </Button>
            </a>
            <a
              href={waNumber ? `https://wa.me/${waNumber}` : undefined}
              target="_blank"
              rel="noreferrer"
              aria-disabled={!waNumber}
              className={!waNumber ? 'pointer-events-none opacity-40' : ''}
            >
              <Button size="sm" variant="secondary" icon={<MessageCircle className="h-3.5 w-3.5" />}>
                WhatsApp
              </Button>
            </a>
            <a
              href={restaurant.website}
              target="_blank"
              rel="noreferrer"
              aria-disabled={!restaurant.website}
              className={!restaurant.website ? 'pointer-events-none opacity-40' : ''}
            >
              <Button size="sm" variant="secondary" icon={<Globe className="h-3.5 w-3.5" />}>
                Website
              </Button>
            </a>
            <a
              href={restaurant.email ? `mailto:${restaurant.email}` : undefined}
              aria-disabled={!restaurant.email}
              className={!restaurant.email ? 'pointer-events-none opacity-40' : ''}
            >
              <Button size="sm" variant="secondary" icon={<Mail className="h-3.5 w-3.5" />}>
                Email
              </Button>
            </a>
            <a href={mapsUrl} target="_blank" rel="noreferrer">
              <Button size="sm" variant="outline" icon={<Navigation className="h-3.5 w-3.5" />}>
                Google Maps
              </Button>
            </a>
          </div>

          <div className="h-[200px] overflow-hidden rounded-2xl border border-ink-200">
            <MapContainer
              center={[restaurant.lat, restaurant.lng]}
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
                center={[restaurant.lat, restaurant.lng]}
                radius={10}
                pathOptions={{ color: '#ef8210', fillColor: '#ef8210', fillOpacity: 0.9, weight: 3 }}
              >
                <Popup>{restaurant.name}</Popup>
              </CircleMarker>
            </MapContainer>
          </div>
        </div>

        <div className="space-y-3">
          <div className="rounded-2xl border border-ink-200 bg-white p-4 text-center">
            <p className="text-[9px] font-bold uppercase tracking-widest text-ink-400">Lead potential</p>
            <div className="mt-2 flex justify-center">
              <ScoreRing score={scoring.score} size={82} />
            </div>
            <span
              className="mt-2 inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold"
              style={{ backgroundColor: `${tier.hex}18`, color: tier.hex }}
            >
              <Sparkles className="h-3 w-3" />
              {tier.label}
            </span>
            <p className="mt-2 text-[10px] leading-relaxed text-ink-400">
              {lead ? 'Current CRM score' : 'Projected score if added as a lead'}
            </p>
          </div>

          <div className="rounded-2xl border border-ink-200 bg-white p-4">
            <p className="text-[9px] font-bold uppercase tracking-widest text-ink-400">Score breakdown</p>
            <div className="mt-2 space-y-2">
              {(
                [
                  ['Rating', scoring.breakdown.rating, settings.scoring.rating],
                  ['Reviews', scoring.breakdown.reviews, settings.scoring.reviews],
                  ['Contact', scoring.breakdown.contact, settings.scoring.contact],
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
                      className="h-full rounded-full"
                      style={{
                        width: `${max > 0 ? (value / max) * 100 : 0}%`,
                        backgroundColor: scoreTone(scoring.score) === 'high' ? '#10b981' : scoreTone(scoring.score) === 'medium' ? '#f59e0b' : '#94a3b8',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {lead ? (
            <div className="rounded-2xl border border-ink-200 bg-white p-4">
              <p className="text-[9px] font-bold uppercase tracking-widest text-ink-400">Lead status</p>
              <div className="mt-2 flex items-center justify-between">
                <StatusBadge status={lead.status} />
                <span className="text-xs font-bold tabular-nums text-ink-800">{lead.score}/100</span>
              </div>
              <p className="mt-2 text-[10px] leading-relaxed text-ink-400">
                {STATUS_META[lead.status].description}
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-brand-200 bg-brand-50/50 p-4">
              <p className="text-[11px] font-semibold text-brand-800">Not in your CRM yet</p>
              <p className="mt-1 text-[10px] leading-relaxed text-brand-700/80">
                Add this venue to start tracking outreach, notes and conversion.
              </p>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
