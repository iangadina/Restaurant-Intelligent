import { NavLink, useNavigate } from 'react-router-dom';
import {
  ChevronsUpDown,
  ChevronLeft,
  Download,
  LogOut,
  MapPin,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import { Logo } from '@/components/layout/Logo';
import { Popover, MenuItem, MenuSeparator } from '@/components/ui/Popover';
import { Avatar } from '@/components/ui/Avatar';
import { insightNav, primaryNav, type NavItem } from '@/lib/navigation';
import { useAppData } from '@/context/AppDataContext';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { CITIES } from '@/types';
import { cn } from '@/lib/utils';
import { exportLeadsCsv } from '@/services/csvService';

function NavRow({
  item,
  collapsed,
  badge,
  onNavigate,
}: {
  item: NavItem;
  collapsed: boolean;
  badge?: number;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      title={collapsed ? item.label : undefined}
      className={({ isActive }) =>
        cn(
          'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium transition-all duration-150',
          collapsed && 'justify-center px-0',
          isActive
            ? 'bg-white/[0.08] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
            : 'text-ink-400 hover:bg-white/[0.04] hover:text-white',
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive ? (
            <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-brand-400" />
          ) : null}
          <Icon
            className={cn(
              'h-[18px] w-[18px] shrink-0 transition-colors',
              isActive ? 'text-brand-400' : 'text-ink-500 group-hover:text-ink-200',
            )}
            strokeWidth={1.9}
          />
          {!collapsed ? (
            <>
              <span className="flex-1 truncate">{item.label}</span>
              {typeof badge === 'number' && badge > 0 ? (
                <span
                  className={cn(
                    'rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums',
                    isActive ? 'bg-brand-400/20 text-brand-300' : 'bg-white/[0.06] text-ink-400',
                  )}
                >
                  {badge}
                </span>
              ) : null}
            </>
          ) : typeof badge === 'number' && badge > 0 ? (
            <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-brand-400" />
          ) : null}
        </>
      )}
    </NavLink>
  );
}

