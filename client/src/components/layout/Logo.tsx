import { UtensilsCrossed } from 'lucide-react';
import { cn } from '@/lib/utils';

export function Logo({ collapsed = false, light = true }: { collapsed?: boolean; light?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-400 via-brand-500 to-brand-700 shadow-[0_8px_24px_-8px_rgba(239,130,16,0.9)]">
        <UtensilsCrossed className="h-5 w-5 text-white" strokeWidth={2.2} />
        <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-ink-950 bg-emerald-400" />
      </div>
      {!collapsed ? (
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className={cn(
                'font-display text-[15px] font-extrabold tracking-tight',
                light ? 'text-white' : 'text-ink-950',
              )}
            >
              Restaurant
            </span>
            <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[9px] font-bold tracking-widest text-brand-300 ring-1 ring-white/10">
              KE
            </span>
          </div>
          <p
            className={cn(
              'text-[9px] font-bold uppercase tracking-[0.22em]',
              light ? 'text-ink-400' : 'text-ink-400',
            )}
          >
            Intelligence
          </p>
        </div>
      ) : null}
    </div>
  );
}
