import { Check } from 'lucide-react';
import type { LeadStatus } from '@/types';
import { LEAD_STATUSES } from '@/types';
import { STATUS_META } from '@/lib/constants';
import { Popover } from '@/components/ui/Popover';
import { cn } from '@/lib/utils';

export function StatusMenu({
  status,
  onChange,
  compact = false,
}: {
  status: LeadStatus;
  onChange: (status: LeadStatus) => void;
  compact?: boolean;
}) {
  const meta = STATUS_META[status];
  return (
    <Popover
      panelClassName="w-[172px]"
      trigger={({ toggle }) => (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            toggle();
          }}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset transition hover:brightness-[0.98]',
            meta.soft,
            meta.text,
            meta.ring,
            compact && 'px-2 py-0.5 text-[10px]',
          )}
          title="Change status"
        >
          <span className={cn('h-1.5 w-1.5 rounded-full', meta.dot)} />
          {status}
        </button>
      )}
    >
      {({ close }) => (
        <>
          <p className="px-3 py-1.5 text-[9px] font-bold uppercase tracking-widest text-ink-400">
            Move to
          </p>
          {LEAD_STATUSES.map((option) => (
            <button
              key={option}
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onChange(option);
                close();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left text-[11px] font-medium text-ink-700 transition hover:bg-ink-50"
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: STATUS_META[option].hex }}
              />
              <span className="flex-1">{option}</span>
              {option === status ? <Check className="h-3 w-3 text-brand-600" /> : null}
            </button>
          ))}
        </>
      )}
    </Popover>
  );
}