export function Sidebar({
  collapsed,
  onToggleCollapsed,
  mobileOpen,
  onCloseMobile,
  onOpenSearch,
}: {
  collapsed: boolean;
  onToggleCollapsed: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onOpenSearch: () => void;
}) {
  const { leads, settings, updateSettings } = useAppData();
  const { logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const newLeads = leads.filter((lead) => lead.status === 'New').length;
  const badges = { leads: leads.length, newLeads };

  const handleCity = (city: (typeof CITIES)[number]) => {
    updateSettings({ defaultCity: city });
    toast.success('Default location updated', `${city} will be used for new discovery searches.`);
  };

  const handleExport = () => {
    exportLeadsCsv(leads, settings.export);
    toast.success('Leads exported', `${leads.length} leads downloaded as CSV.`);
  };

  return (
    <>
      {mobileOpen ? (
        <button
          type="button"
          aria-label="Close navigation"
          onClick={onCloseMobile}
          className="fixed inset-0 z-40 bg-ink-950/50 backdrop-blur-[2px] lg:hidden"
        />
      ) : null}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex flex-col bg-ink-950 text-white transition-[width,transform] duration-300 ease-out',
          collapsed ? 'w-[84px]' : 'w-[264px]',
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0',
        )}
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_at_top_left,rgba(239,130,16,0.16),transparent_65%)]" />
        <div
          className={cn(
            'relative flex h-[72px] items-center border-b border-white/[0.06] px-4',
            collapsed ? 'justify-center' : 'justify-between',
          )}
        >
          <Logo collapsed={collapsed} />
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-lg p-1.5 text-ink-400 hover:bg-white/10 hover:text-white lg:hidden"
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5" />
          </button>
          {!collapsed ? (
            <button
              type="button"
              onClick={onToggleCollapsed}
              className="hidden rounded-lg p-1.5 text-ink-500 transition hover:bg-white/10 hover:text-white lg:block"
              aria-label="Collapse sidebar"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        <div className="relative flex-1 overflow-y-auto overflow-x-hidden px-3 py-4">
          <button
            type="button"
            onClick={onOpenSearch}
            className={cn(
              'mb-4 flex w-full items-center gap-2.5 rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2.5 text-left text-[12px] text-ink-400 transition hover:border-white/15 hover:bg-white/[0.07] hover:text-ink-200',
              collapsed && 'justify-center px-0',
            )}
            title="Search workspace"
          >
            <Search className="h-4 w-4 shrink-0" />
            {!collapsed ? (
              <>
                <span className="flex-1">Search workspace</span>
                <kbd className="rounded border border-white/10 bg-white/[0.06] px-1.5 py-0.5 text-[9px] font-semibold text-ink-400">
                  ⌘K
                </kbd>
              </>
            ) : null}
          </button>

          {!collapsed ? (
            <Popover
              align="left"
              className="mb-5"
              panelClassName="w-[230px]"
              trigger={({ toggle }) => (
                <button
                  type="button"
                  onClick={toggle}
                  className="flex w-full items-center gap-2.5 rounded-xl border border-white/[0.06] bg-white/[0.03] px-3 py-2.5 text-left transition hover:bg-white/[0.06]"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-500/15 text-brand-400">
                    <MapPin className="h-3.5 w-3.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[9px] font-bold uppercase tracking-widest text-ink-500">
                      Territory
                    </span>
                    <span className="block truncate text-xs font-semibold text-ink-100">
                      {settings.defaultCity}
                    </span>
                  </span>
                  <ChevronsUpDown className="h-3.5 w-3.5 text-ink-500" />
                </button>
              )}
            >
              {({ close }) => (
                <>
                  <p className="px-3 py-2 text-[10px] font-bold uppercase tracking-widest text-ink-400">
                    Default search location
                  </p>
                  {CITIES.map((city) => (
                    <MenuItem
                      key={city}
                      icon={<MapPin className="h-3.5 w-3.5" />}
                      onClick={() => {
                        handleCity(city);
                        close();
                      }}
                    >
                      <span className={city === settings.defaultCity ? 'font-bold text-brand-600' : ''}>
                        {city}
                      </span>
                    </MenuItem>
                  ))}
                </>
              )}
            </Popover>
          ) : null}

          <p
            className={cn(
              'mb-1.5 px-3 text-[9px] font-bold uppercase tracking-[0.18em] text-ink-600',
              collapsed && 'text-center',
            )}
          >
            {collapsed ? '•••' : 'Workspace'}
          </p>
          <nav className="space-y-0.5">
            {primaryNav.map((item) => (
              <NavRow
                key={item.to}
                item={item}
                collapsed={collapsed}
                badge={item.badgeKey ? badges[item.badgeKey] : undefined}
                onNavigate={onCloseMobile}
              />
            ))}
          </nav>

          <p
            className={cn(
              'mb-1.5 mt-6 px-3 text-[9px] font-bold uppercase tracking-[0.18em] text-ink-600',
              collapsed && 'text-center',
            )}
          >
            {collapsed ? '•••' : 'Growth'}
          </p>
          <nav className="space-y-0.5">
            {insightNav.map((item) => (
              <NavRow
                key={item.to}
                item={item}
                collapsed={collapsed}
                badge={item.badgeKey ? badges[item.badgeKey] : undefined}
                onNavigate={onCloseMobile}
              />
            ))}
          </nav>

          {!collapsed ? (
            <div className="mt-6 overflow-hidden rounded-2xl border border-white/[0.07] bg-gradient-to-br from-white/[0.06] to-white/[0.02] p-3.5">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-brand-500/15 text-brand-400">
                  <Sparkles className="h-3.5 w-3.5" />
                </span>
                <p className="text-[10px] font-bold uppercase tracking-widest text-brand-300">Demo workspace</p>
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-ink-400">
                Sample Kenyan venues and leads are loaded. Every change syncs automatically.
              </p>
              <button
                type="button"
                onClick={() => {
                  navigate('/settings');
                  onCloseMobile();
                }}
                className="mt-2.5 text-[11px] font-semibold text-brand-400 transition hover:text-brand-300"
              >
                Manage demo data →
              </button>
            </div>
          ) : null}
        </div>

        <div className="relative border-t border-white/[0.06] p-3">
          {collapsed ? (
            <button
              type="button"
              onClick={onToggleCollapsed}
              className="mx-auto mb-2 hidden h-8 w-8 items-center justify-center rounded-lg text-ink-500 transition hover:bg-white/10 hover:text-white lg:flex"
              aria-label="Expand sidebar"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          ) : null}
          <Popover
            side="top"
            align={collapsed ? 'left' : 'left'}
            panelClassName="w-[232px]"
            trigger={({ toggle }) => (
              <button
                type="button"
                onClick={toggle}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-xl p-1.5 text-left transition hover:bg-white/[0.06]',
                  collapsed && 'justify-center',
                )}
              >
                <Avatar name={settings.profile.name} size="md" color="#ef8210" className="ring-ink-950" />
                {!collapsed ? (
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold text-white">
                      {settings.profile.name}
                    </span>
                    <span className="block truncate text-[10px] text-ink-500">
                      {settings.profile.role}
                    </span>
                  </span>
                ) : null}
                {!collapsed ? <ChevronLeft className="h-3.5 w-3.5 -rotate-90 text-ink-500" /> : null}
              </button>
            )}
          >
            {({ close }) => (
              <>
                <div className="px-3 py-2">
                  <p className="text-xs font-semibold text-ink-900">{settings.profile.name}</p>
                  <p className="truncate text-[10px] text-ink-500">{settings.profile.email}</p>
                </div>
                <MenuSeparator />
                <MenuItem
                  icon={<Settings className="h-3.5 w-3.5" />}
                  onClick={() => {
                    navigate('/settings');
                    close();
                    onCloseMobile();
                  }}
                >
                  Profile & settings
                </MenuItem>
                <MenuItem
                  icon={<Download className="h-3.5 w-3.5" />}
                  onClick={() => {
                    handleExport();
                    close();
                  }}
                >
                  Export leads to CSV
                </MenuItem>
                <MenuItem
                  icon={<MapPin className="h-3.5 w-3.5" />}
                  onClick={() => {
                    navigate('/discover');
                    close();
                    onCloseMobile();
                  }}
                >
                  Discover restaurants
                </MenuItem>
                <MenuSeparator />
                <MenuItem
                  icon={<LogOut className="h-3.5 w-3.5" />}
                  onClick={() => {
                    close();
                    onCloseMobile();
                    void logout();
                  }}
                >
                  Sign out
                </MenuItem>
              </>
            )}
          </Popover>
        </div>
      </aside>
    </>
  );
}
