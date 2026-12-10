import {
  GitBranch,
  MessageSquare,
  Phone,
  Sparkles,
  PencilLine,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const MAP: Record<string, { icon: typeof Phone; className: string }> = {
  status: { icon: GitBranch, className: 'bg-indigo-50 text-indigo-600' },
  note: { icon: MessageSquare, className: 'bg-amber-50 text-amber-600' },
  contacted: { icon: Phone, className: 'bg-sky-50 text-sky-600' },
  created: { icon: Sparkles, className: 'bg-emerald-50 text-emerald-600' },
  updated: { icon: PencilLine, className: 'bg-ink-100 text-ink-500' },
  export: { icon: Sparkles, className: 'bg-ink-100 text-ink-500' },
};

export function ActivityIcon({
  type,
  size = 'md',
}: {
  type: string;
  size?: 'sm' | 'md';
}) {
  const item = MAP[type] ?? MAP.updated;
  const Icon = item.icon;
  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center rounded-lg',
        item.className,
        size === 'sm' ? 'h-7 w-7' : 'h-8 w-8',
      )}
    >
      <Icon className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
    </span>
  );
}
