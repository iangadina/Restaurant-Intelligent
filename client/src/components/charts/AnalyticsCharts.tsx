import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ActivityPoint, CategoryStat, LocationStat, SourceStat } from '@/lib/selectors';
import { CATEGORY_META, CHART_COLORS } from '@/lib/constants';
import { ChartTooltip } from '@/components/charts/ChartTooltip';

export function LocationChart({ data }: { data: LocationStat[] }) {
  return (
    <div className="h-[280px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 18, left: 4, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#eceef2" horizontal={false} />
          <XAxis
            type="number"
            axisLine={false}
            tickLine={false}
            tick={{ fill: '#8595ab', fontSize: 10 }}
            allowDecimals={false}
          />
          <YAxis
            type="category"
            dataKey="city"
            axisLine={false}
            tickLine={false}
            tick={{ fill: '#516078', fontSize: 11, fontWeight: 600 }}
            width={72}
          />
          <Tooltip content={<ChartTooltip />} cursor={{ fill: '#f6f7f9' }} />
          <Bar dataKey="leads" name="Leads" fill="#ef8210" radius={[0, 6, 6, 0]} barSize={13} />
          <Bar dataKey="converted" name="Converted" fill="#10b981" radius={[0, 6, 6, 0]} barSize={13} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CategoryChart({ data }: { data: CategoryStat[] }) {
  return (
    <div className="h-[280px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data.slice(0, 8)} layout="vertical" margin={{ top: 4, right: 18, left: 4, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#eceef2" horizontal={false} />
          <XAxis
            type="number"
            axisLine={false}
            tickLine={false}
            tick={{ fill: '#8595ab', fontSize: 10 }}
            allowDecimals={false}
          />
          <YAxis
            type="category"
            dataKey="category"
            axisLine={false}
            tickLine={false}
            tick={{ fill: '#516078', fontSize: 10, fontWeight: 600 }}
            width={92}
          />
          <Tooltip content={<ChartTooltip />} cursor={{ fill: '#f6f7f9' }} />
          <Bar dataKey="count" name="Leads" radius={[0, 6, 6, 0]} barSize={14}>
            {data.slice(0, 8).map((item) => (
              <Cell
                key={item.category}
                fill={CATEGORY_META[item.category as keyof typeof CATEGORY_META]?.hex ?? '#94a3b8'}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ActivityChart({ data }: { data: ActivityPoint[] }) {
  return (
    <div className="h-[280px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#eceef2" vertical={false} />
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tick={{ fill: '#8595ab', fontSize: 10 }}
            dy={8}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tick={{ fill: '#8595ab', fontSize: 10 }}
            allowDecimals={false}
            width={44}
          />
          <Tooltip content={<ChartTooltip />} cursor={{ fill: '#f6f7f9' }} />
          <Legend
            iconType="circle"
            iconSize={7}
            wrapperStyle={{ fontSize: 10, color: '#667891', paddingTop: 8 }}
          />
          <Bar dataKey="calls" name="Calls" stackId="a" fill="#0ea5e9" radius={[0, 0, 0, 0]} barSize={22} />
          <Bar dataKey="notes" name="Notes" stackId="a" fill="#f59e0b" barSize={22} />
          <Bar dataKey="statusChanges" name="Status changes" stackId="a" fill="#8b5cf6" radius={[5, 5, 0, 0]} barSize={22} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SourceChart({ data }: { data: SourceStat[] }) {
  const chartData = data.filter((item) => item.count > 0);
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <div className="h-[190px] w-[190px] shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={chartData}
              dataKey="count"
              nameKey="source"
              innerRadius={50}
              outerRadius={82}
              paddingAngle={2}
              strokeWidth={0}
            >
              {chartData.map((item, index) => (
                <Cell key={item.source} fill={CHART_COLORS[index % CHART_COLORS.length]} />
              ))}
            </Pie>
            <Tooltip content={<ChartTooltip />} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div className="w-full min-w-0 flex-1 space-y-2">
        {data.map((item, index) => (
          <div key={item.source} className="flex items-center gap-2">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: CHART_COLORS[index % CHART_COLORS.length] }}
            />
            <span className="min-w-0 flex-1 truncate text-[11px] text-ink-600">{item.source}</span>
            <span className="text-[11px] font-bold tabular-nums text-ink-900">{item.count}</span>
            <span className="w-10 text-right text-[10px] tabular-nums text-emerald-600">
              {item.conversionRate}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
