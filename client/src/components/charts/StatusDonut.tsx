import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { STATUS_META } from '@/lib/constants';
import type { StatusPoint } from '@/lib/selectors';
import { ChartTooltip } from '@/components/charts/ChartTooltip';
import { cn } from '@/lib/utils';

export function StatusDonut({
  data,
  onSelect,
}: {
  data: StatusPoint[];
  onSelect?: (status: StatusPoint['status']) => void;
}) {
  const total = data.reduce((sum, item) => sum + item.count, 0);
  const chartData = data.filter((item) => item.count > 0);

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative h-[176px] w-full max-w-[210px]">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={chartData}
              dataKey="count"
              nameKey="status"
              innerRadius={58}
              outerRadius={82}
              paddingAngle={2.5}
              strokeWidth={0}
              startAngle={90}
              endAngle={-270}
            >
              {chartData.map((item) => (
                <Cell key={item.status} fill={STATUS_META[item.status].hex} />
              ))}
            </Pie>
            <Tooltip content={<ChartTooltip />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-display text-2xl font-extrabold tabular-nums leading-none text-ink-950">
            {total}
          </span>
          <span className="mt-1 text-[9px] font-bold uppercase tracking-widest text-ink-400">
            total leads
          </span>
        </div>
      </div>
      <div className="grid w-full grid-cols-2 gap-x-3 gap-y-1.5">
        {data.map((item) => (
          <button
            key={item.status}
            type="button"
            onClick={() => onSelect?.(item.status)}
            className={cn(
              'flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-left transition',
              onSelect && 'hover:bg-ink-50',
            )}
          >
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: STATUS_META[item.status].hex }}
            />
            <span className="min-w-0 flex-1 truncate text-[10px] font-medium text-ink-500">
              {item.status}
            </span>
            <span className="text-[10px] font-bold tabular-nums text-ink-800">{item.count}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
