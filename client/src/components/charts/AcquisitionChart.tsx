import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { MonthPoint } from '@/lib/selectors';
import { ChartTooltip } from '@/components/charts/ChartTooltip';

export function AcquisitionChart({ data }: { data: MonthPoint[] }) {
  return (
    <div className="h-[260px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -22, bottom: 0 }}>
          <defs>
            <linearGradient id="leadGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ef8210" stopOpacity={0.28} />
              <stop offset="100%" stopColor="#ef8210" stopOpacity={0.01} />
            </linearGradient>
            <linearGradient id="convertedGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10b981" stopOpacity={0.2} />
              <stop offset="100%" stopColor="#10b981" stopOpacity={0.01} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#eceef2" vertical={false} />
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tick={{ fill: '#8595ab', fontSize: 10, fontWeight: 500 }}
            dy={8}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tick={{ fill: '#8595ab', fontSize: 10 }}
            allowDecimals={false}
            width={40}
          />
          <Tooltip content={<ChartTooltip />} cursor={{ stroke: '#d5dae3', strokeDasharray: '4 4' }} />
          <Area
            type="monotone"
            dataKey="leads"
            name="Leads discovered"
            stroke="#ef8210"
            strokeWidth={2.2}
            fill="url(#leadGradient)"
            activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }}
          />
          <Area
            type="monotone"
            dataKey="converted"
            name="Converted"
            stroke="#10b981"
            strokeWidth={2}
            fill="url(#convertedGradient)"
            activeDot={{ r: 3.5, strokeWidth: 2, stroke: '#fff' }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
