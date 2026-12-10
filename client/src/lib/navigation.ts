import {
  BarChart3,
  Compass,
  KanbanSquare,
  LayoutDashboard,
  Map,
  Settings,
  UsersRound,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  end?: boolean;
  badgeKey?: 'leads' | 'newLeads';
}

export const primaryNav: NavItem[] = [
  { label: 'Dashboard', to: '/', icon: LayoutDashboard, end: true },
  { label: 'Discover Restaurants', to: '/discover', icon: Compass },
  { label: 'Leads', to: '/leads', icon: UsersRound, badgeKey: 'leads' },
  { label: 'Sales Pipeline', to: '/pipeline', icon: KanbanSquare, badgeKey: 'newLeads' },
  { label: 'Map Explorer', to: '/map', icon: Map },
];

export const insightNav: NavItem[] = [
  { label: 'Analytics', to: '/analytics', icon: BarChart3 },
  { label: 'Settings', to: '/settings', icon: Settings },
];
