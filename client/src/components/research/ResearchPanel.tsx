import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  Clock3,
  ExternalLink,
  Globe,
  Link2,
  Loader2,
  Phone,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Star,
  UtensilsCrossed,
} from 'lucide-react';
import type { Lead, VenueResearch } from '@/types';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Form';
import { Badge } from '@/components/ui/Badge';
import { useAppData } from '@/context/AppDataContext';
import { useToast } from '@/context/ToastContext';
import { researchVenue } from '@/services/researchService';
import { cn, formatRelative } from '@/lib/utils';

function hostOf(url: string | undefined): string {
  if (!url) return '';
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url.replace(/^https?:\/\//, '').split('/')[0];
  }
}

function sameResearch(a: VenueResearch | null, b: VenueResearch | undefined): boolean {
  if (!a || !b) return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

export function ResearchPanel({ lead }: { lead: Lead }) {
  const { updateLead } = useAppData();
  const toast = useToast();
  const [draft, setDraft] = useState<VenueResearch | null>(lead.research ?? null);
  const [website, setWebsite] = useState(lead.website ?? '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const savedResearchKey = useMemo(
    () => (lead.research ? JSON.stringify(lead.research) : ''),
    [lead.research],
  );

  useEffect(() => {
    setDraft(lead.research ?? null);
    setWebsite(lead.website ?? '');
    setError(null);
  }, [lead.id, savedResearchKey, lead.website]);

  const dirty = useMemo(
    () => Boolean(draft) && !sameResearch(draft, lead.research),
    [draft, lead.research],
  );

  const demoWebsite =
    lead.source === 'Google Places (Demo)' || /\.example\.com/i.test(lead.website ?? '');

  const run = async (force: boolean) => {
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const response = await researchVenue({
        leadId: lead.id,
        website: website.trim() || undefined,
        force,
      });
      setDraft(response.research);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'The research could not be completed.',
      );
    } finally {
      setLoading(false);
    }
  };

  const save = () => {
    if (!draft) return;
    updateLead(lead.id, { research: draft }, 'Saved public web research');
    toast.success('Research saved', `Public-web facts for ${lead.name} were saved to the lead.`);
  };

  return (
    <Card>
      <CardHeader
        title="Web research"
        subtitle="Public facts from the venue's website and Google Places"
        icon={<Globe className="h-4 w-4" />}
        action={
          <div className="flex items-center gap-2">
            {lead.research ? <Badge tone="success">Saved</Badge> : null}
            <Button
              size="sm"
              variant={draft ? 'secondary' : 'primary'}
              icon={draft ? <RefreshCw className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
              loading={loading}
              onClick={() => void run(Boolean(draft))}
            >
              {draft ? 'Refresh' : 'Research'}
            </Button>
          </div>
        }
      />
      <CardBody className="space-y-4 pt-4">
        <div>
          <label
            htmlFor="research-website"
            className="mb-1 block text-[10px] font-bold uppercase tracking-widest text-ink-400"
          >
            Website to read
          </label>
          <Input
            id="research-website"
            value={website}
            onChange={(event) => setWebsite(event.target.value)}
            placeholder="https://restaurant.co.ke"
            icon={<Globe className="h-4 w-4" />}
            data-testid="research-website"
          />
          <p className="mt-1 text-[10px] leading-relaxed text-ink-400">
            {demoWebsite
              ? 'Demo venues use fictional domains. Paste a real restaurant website to run live research.'
              : 'The server reads the homepage plus a menu, about or contact page. Nothing is saved until you choose to keep it.'}
          </p>
        </div>

        {error ? (
          <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] leading-relaxed text-rose-700">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <div>
              <p className="font-semibold">Research failed</p>
              <p className="mt-0.5">{error}</p>
            </div>
          </div>
        ) : null}

        {loading ? (
          <div className="flex items-center gap-2 rounded-xl border border-ink-100 bg-ink-50/60 px-3 py-3 text-[11px] font-medium text-ink-500">
            <Loader2 className="h-4 w-4 animate-spin text-brand-500" />
            Reading the public website and checking Google Places…
          </div>
        ) : null}

        {!draft && !loading ? (
          <div className="rounded-xl border border-dashed border-ink-200 bg-ink-50/40 px-4 py-5 text-center">
            <span className="mx-auto flex h-9 w-9 items-center justify-center rounded-xl bg-white text-brand-600 shadow-sm">
              <Sparkles className="h-4 w-4" />
            </span>
            <p className="mt-2 text-xs font-semibold text-ink-800">No research saved yet</p>
            <p className="mx-auto mt-1 max-w-sm text-[11px] leading-relaxed text-ink-500">
              Pull a short summary, menu highlights, opening hours, social links and source URLs
              from the venue&apos;s public pages.
            </p>
          </div>
        ) : null}

        {draft ? (
          <div className="space-y-4" data-testid="research-result">
            <div className="rounded-xl border border-ink-100 bg-white p-3">
              <p className="text-[9px] font-bold uppercase tracking-widest text-ink-400">Summary</p>
              <p className="mt-1 text-xs leading-relaxed text-ink-700">{draft.summary}</p>
              <p className="mt-2 text-[9px] text-ink-400">
                Checked {formatRelative(draft.fetchedAt)} · always verify critical details
              </p>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              {draft.priceRange ? (
                <Fact icon={<UtensilsCrossed className="h-3.5 w-3.5" />} label="Price range">
                  {draft.priceRange}
                </Fact>
              ) : null}
              {draft.phone ? (
                <Fact icon={<Phone className="h-3.5 w-3.5" />} label="Phone on the site">
                  {draft.phone}
                </Fact>
              ) : null}
              {draft.hours.length > 0 ? (
                <Fact icon={<Clock3 className="h-3.5 w-3.5" />} label="Opening hours" className="sm:col-span-2">
                  <ul className="space-y-0.5">
                    {draft.hours.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </Fact>
              ) : null}
            </div>

            {draft.highlights.length > 0 ? (
              <div>
                <p className="mb-1.5 text-[9px] font-bold uppercase tracking-widest text-ink-400">
                  What they highlight
                </p>
                <ul className="grid gap-1.5 sm:grid-cols-2">
                  {draft.highlights.map((highlight) => (
                    <li key={highlight} className="flex items-start gap-1.5 text-[11px] text-ink-600">
                      <Check className="mt-0.5 h-3 w-3 shrink-0 text-emerald-500" />
                      {highlight}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {draft.menuHighlights.length > 0 ? (
              <div>
                <p className="mb-1.5 flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-widest text-ink-400">
                  <BookOpen className="h-3 w-3" /> Menu highlights
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {draft.menuHighlights.map((item) => (
                    <span
                      key={item}
                      className="rounded-lg border border-brand-100 bg-brand-50/70 px-2 py-1 text-[10px] font-medium text-brand-800"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

            {draft.reviewHighlights.length > 0 ? (
              <div>
                <p className="mb-1.5 flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-widest text-ink-400">
                  <Star className="h-3 w-3 fill-amber-400 text-amber-400" /> Google review snippets
                </p>
                <div className="space-y-1.5">
                  {draft.reviewHighlights.map((review) => (
                    <blockquote
                      key={review}
                      className="rounded-lg border-l-2 border-amber-300 bg-amber-50/50 px-2.5 py-1.5 text-[11px] italic leading-relaxed text-ink-600"
                    >
                      “{review}”
                    </blockquote>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2">
              {draft.website ? (
                <a href={draft.website} target="_blank" rel="noreferrer">
                  <Button size="sm" variant="secondary" icon={<Globe className="h-3.5 w-3.5" />}>
                    Website
                  </Button>
                </a>
              ) : null}
              {draft.bookingUrl ? (
                <a href={draft.bookingUrl} target="_blank" rel="noreferrer">
                  <Button size="sm" variant="secondary" icon={<BookOpen className="h-3.5 w-3.5" />}>
                    Booking page
                  </Button>
                </a>
              ) : null}
              {draft.socialLinks.map((link) => (
                <a key={link} href={link} target="_blank" rel="noreferrer">
                  <Button size="sm" variant="outline" icon={<Link2 className="h-3.5 w-3.5" />}>
                    {hostOf(link)}
                  </Button>
                </a>
              ))}
            </div>

            {draft.warnings.length > 0 ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2">
                <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-amber-800">
                  <AlertTriangle className="h-3 w-3" /> Worth knowing
                </p>
                <ul className="mt-1 space-y-0.5 text-[11px] leading-relaxed text-amber-800">
                  {draft.warnings.map((warning) => (
                    <li key={warning}>• {warning}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {draft.webHighlights?.length > 0 ? (
              <div>
                <p className="mb-1.5 flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-widest text-ink-400">
                  <Search className="h-3 w-3" /> From the web
                </p>
                <div className="space-y-1.5">
                  {draft.webHighlights.map((highlight) => (
                    <a
                      key={`${highlight.url}-${highlight.text.slice(0, 24)}`}
                      href={highlight.url}
                      target="_blank"
                      rel="noreferrer"
                      className="block rounded-lg border border-sky-100 bg-sky-50/50 px-2.5 py-1.5 transition hover:border-sky-200"
                    >
                      <p className="text-[10px] font-semibold text-sky-800">{highlight.title}</p>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-ink-600">
                        {highlight.text}
                      </p>
                      <p className="mt-0.5 text-[9px] text-ink-400">{hostOf(highlight.url)}</p>
                    </a>
                  ))}
                </div>
              </div>
            ) : null}

            <div>
              <p className="mb-1.5 text-[9px] font-bold uppercase tracking-widest text-ink-400">
                Sources
              </p>
              {draft.sources.length === 0 ? (
                <p className="text-[11px] text-ink-400">No source pages were returned.</p>
              ) : (
                <div className="space-y-1">
                  {draft.sources.map((source) => (
                    <a
                      key={`${source.kind}-${source.url}`}
                      href={source.url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-2 rounded-lg border border-ink-100 bg-white px-2.5 py-1.5 text-[10px] text-ink-600 transition hover:border-ink-200 hover:bg-ink-50"
                    >
                      {source.kind === 'google-places' ? (
                        <Star className="h-3 w-3 shrink-0 text-amber-500" />
                      ) : source.kind === 'web-search' ? (
                        <Search className="h-3 w-3 shrink-0 text-sky-500" />
                      ) : (
                        <Globe className="h-3 w-3 shrink-0 text-ink-400" />
                      )}
                      <span className="truncate font-medium">{source.title}</span>
                      <span className="ml-auto shrink-0 text-ink-400">{hostOf(source.url)}</span>
                      <ExternalLink className="h-3 w-3 shrink-0 text-ink-300" />
                    </a>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-ink-100 pt-3">
              <Button
                size="sm"
                variant="accent"
                icon={<Save className="h-3.5 w-3.5" />}
                disabled={!dirty}
                onClick={save}
                data-testid="research-save"
              >
                Save to lead
              </Button>
              {dirty ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setDraft(lead.research ?? null)}
                >
                  Discard changes
                </Button>
              ) : (
                <span className="text-[10px] text-ink-400">
                  {lead.research ? 'Saved to this lead.' : 'Not saved yet.'}
                </span>
              )}
            </div>
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
}

function Fact({
  icon,
  label,
  children,
  className,
}: {
  icon: ReactNode;
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('rounded-xl border border-ink-100 bg-ink-50/50 p-2.5', className)}>
      <p className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-widest text-ink-400">
        {icon}
        {label}
      </p>
      <div className="mt-1 text-[11px] font-medium leading-relaxed text-ink-700">{children}</div>
    </div>
  );
}
