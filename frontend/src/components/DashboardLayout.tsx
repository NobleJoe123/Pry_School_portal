import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
    LayoutDashboard, GraduationCap, CreditCard, CalendarCheck,
    BookOpen, FileText, Users, Menu, X, History, RotateCcw,
} from 'lucide-react';
import Sidebar from './Sidebar';
import Navbar from './Navbar';
import { useAuth } from '../context/AuthContext';
import { useSession } from '../context/SessionContext';
import { ScrollToTopFab } from './ui/LayoutPrimitives';

const SIDEBAR_STORAGE_KEY = 'skulify_sidebar_collapsed';

const PAGE_TITLES: Record<string, string> = {
    '/dashboard': 'Operations Overview',
    '/students': 'Pupils',
    '/teachers': 'Teachers',
    '/parents': 'Parents',
    '/classes': 'Classes',
    '/academics': 'Academics',
    '/finance': 'Finance & Payroll',
    '/attendance': 'Attendance',
    '/reports': 'Report Cards',
    '/roles': 'Roles & RBAC',
    '/admin/materials': 'Lesson Materials',
    '/admin/tickets': 'Support Tickets',
    '/settings': 'Settings',
    '/notifications': 'Notifications',
    '/calendar': 'School Calendar',
    '/teacher': 'Teacher Hub',
    '/teacher/class': 'My Class',
    '/teacher/attendance': 'Class Attendance',
    '/teacher/scores': 'Enter Scores',
    '/teacher/reports': 'Results & Reports',
    '/teacher/materials': 'Upload Materials',
    '/teacher/salary': 'My Salary',
    '/teacher/messages': 'Messages',
    '/parent': 'Parent Portal',
    '/parent/children': 'My Children',
    '/parent/fees': 'Fee Payments',
    '/parent/reports': 'Academic Reports',
    '/parent/tickets': 'Support Tickets',
    '/student': 'Pupil Portal',
    '/student/grades': 'My Grades',
    '/student/attendance': 'My Attendance',
};

const MOBILE_TABS: Record<string, { label: string; to: string; icon: React.ReactNode; end?: boolean }[]> = {
    admin: [
        { label: 'Home', to: '/dashboard', icon: <LayoutDashboard size={18} />, end: true },
        { label: 'Pupils', to: '/students', icon: <GraduationCap size={18} /> },
        { label: 'Finance', to: '/finance', icon: <CreditCard size={18} /> },
        { label: 'Attendance', to: '/attendance', icon: <CalendarCheck size={18} /> },
    ],
    teacher: [
        { label: 'Home', to: '/teacher', icon: <LayoutDashboard size={18} />, end: true },
        { label: 'Class', to: '/teacher/class', icon: <Users size={18} /> },
        { label: 'Attend', to: '/teacher/attendance', icon: <CalendarCheck size={18} /> },
        { label: 'Scores', to: '/teacher/scores', icon: <BookOpen size={18} /> },
    ],
    parent: [
        { label: 'Home', to: '/parent', icon: <LayoutDashboard size={18} />, end: true },
        { label: 'Children', to: '/parent/children', icon: <GraduationCap size={18} /> },
        { label: 'Fees', to: '/parent/fees', icon: <CreditCard size={18} /> },
        { label: 'Reports', to: '/parent/reports', icon: <FileText size={18} /> },
    ],
    student: [
        { label: 'Home', to: '/student', icon: <LayoutDashboard size={18} />, end: true },
        { label: 'Grades', to: '/student/grades', icon: <BookOpen size={18} /> },
        { label: 'Attend', to: '/student/attendance', icon: <CalendarCheck size={18} /> },
    ],
};

function readInitialCollapsed(): boolean {
    try {
        return localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1';
    } catch {
        return false;
    }
}

