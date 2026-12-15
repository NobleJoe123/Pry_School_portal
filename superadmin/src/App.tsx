import { useEffect, useRef, useState } from 'react';
import { BrowserRouter, Routes, Route, NavLink, Navigate, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, Building2, Palette, ShieldCheck,
  LogOut, Sun, Moon, Monitor, Check, Menu, X, ChevronLeft,
} from 'lucide-react';
import { platformApi, setAccessToken, type PlatformUser } from './api';
import { SkulifyLoader, SkulifyMark } from './components/SkulifyBrand';
import LoginPage from './pages/LoginPage';
import OverviewPage from './pages/OverviewPage';
import SchoolsPage from './pages/SchoolsPage';
import BrandingCustomizerPage from './pages/BrandingCustomizerPage';
import RbacManagerPage from './pages/RbacManagerPage';

type ThemeMode = 'light' | 'dark' | 'system';

const THEME_KEY = 'skulify_superadmin_theme';
const SIDEBAR_KEY = 'skulify_superadmin_sidebar_collapsed';

function getSystemTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined' || !window.matchMedia) return 'dark';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function parseTheme(raw: string | null): ThemeMode {
  return raw === 'light' || raw === 'dark' || raw === 'system' ? raw : 'system';
}

function AnimatedRoutes() {
  const location = useLocation();
  return (
    <div key={location.pathname} className="max-w-7xl mx-auto animate-route-in">
      <Routes>
        <Route path="/" element={<OverviewPage />} />
        <Route path="/schools" element={<SchoolsPage />} />
        <Route path="/branding" element={<BrandingCustomizerPage />} />
        <Route path="/rbac" element={<RbacManagerPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  );
}

const NAV_ITEMS = [
  { to: '/', label: 'Platform Overview', icon: LayoutDashboard, end: true },
  { to: '/schools', label: 'Schools & Onboarding', icon: Building2 },
  { to: '/branding', label: 'UI/UX Customizer', icon: Palette },
  { to: '/rbac', label: 'RBAC & Roles', icon: ShieldCheck },
];

export default function App() {
  const [user, setUser] = useState<PlatformUser | null>(null);
  const [booting, setBooting] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(SIDEBAR_KEY) === '1');
  const [theme, setTheme] = useState<ThemeMode>(() => parseTheme(localStorage.getItem(THEME_KEY)));
  const [systemTheme, setSystemTheme] = useState<'light' | 'dark'>(getSystemTheme);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const themeMenuRef = useRef<HTMLDivElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);

  const resolvedTheme = theme === 'system' ? systemTheme : theme;
  const isDark = resolvedTheme === 'dark';

  // Track OS color scheme live
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemTheme(e.matches ? 'dark' : 'light');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Cross-tab theme sync
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_KEY) setTheme(parseTheme(e.newValue));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Apply root class + color-scheme
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('light', 'dark');
    root.classList.add(resolvedTheme);
    root.style.colorScheme = resolvedTheme;
    localStorage.setItem(THEME_KEY, theme);
  }, [theme, resolvedTheme]);

  // Persist desktop sidebar collapse
  useEffect(() => {
    localStorage.setItem(SIDEBAR_KEY, collapsed ? '1' : '0');
  }, [collapsed]);

  // Close theme dropdown on outside click / Escape
  useEffect(() => {
    if (!themeMenuOpen) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (themeMenuRef.current && !themeMenuRef.current.contains(e.target as Node)) {
        setThemeMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setThemeMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown, { passive: true });
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [themeMenuOpen]);

  // Mobile drawer scroll-lock + Escape-to-close + focus first element
  useEffect(() => {
    if (!mobileOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    drawerRef.current?.querySelector<HTMLElement>('button, a')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [mobileOpen]);

  useEffect(() => {
    (async () => {
      if (localStorage.getItem('skulify_platform_has_session') !== '1') {
        setBooting(false);
        return;
      }
      try {
        const res = await platformApi.refresh();
        if (res.access && res.user) {
          setAccessToken(res.access);
          setUser(res.user);
        } else {
          localStorage.removeItem('skulify_platform_has_session');
        }
      } catch {
        localStorage.removeItem('skulify_platform_has_session');
        setAccessToken(null);
      } finally {
        setBooting(false);
      }
    })();
  }, []);

  const handleLogout = async () => {
    try {
      await platformApi.logout();
    } catch {
      // ignore
    }
    localStorage.removeItem('skulify_platform_has_session');
    setAccessToken(null);
    setUser(null);
  };

  if (booting) {
    return <SkulifyLoader fullscreen size="lg" label="Connecting to Skulify Control Plane..." />;
  }

  if (!user) {
    return <LoginPage onSuccess={setUser} />;
  }

  return (
    <BrowserRouter>
      <div className="h-[100dvh] flex bg-background text-foreground overflow-hidden">
        {/* Collapsible Desktop Sidebar */}
        <aside
          className={`hidden lg:flex flex-col border-e border-border bg-card shrink-0 transition-all duration-200 ${
            collapsed ? 'w-16' : 'w-64'
          }`}
        >
          <div className="h-16 px-4 border-b border-border flex items-center justify-between gap-2">
            {!collapsed ? (
              <>
                <div className="flex items-center gap-3 min-w-0">
                  <SkulifyMark size={30} />
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-foreground tracking-tight truncate">Skulify</p>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-primary truncate">Super Admin</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCollapsed(true)}
                  aria-label="Collapse sidebar"
                  className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors shrink-0"
                >
                  <ChevronLeft size={16} />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setCollapsed(false)}
                aria-label="Expand sidebar"
                className="mx-auto hover:opacity-85 transition-opacity"
              >
                <SkulifyMark size={28} />
              </button>
            )}
          </div>

          <nav className="flex-1 p-2.5 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  title={collapsed ? item.label : undefined}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                      collapsed ? 'justify-center' : ''
                    } ${
                      isActive
                        ? 'bg-primary text-primary-foreground shadow-sm shadow-primary/20'
                        : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                    }`
                  }
                >
                  <Icon size={16} className="shrink-0" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </NavLink>
              );
            })}
          </nav>

          <div className="p-2.5 border-t border-border space-y-2">
            {!collapsed && (
              <div className="px-3 py-2 rounded-xl bg-background border border-border">
                <p className="text-xs font-bold text-foreground truncate">{user.full_name}</p>
                <p className="text-[11px] text-muted-foreground truncate">{user.email}</p>
              </div>
            )}
            <button
              type="button"
              onClick={handleLogout}
              title={collapsed ? 'Sign Out' : undefined}
              className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-destructive/10 hover:bg-destructive/20 text-destructive text-xs font-semibold transition-colors"
            >
              <LogOut size={14} />
              {!collapsed && <span>Sign Out</span>}
            </button>
          </div>
        </aside>

        {/* Mobile Drawer (<1024px) */}
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex" role="dialog" aria-modal="true" aria-label="Super Admin navigation">
            <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
            <div
              ref={drawerRef}
              className="relative z-10 w-64 bg-card border-e border-border flex flex-col h-full shadow-2xl"
              style={{
                paddingTop: 'env(safe-area-inset-top, 0px)',
                paddingBottom: 'env(safe-area-inset-bottom, 0px)',
              }}
            >
              <div className="h-16 px-4 border-b border-border flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <SkulifyMark size={28} />
                  <span className="text-sm font-extrabold">Skulify Admin</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Close navigation"
                  className="p-1.5 rounded-lg hover:bg-muted"
                >
                  <X size={18} />
                </button>
              </div>
              <nav className="flex-1 p-3 space-y-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      onClick={() => setMobileOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold ${
                          isActive ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'
                        }`
                      }
                    >
                      <Icon size={16} />
                      <span>{item.label}</span>
                    </NavLink>
                  );
                })}
              </nav>
              <div className="p-3 border-t border-border">
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-destructive/10 text-destructive text-xs font-semibold"
                >
                  <LogOut size={14} /> Sign Out
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Main Content */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <header className="h-16 glass border-b border-border px-4 sm:px-6 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="lg:hidden p-2 rounded-xl hover:bg-muted text-muted-foreground"
                aria-label="Open menu"
              >
                <Menu size={18} />
              </button>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-success/10 border border-success/25 text-success text-[11px] font-bold truncate">
                <span className="w-1.5 h-1.5 rounded-full bg-success animate-pulse shrink-0" />
                Multi-Tenant SaaS Active
              </span>
            </div>

            {/* 3-Mode Theme Dropdown */}
            <div className="relative" ref={themeMenuRef}>
              <button
                type="button"
                onClick={() => setThemeMenuOpen((v) => !v)}
                className="p-2 rounded-xl bg-card border border-border text-muted-foreground hover:text-foreground hover:border-primary/40 transition-colors"
                aria-label="Theme mode"
                aria-haspopup="menu"
                aria-expanded={themeMenuOpen}
              >
                {isDark ? <Sun size={16} /> : <Moon size={16} />}
              </button>

              {themeMenuOpen && (
                <div
                  role="menu"
                  className="absolute end-0 top-full mt-2 w-36 rounded-xl bg-card border border-border shadow-xl p-1 z-50"
                >
                  {([
                    { id: 'light', label: 'Light', icon: Sun },
                    { id: 'dark', label: 'Dark', icon: Moon },
                    { id: 'system', label: 'System', icon: Monitor },
                  ] as const).map((opt) => {
                    const Icon = opt.icon;
                    const selected = theme === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={selected}
                        onClick={() => {
                          setTheme(opt.id);
                          setThemeMenuOpen(false);
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                          selected ? 'bg-primary/12 text-primary' : 'text-foreground hover:bg-muted'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2">
                          <Icon size={14} />
                          <span>{opt.label}</span>
                        </span>
                        {selected && <Check size={13} className="text-primary shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </header>

          <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 pb-24 lg:pb-8">
            <AnimatedRoutes />
          </main>
        </div>

        {/* 44x44px Floating Bottom-End Menu Button on Mobile/Tablet (<1024px) */}
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Open navigation menu"
          className="lg:hidden fixed end-4 z-30 w-11 h-11 rounded-2xl bg-primary text-primary-foreground shadow-lg shadow-primary/30 flex items-center justify-center"
          style={{ bottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))' }}
        >
          <Menu size={20} />
        </button>
      </div>
    </BrowserRouter>
  );
}
