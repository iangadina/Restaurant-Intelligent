import { useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  ChevronRight,
  Database,
  Download,
  Menu,
  Search,
  Settings,
  LogOut,
} from 'lucide-react';
import { useAppData } from '@/context/AppDataContext';
import { useToast } from '@/context/ToastContext';
import { Popover, MenuItem, MenuSeparator } from '@/components/ui/Popover';
import { Avatar } from '@/components/ui/Avatar';
import { ActivityIcon } from '@/components/leads/ActivityIcon';
import { PAGE_META } from '@/lib/constants';
import { getRecentActivities } from '@/lib/selectors';
import { cn, formatRelative } from '@/lib/utils';
import { exportLeadsCsv } from '@/services/csvService';

function resolveTitle(pathname: string): string {
  if (pathname.startsWith('/leads/')) return 'Lead profile';
  const key = Object.keys(PAGE_META).find((path) => path !== '/' && pathname.startsWith(path));
  return PAGE_META[key ?? '/']?.title ?? 'Workspace';
}

export function Topbar({
  onOpenMobile,
  onOpenSearch,
}: {
  onOpenMobile: () => void;
  onOpenSearch: () => void;
}) {
  const { leads, settings } = useAppData();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const activities = getRecentActivities(leads, 6);
  const hasRecent = activities.some(
    (item) => Date.now() - new Date(item.createdAt).getTime() < 24 * 60 * 60 * 1000,
  );
  const title = resolveTitle(location.pathname);

  const handleExport = () => {
    exportLeadsCsv(leads, settings.export);
    toast.success('Leads exported', `${leads.length} leads downloaded as CSV.`);
  };

  return (
    <header className="sticky top-0 z-30 flex h-[72px] items-center justify-between gap-3 border-b border-ink-200/70 bg-white/85 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobile}
          className="rounded-xl border border-ink-200 p-2 text-ink-600 transition hover:bg-ink-50 lg:hidden"
          aria-label="Open navigation"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="flex min-w-0 items-center gap-2 text-xs">
          <span className="hidden text-ink-400 sm:inline">Workspace</span>
          <ChevronRight className="hidden h-3 w-3 text-ink-300 sm:inline" />
          <span className="truncate font-semibold text-ink-900">{title}</span>
        </div>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={onOpenSearch}
          className="hidden h-9 items-center gap-2.5 rounded-xl border border-ink-200 bg-white px-3 text-xs text-ink-400 shadow-sm transition hover:border-ink-300 hover:text-ink-600 md:flex md:w-[240px] lg:w-[280px]"
        >
          <Search className="h-3.5 w-3.5" />
          <span className="flex-1 text-left">Search restaurants, leads…</span>
          <kbd className="rounded border border-ink-200 bg-ink-50 px-1.5 py-0.5 text-[9px] font-semibold text-ink-400">
            ⌘K
          </kbd>
        </button>
        <button
          type="button"
          onClick={onOpenSearch}
          className="rounded-xl p-2 text-ink-500 transition hover:bg-ink-50 md:hidden"
          aria-label="Search"
        >
          <Search className="h-5 w-5" />
        </button>

        {leads.some((lead) => lead.source === 'Google Places (Demo)') ? (
          <span className="hidden items-center gap-1.5 rounded-full border border-brand-200 bg-brand-50 px-2.5 py-1 text-[10px] font-bold text-brand-700 sm:inline-flex">
            <Database className="h-3 w-3" />
            DEMO DATA
          </span>
        ) : null}

        <Popover
          panelClassName="w-[340px] p-0"
          trigger={({ toggle }) => (
            <button
              type="button"
              onClick={toggle}
              className="relative rounded-xl p-2 text-ink-500 transition hover:bg-ink-50 hover:text-ink-800"
              aria-label="Recent activity"
            >
              <Bell className="h-5 w-5" />
              {hasRecent ? (
                <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full border-2 border-white bg-brand-500" />
              ) : null}
            </button>
          )}
        >
          {({ close }) => (
            <div>
              <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3">
                <div>
                  <p className="text-xs font-bold text-ink-950">Recent activity</p>
                  <p className="text-[10px] text-ink-400">Across your pipeline</p>
                </div>
                <span className="rounded-full bg-ink-100 px-2 py-0.5 text-[10px] font-bold text-ink-500">
                  {activities.length}
                </span>
              </div>
              <div className="max-h-[320px] overflow-y-auto p-1.5">
                {activities.length === 0 ? (
                  <p className="px-3 py-6 text-center text-xs text-ink-400">No activity yet.</p>
                ) : (
                  activities.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        navigate(`/leads/${item.leadId}`);
                        close();
                      }}
                      className="flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition hover:bg-ink-50"
                    >
                      <ActivityIcon type={item.type} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[11px] font-semibold text-ink-900">
                          {item.leadName}
                        </span>
                        <span className="mt-0.5 block text-[11px] leading-snug text-ink-500">
                          {item.message}
                        </span>
                        <span className="mt-0.5 block text-[9px] text-ink-400">
                          {item.actor} · {formatRelative(item.createdAt)}
                        </span>
                      </span>
                    </button>
                  ))
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  navigate('/');
                  close();
                }}
                className="w-full border-t border-ink-100 px-4 py-2.5 text-center text-[11px] font-semibold text-brand-600 transition hover:bg-brand-50"
              >
                View dashboard activity
              </button>
            </div>
          )}
        </Popover>

        <div className="mx-1 hidden h-6 w-px bg-ink-200 sm:block" />

        <Popover
          panelClassName="w-[236px]"
          trigger={({ toggle }) => (
            <button
              type="button"
              onClick={toggle}
              className="flex items-center gap-2 rounded-xl p-1 transition hover:bg-ink-50"
            >
              <Avatar name={settings.profile.name} size="sm" color="#0b1220" />
              <span className="hidden text-left lg:block">
                <span className="block max-w-[120px] truncate text-[11px] font-semibold text-ink-900">
                  {settings.profile.name}
                </span>
                <span className="block text-[9px] text-ink-400">{settings.profile.role}</span>
              </span>
            </button>
          )}
        >
          {({ close }) => (
            <>
              <div className="px-3 py-2">
                <p className="text-xs font-semibold text-ink-900">{settings.profile.name}</p>
                <p className="truncate text-[10px] text-ink-500">{settings.business.name}</p>
              </div>
              <MenuSeparator />
              <MenuItem
                icon={<Settings className="h-3.5 w-3.5" />}
                onClick={() => {
                  navigate('/settings');
                  close();
                }}
              >
                Workspace settings
              </MenuItem>
              <MenuItem
                icon={<Download className="h-3.5 w-3.5" />}
                onClick={() => {
                  handleExport();
                  close();
                }}
              >
                Export leads
              </MenuItem>
              <MenuSeparator />
              <MenuItem
                icon={<LogOut className="h-3.5 w-3.5" />}
                onClick={() => {
                  toast.info('Demo session', 'This demo syncs with the bundled API — no sign-out required.');
                  close();
                }}
              >
                Session information
              </MenuItem>
            </>
          )}
        </Popover>
      </div>
    </header>
  );
}
