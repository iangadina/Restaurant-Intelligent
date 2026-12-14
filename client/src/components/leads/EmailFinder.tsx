import { useState } from 'react';
import { Check, ExternalLink, Mail, Search, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useAppData } from '@/context/AppDataContext';
import { useToast } from '@/context/ToastContext';
import { ApiError, apiRequest } from '@/services/api';
import { cn } from '@/lib/utils';

export interface FoundEmailCandidate {
  email: string;
  sourceUrl: string;
  sourceTitle?: string;
  confidence: 'high' | 'medium' | 'low';
}

interface EmailFinderProps {
  kind: 'lead' | 'venue';
  id: string;
  name: string;
  currentEmail?: string;
  onSaved?: (email: string) => void;
  className?: string;
}

/**
 * Public-web email discovery for one lead or venue. Candidates always carry the
 * page they were published on; nothing is saved until the owner picks one.
 */
export function EmailFinder({
  kind,
  id,
  name,
  currentEmail,
  onSaved,
  className,
}: EmailFinderProps) {
  const { updateLead } = useAppData();
  const toast = useToast();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<FoundEmailCandidate[] | null>(null);
  const [selected, setSelected] = useState('');
  const [error, setError] = useState<string | null>(null);

  const find = async () => {
    setLoading(true);
    setError(null);
    setCandidates(null);
    setSelected('');
    try {
      const path =
        kind === 'lead'
          ? `/api/leads/${encodeURIComponent(id)}/find-email`
          : `/api/places/${encodeURIComponent(id)}/find-email`;
      const result = await apiRequest<{ emails: FoundEmailCandidate[] }>(path, {
        method: 'POST',
      });
      const emails = Array.isArray(result.emails) ? result.emails : [];
      setCandidates(emails);
      if (emails[0]) setSelected(emails[0].email);
      if (emails.length === 0) {
        toast.info(
          'No public email found',
          `Nothing reliable was published for ${name}. Try adding a website first.`,
        );
      }
    } catch (findError) {
      const message =
        findError instanceof ApiError
          ? findError.message
          : 'Email discovery failed. Please try again.';
      setError(message);
      toast.error('Could not search for an email', message);
    } finally {
      setLoading(false);
    }
  };

  const save = async () => {
    if (!selected) return;
    setSaving(selected);
    try {
      if (kind === 'lead') {
        updateLead(id, { email: selected }, 'Email saved from public web research');
      } else {
        await apiRequest(`/api/places/${encodeURIComponent(id)}/contact`, {
          method: 'PATCH',
          body: JSON.stringify({ email: selected }),
        });
      }
      toast.success(
        'Email saved',
        `${selected} was added to ${name}${kind === 'venue' ? ' and any linked lead' : ''}.`,
      );
      onSaved?.(selected);
      setCandidates(null);
      setSelected('');
    } catch (saveError) {
      toast.error(
        'Could not save the email',
        saveError instanceof Error ? saveError.message : 'Please try again.',
      );
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className={cn('rounded-xl border border-ink-200 bg-white p-3', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
            <Mail className="h-3.5 w-3.5" />
          </span>
          <div>
            <p className="text-[11px] font-semibold text-ink-900">Find a public email</p>
            <p className="text-[10px] text-ink-400">
              {currentEmail ? `Current: ${currentEmail}` : 'Checks the venue website, then web search'}
            </p>
          </div>
        </div>
        <Button
          size="sm"
          variant="secondary"
          loading={loading}
          icon={<Search className="h-3.5 w-3.5" />}
          onClick={() => void find()}
        >
          Find email
        </Button>
      </div>

      {error ? <p className="mt-2 text-[10px] text-rose-600">{error}</p> : null}

      {candidates ? (
        candidates.length === 0 ? (
          <p className="mt-2 rounded-lg bg-ink-50 px-2.5 py-2 text-[10px] text-ink-500">
            No reliable public address was found. Nothing was saved.
          </p>
        ) : (
          <div className="mt-2.5 space-y-1.5">
            <p className="text-[9px] font-bold uppercase tracking-widest text-ink-400">
              Candidates
            </p>
            {candidates.map((candidate) => (
              <label
                key={candidate.email}
                className={cn(
                  'flex cursor-pointer items-start gap-2 rounded-lg border p-2 transition',
                  selected === candidate.email
                    ? 'border-brand-300 bg-brand-50/60'
                    : 'border-ink-100 hover:bg-ink-50',
                )}
              >
                <input
                  type="radio"
                  name={`email-${id}`}
                  checked={selected === candidate.email}
                  onChange={() => setSelected(candidate.email)}
                  className="mt-0.5 h-3 w-3 accent-brand-600"
                />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-ink-900">
                      {candidate.email}
                    </span>
                    <span
                      className={cn(
                        'rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide',
                        candidate.confidence === 'high'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-700',
                      )}
                    >
                      {candidate.confidence}
                    </span>
                  </span>
                  <a
                    href={candidate.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-0.5 flex items-center gap-1 truncate text-[9px] text-ink-400 hover:text-brand-700"
                  >
                    <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                    {candidate.sourceTitle || candidate.sourceUrl}
                  </a>
                </span>
              </label>
            ))}
            <Button
              size="sm"
              variant="primary"
              loading={Boolean(saving)}
              disabled={!selected}
              icon={<Check className="h-3.5 w-3.5" />}
              onClick={() => void save()}
            >
              Save selected email
            </Button>
            <p className="flex items-center gap-1 text-[9px] text-ink-400">
              <Sparkles className="h-2.5 w-2.5" /> Verify the address before outreach; sources are
              shown for a reason.
            </p>
          </div>
        )
      ) : null}
    </div>
  );
}
