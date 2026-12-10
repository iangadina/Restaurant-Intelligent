import { Beef, ChefHat, Coffee, Fish, Pizza, Soup, UtensilsCrossed, Wine } from 'lucide-react';
import { CATEGORY_META } from '@/lib/constants';
import { cn } from '@/lib/utils';

const ICONS: Record<string, typeof UtensilsCrossed> = {
  Kenyan: Soup,
  Swahili: Soup,
  Seafood: Fish,
  Steakhouse: Beef,
  Cafe: Coffee,
  'Asian Fusion': UtensilsCrossed,
  'Middle Eastern': UtensilsCrossed,
  Continental: ChefHat,
  Grill: Beef,
  'Bar & Grill': Wine,
  Bistro: UtensilsCrossed,
  Pizzeria: Pizza,
  'Fast Food': Pizza,
  Lounge: Wine,
  'Farm-to-table': ChefHat,
  Family: UtensilsCrossed,
};

export function RestaurantAvatar({
  category,
  size = 'md',
  className,
}: {
  category: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const meta = CATEGORY_META[category as keyof typeof CATEGORY_META];
  const Icon = ICONS[category] ?? UtensilsCrossed;
  const sizes = {
    sm: 'h-9 w-9 rounded-lg',
    md: 'h-11 w-11 rounded-xl',
    lg: 'h-14 w-14 rounded-2xl',
  } as const;
  const iconSizes = { sm: 'h-4 w-4', md: 'h-5 w-5', lg: 'h-6 w-6' } as const;

  return (
    <span
      className={cn('relative inline-flex shrink-0 items-center justify-center overflow-hidden', sizes[size], className)}
      style={{
        background: `linear-gradient(135deg, ${meta?.hex ?? '#64748b'}20, ${meta?.hex ?? '#64748b'}0d)`,
        color: meta?.hex ?? '#64748b',
      }}
    >
      <span
        className="absolute -right-2 -top-2 h-6 w-6 rounded-full opacity-20"
        style={{ backgroundColor: meta?.hex ?? '#64748b' }}
      />
      <Icon className={cn('relative', iconSizes[size])} strokeWidth={1.8} />
    </span>
  );
}
