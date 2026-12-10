interface TooltipPayloadItem {
  name?: string;
  value?: number | string;
  color?: string;
  dataKey?: string | number;
  payload?: Record<string, unknown>;
}

export function ChartTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: TooltipPayloadItem[];
  label?: string | number;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl border border-ink-200 bg-white px-3 py-2 shadow-float">
      {label !== undefined ? (
        <p className="mb-1.5 text-[10px] font-bold uppercase tracking-widest text-ink-400">{label}</p>
      ) : null}
      <div className="space-y-1">
        {payload.map((item, index) => (
          <div key={`${item.dataKey}-${index}`} className="flex items-center gap-2 text-[11px]">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: item.color ?? '#94a3b8' }}
            />
            <span className="capitalize text-ink-500">{item.name}</span>
            <span className="ml-auto font-bold tabular-nums text-ink-900">{item.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
