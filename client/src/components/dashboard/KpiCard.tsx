import { Link } from 'react-router-dom';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { MiniSparkline } from '@/components/charts/MiniSparkline';
import type { SparkPoint } from '@/lib/selectors';
import { cn } from '@/lib/utils';

export function KpiCard({
  label,
  value,
  icon: Icon,
  tone = 'brand',
  trend,
  hint,
  spark,
  sparkColor,
  to,
}: {
  label: string;
  value: string | number;
  icon: LucideIcon;
  tone?: 'brand' | 'sky' | 'indigo' | 'amber' | 'emerald' | 'rose';
  trend?: { label: string; direction: 'up' | 'down' | 'neutral' };
  hint?: string;
  spark?: SparkPoint[];
  sparkColor?: string;
  to: string;
}) {
  const tones = {
    brand: { tile: 'bg-brand-50 text-brand-600', spark: '#ef8210' },
    sky: { tile: 'bg-sky-50 text-sky-600', spark: '#0ea5e9' },
    indigo: { tile: 'bg-indigo-50 text-indigo-600', spark: '#6366f1' },
    amber: { tile: 'bg-amber-50 text-amber-600', spark: '#f59e0b' },
    emerald: { tile: 'bg-emerald-50 text-emerald-600', spark: '#10b981' },
    rose: { tile: 'bg-rose-50 text-rose-600', spark: '#f43f5e' },
  } as const;
  const palette = tones[tone];
  const TrendIcon =
    trend?.direction === 'up' ? ArrowUpRight : trend?.direction === 'down' ? ArrowDownRight : Minus;

  return (
    <Link to={to} className="group block focus:outline-none">
      <Card className="relative overflow-hidden p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-ink-300 hover:shadow-float sm:p-5">
        <div className="pointer-events-none absolute -right-8 -top-10 h-24 w-24 rounded-full bg-ink-50 opacity-0 transition-opacity group-hover:opacity-100" />
        <div className="relative flex items-start justify-between gap-3">
          <div className={cn('flex h-9 w-9 items-center justify-center rounded-xl', palette.tile)}>
            <Icon className="h-[18px] w-[18px]" strokeWidth={2} />
          </div>
          {trend ? (
            <span
              className={cn(
                'inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold',
                trend.direction === 'up'
                  ? 'bg-emerald-50 text-emerald-700'
                  : trend.direction === 'down'
                    ? 'bg-rose-50 text-rose-600'
                    : 'bg-ink-100 text-ink-500',
              )}
            >
              <TrendIcon className="h-3 w-3" />
              {trend.label}
            </span>
          ) : null}
        </div>
        <div className="relative mt-3 flex items-end justify-between gap-2">
          <div className="min-w-0">
            <p className="font-display text-[26px] font-extrabold leading-none tracking-tight tabular-nums text-ink-950">
              {value}
            </p>
            <p className="mt-1.5 min-h-[30px] text-[11px] font-semibold leading-snug text-ink-500">{label}</p>
          </div>
          {spark ? (
            <MiniSparkline
              data={spark}
              color={sparkColor ?? palette.spark}
              id={label.replace(/\s+/g, '-').toLowerCase()}
            />
          ) : null}
        </div>
        {hint ? <p className="relative mt-2 text-[10px] text-ink-400">{hint}</p> : null}
      </Card>
    </Link>
  );
}
