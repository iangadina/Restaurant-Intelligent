import type { FunnelStage } from '@/lib/selectors';
import { cn } from '@/lib/utils';

const STAGE_COLORS = ['#0b1220', '#ef8210', '#f59e0b', '#10b981'];

export function FunnelChart({ data, className }: { data: FunnelStage[]; className?: string }) {
  const first = data[0]?.count ?? 0;
  const last = data[data.length - 1]?.count ?? 0;
  const rate = first > 0 ? Math.round((last / first) * 1000) / 10 : 0;

  return (
    <div className={cn('space-y-3.5', className)}>
      {data.map((stage, index) => (
        <div key={stage.stage}>
          <div className="mb-1.5 flex items-center justify-between text-[11px]">
            <span className="font-medium text-ink-500">{stage.stage}</span>
            <span className="flex items-center gap-2">
              <span className="font-bold tabular-nums text-ink-900">{stage.count}</span>
              <span className="w-10 text-right text-[10px] tabular-nums text-ink-400">
                {stage.percentage}%
              </span>
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-ink-100">
            <div
              className="h-full rounded-full transition-all duration-700"
              style={{
                width: `${Math.max(stage.percentage, stage.count > 0 ? 4 : 0)}%`,
                backgroundColor: STAGE_COLORS[index],
              }}
            />
          </div>
        </div>
      ))}
      <div className="mt-4 flex items-center justify-between rounded-xl bg-ink-50 px-3 py-2.5">
        <span className="text-[11px] font-medium text-ink-500">Discovery → conversion</span>
        <span className="font-display text-sm font-extrabold tabular-nums text-emerald-600">{rate}%</span>
      </div>
    </div>
  );
}