export default function DashboardLayout() {
    const [collapsed, setCollapsed] = useState<boolean>(readInitialCollapsed);
    const [mobileOpen, setMobileOpen] = useState(false);
    const drawerRef = useRef<HTMLDivElement>(null);
    const lastTriggerRef = useRef<HTMLElement | null>(null);
    const location = useLocation();
    const { user } = useAuth();
    const { isHistorical, selectedYear, selectedTerm, resetToActive } = useSession();
    const title = PAGE_TITLES[location.pathname] ?? 'Portal';
    const mobileItems = MOBILE_TABS[user?.role || ''] || [];

    // Persist desktop sidebar collapse state
    useEffect(() => {
        try {
            localStorage.setItem(SIDEBAR_STORAGE_KEY, collapsed ? '1' : '0');
        } catch {
            // ignore storage errors
        }
    }, [collapsed]);

    // Mobile drawer: body scroll-lock, Escape-to-close, focus trap & restore
    useEffect(() => {
        if (!mobileOpen) return;

        lastTriggerRef.current = document.activeElement as HTMLElement | null;
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        const drawerEl = drawerRef.current;
        const focusables = drawerEl?.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        focusables?.[0]?.focus();

        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                setMobileOpen(false);
                return;
            }
            if (e.key === 'Tab' && focusables && focusables.length > 0) {
                const first = focusables[0];
                const last = focusables[focusables.length - 1];
                if (e.shiftKey && document.activeElement === first) {
                    e.preventDefault();
                    last.focus();
                } else if (!e.shiftKey && document.activeElement === last) {
                    e.preventDefault();
                    first.focus();
                }
            }
        };

        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.body.style.overflow = prevOverflow;
            document.removeEventListener('keydown', onKeyDown);
            lastTriggerRef.current?.focus();
        };
    }, [mobileOpen]);

    const handleMenuClick = () => {
        if (window.innerWidth >= 1024) {
            setCollapsed((c) => !c);
        } else {
            setMobileOpen(true);
        }
    };

    return (
        <div className="flex h-[100dvh] overflow-hidden bg-background text-foreground">
            {/* Mobile Drawer Backdrop */}
            <div
                aria-hidden="true"
                className={`fixed inset-0 z-40 bg-black/60 backdrop-blur-sm transition-opacity duration-200 lg:hidden print:hidden ${
                    mobileOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
                }`}
                onClick={() => setMobileOpen(false)}
            />

            {/* Desktop Sidebar + Mobile Slide-in Drawer */}
            <div
                ref={drawerRef}
                role={mobileOpen ? 'dialog' : undefined}
                aria-modal={mobileOpen ? true : undefined}
                aria-label={mobileOpen ? 'Navigation menu' : undefined}
                className={`fixed lg:relative inset-y-0 start-0 z-50 transform lg:transform-none transition-all duration-200 shrink-0 print:hidden ${
                    mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
                } ${collapsed ? 'lg:w-14' : 'lg:w-60'}`}
                style={{
                    paddingTop: 'env(safe-area-inset-top, 0px)',
                    paddingBottom: 'env(safe-area-inset-bottom, 0px)',
                }}
            >
                {mobileOpen && (
                    <button
                        type="button"
                        onClick={() => setMobileOpen(false)}
                        aria-label="Close navigation menu"
                        className="lg:hidden absolute top-4 end-3 z-10 p-2 rounded-xl bg-muted/80 text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
                    >
                        <X size={16} />
                    </button>
                )}
                <Sidebar
                    collapsed={mobileOpen ? false : collapsed}
                    onToggle={() => setCollapsed((c) => !c)}
                    onLinkClick={() => setMobileOpen(false)}
                />
            </div>

            {/* Main Workspace */}
            <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
                <Navbar onMenuClick={handleMenuClick} title={title} showMenuIcon={collapsed} />
                {isHistorical && (
                    <div className="bg-primary/12 border-b border-primary/25 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs print:hidden">
                        <div className="flex items-center gap-2 text-foreground">
                            <History size={14} className="text-primary shrink-0" />
                            <span>
                                <strong className="text-primary">Admin Historical Preview:</strong> Viewing{' '}
                                <strong>{selectedYear?.name}</strong>
                                {selectedTerm ? ` · ${selectedTerm.name}` : ''} (other users remain on the live active session).
                            </span>
                        </div>
                        <button
                            type="button"
                            onClick={resetToActive}
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-primary text-primary-foreground font-semibold hover:bg-primary/90 transition-colors"
                        >
                            <RotateCcw size={12} /> Return to Active Session
                        </button>
                    </div>
                )}
                <main className="flex-1 overflow-y-auto p-4 sm:p-6 pb-28 lg:pb-8">
                    <div key={location.pathname} className="animate-route-in">
                        <Outlet />
                    </div>
                </main>
                <ScrollToTopFab />
            </div>

            {/* 44x44px Touch-Target Floating Menu FAB (bottom-end on <1024px) */}
            <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden print:hidden fixed end-4 z-30 w-11 h-11 rounded-2xl bg-primary text-primary-foreground shadow-lg shadow-primary/30 flex items-center justify-center btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
                style={{
                    bottom: mobileItems.length > 0
                        ? 'calc(4.5rem + env(safe-area-inset-bottom, 0px))'
                        : 'calc(1rem + env(safe-area-inset-bottom, 0px))',
                }}
            >
                <Menu size={20} />
            </button>

            {/* Mobile Bottom Navigation Bar with iOS Safe-Area Inset */}
            {mobileItems.length > 0 && (
                <nav
                    aria-label="Mobile quick navigation"
                    className="fixed bottom-0 inset-x-0 z-30 lg:hidden glass border-t border-border px-2 pt-1.5 flex items-center justify-around print:hidden"
                    style={{ paddingBottom: 'calc(0.375rem + env(safe-area-inset-bottom, 0px))' }}
                >
                    {mobileItems.map((item) => (
                        <NavLink
                            key={item.to}
                            to={item.to}
                            end={item.end}
                            className={({ isActive }) =>
                                `flex flex-col items-center gap-0.5 px-3 py-1.5 rounded-xl text-[10px] font-semibold transition-colors ${
                                    isActive ? 'text-primary bg-primary/10' : 'text-muted-foreground'
                                }`
                            }
                        >
                            {item.icon}
                            <span>{item.label}</span>
                        </NavLink>
                    ))}
                </nav>
            )}
        </div>
    );
}
