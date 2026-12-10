import type { ReactNode } from 'react';
import type { LeadStatus } from '@/types';
import { CATEGORY_META, SCORE_TIERS, STATUS_META } from '@/lib/constants';
import { cn, scoreTone } from '@/lib/utils';

export function Badge({
  children,
  className,
  tone = 'neutral',
}: {
  children: ReactNode;
  className?: string;
  tone?: 'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'info';
}) {
  const tones = {
    neutral: 'bg-ink-100 text-ink-600 ring-ink-200',
    brand: 'bg-brand-50 text-brand-700 ring-brand-200',
    success: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    warning: 'bg-amber-50 text-amber-700 ring-amber-200',
    danger: 'bg-rose-50 text-rose-700 ring-rose-200',
    info: 'bg-sky-50 text-sky-700 ring-sky-200',
  } as const;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function StatusBadge({ status, className }: { status: LeadStatus; className?: string }) {
  const meta = STATUS_META[status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset',
        meta.soft,
        meta.text,
        meta.ring,
        className,
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', meta.dot)} />
      {status}
    </span>
  );
}

export function CategoryBadge({ category, className }: { category: string; className?: string }) {
  const meta = CATEGORY_META[category as keyof typeof CATEGORY_META];
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium',
        meta?.soft ?? 'bg-ink-100',
        meta?.text ?? 'text-ink-600',
        className,
      )}
    >
      {category}
    </span>
  );
}

export function ScoreBadge({ score, className }: { score: number; className?: string }) {
  const tone = scoreTone(score);
  const meta = SCORE_TIERS[tone === 'high' ? 'High Potential' : tone === 'medium' ? 'Medium Potential' : 'Low Potential'];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold tabular-nums ring-1 ring-inset',
        meta.soft,
        meta.text,
        'ring-current/20',
        className,
      )}
      title={meta.label}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: meta.hex }} />
      {score}
    </span>
  );
}
