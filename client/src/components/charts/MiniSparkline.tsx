import { Area, AreaChart, ResponsiveContainer } from 'recharts';
import type { SparkPoint } from '@/lib/selectors';

export function MiniSparkline({
  data,
  color = '#ef8210',
  id,
}: {
  data: SparkPoint[];
  color?: string;
  id: string;
}) {
  return (
    <div className="h-8 w-[74px]">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id={`spark-${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.28} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <Area
            type="monotone"
            dataKey="value"
            stroke={color}
            strokeWidth={1.6}
            fill={`url(#spark-${id})`}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
