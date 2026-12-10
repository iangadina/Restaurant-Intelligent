import { SCORE_TIERS } from '@/lib/constants';
import { cn, scoreTone } from '@/lib/utils';

export function ScoreRing({
  score,
  size = 76,
  strokeWidth = 7,
  showLabel = true,
  className,
}: {
  score: number;
  size?: number;
  strokeWidth?: number;
  showLabel?: boolean;
  className?: string;
}) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (Math.min(100, Math.max(0, score)) / 100) * circumference;
  const tone = scoreTone(score);
  const meta =
    SCORE_TIERS[
      tone === 'high' ? 'High Potential' : tone === 'medium' ? 'Medium Potential' : 'Low Potential'
    ];

  return (
    <div
      className={cn('relative inline-flex items-center justify-center', className)}
      style={{ width: size, height: size }}
      title={`${score}/100 — ${meta.label}`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#eef1f5"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={meta.hex}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-700"
        />
      </svg>
      {showLabel ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-display text-lg font-extrabold tabular-nums leading-none text-ink-950">
            {score}
          </span>
          <span className="mt-0.5 text-[8px] font-bold uppercase tracking-wider text-ink-400">
            score
          </span>
        </div>
      ) : null}
    </div>
  );
}
