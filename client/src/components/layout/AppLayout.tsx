import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from '@/components/layout/Sidebar';
import { Topbar } from '@/components/layout/Topbar';
import { GlobalSearch } from '@/components/layout/GlobalSearch';
import { CopilotLauncher, CopilotPanel } from '@/components/copilot/CopilotPanel';
import { cn } from '@/lib/utils';

export function AppLayout() {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem('ri:sidebar-collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    try {
      window.localStorage.setItem('ri:sidebar-collapsed', String(collapsed));
    } catch {
      // Ignore storage failures.
    }
  }, [collapsed]);

  useEffect(() => {
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [location.pathname]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen((value) => !value);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="min-h-screen bg-[#f5f6f8]">
      <Sidebar
        collapsed={collapsed}
        onToggleCollapsed={() => setCollapsed((value) => !value)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        onOpenSearch={() => setSearchOpen(true)}
      />
      <div
        className={cn(
          'flex min-h-screen flex-col transition-[padding] duration-300 ease-out',
          collapsed ? 'lg:pl-[84px]' : 'lg:pl-[264px]',
        )}
      >
        <div className="pointer-events-none fixed inset-x-0 top-0 z-0 h-[340px] bg-[radial-gradient(60%_100%_at_70%_0%,rgba(239,130,16,0.05),transparent_70%)]" />
        <Topbar onOpenMobile={() => setMobileOpen(true)} onOpenSearch={() => setSearchOpen(true)} />
        <main className="relative z-10 mx-auto w-full max-w-[1600px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <Outlet />
        </main>
        <footer className="relative z-10 mx-auto flex w-full max-w-[1600px] flex-col items-center justify-between gap-2 px-4 pb-6 text-[10px] text-ink-400 sm:flex-row sm:px-6 lg:px-8">
          <p>
            Restaurant Intelligence · Kenya workspace · <span className="font-semibold text-ink-500">PRIVATE</span>
          </p>
          <p>Changes sync to your API and are cached in the browser. Live discovery activates when Google Places is configured.</p>
        </footer>
      </div>
      <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
      <CopilotLauncher />
      <CopilotPanel />
    </div>
  );
}
