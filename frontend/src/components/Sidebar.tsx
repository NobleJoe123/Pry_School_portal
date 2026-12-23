import { NavLink, useNavigate } from 'react-router-dom';
import { useState, useEffect } from 'react';
import {
    LayoutDashboard, Users, GraduationCap, UserCheck, BookOpen,
    CreditCard, CalendarCheck, Settings, LogOut, ChevronLeft,
    Bell, CalendarDays, FileText, MessageSquare, UploadCloud, FolderOpen, ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTenant } from '../context/TenantContext';
import { api, endpoints } from '../utils/api';
import SkulifyLogo from './ui/SkulifyLogo';

interface NavItem {
    label: string;
    icon: React.ReactNode;
    to: string;
    end?: boolean;
    badge?: number;
    roles: string[];
}

const NAV_ITEMS: NavItem[] = [
    // Admin navigation
    { label: 'Dashboard', icon: <LayoutDashboard size={18} />, to: '/dashboard', end: true, roles: ['admin'] },
    { label: 'Pupils', icon: <GraduationCap size={18} />, to: '/students', roles: ['admin'] },
    { label: 'Teachers', icon: <UserCheck size={18} />, to: '/teachers', roles: ['admin'] },
    { label: 'Parents', icon: <Users size={18} />, to: '/parents', roles: ['admin'] },
    { label: 'Academics', icon: <BookOpen size={18} />, to: '/academics', roles: ['admin'] },
    { label: 'Materials', icon: <FolderOpen size={18} />, to: '/admin/materials', roles: ['admin'] },
    { label: 'Finance', icon: <CreditCard size={18} />, to: '/finance', roles: ['admin'] },
    { label: 'Attendance', icon: <CalendarCheck size={18} />, to: '/attendance', roles: ['admin'] },
    { label: 'Reports', icon: <FileText size={18} />, to: '/reports', roles: ['admin'] },
    { label: 'Support Tickets', icon: <MessageSquare size={18} />, to: '/admin/tickets', roles: ['admin'] },
    { label: 'Notifications', icon: <Bell size={18} />, to: '/notifications', roles: ['admin'] },
    { label: 'School Calendar', icon: <CalendarDays size={18} />, to: '/calendar', roles: ['admin'] },
    { label: 'Roles & RBAC', icon: <ShieldCheck size={18} />, to: '/roles', roles: ['admin'] },

    // Teacher navigation
    { label: 'Dashboard', icon: <LayoutDashboard size={18} />, to: '/teacher', end: true, roles: ['teacher'] },
    { label: 'My Class', icon: <Users size={18} />, to: '/teacher/class', roles: ['teacher'] },
    { label: 'Attendance', icon: <CalendarCheck size={18} />, to: '/teacher/attendance', roles: ['teacher'] },
    { label: 'Enter Scores', icon: <BookOpen size={18} />, to: '/teacher/scores', roles: ['teacher'] },
    { label: 'Results / Reports', icon: <FileText size={18} />, to: '/teacher/reports', roles: ['teacher'] },
    { label: 'Upload Materials', icon: <UploadCloud size={18} />, to: '/teacher/materials', roles: ['teacher'] },
    { label: 'My Salary', icon: <CreditCard size={18} />, to: '/teacher/salary', roles: ['teacher'] },
    { label: 'Messages', icon: <MessageSquare size={18} />, to: '/teacher/messages', roles: ['teacher'] },
    { label: 'Notifications', icon: <Bell size={18} />, to: '/notifications', roles: ['teacher'] },
    { label: 'School Calendar', icon: <CalendarDays size={18} />, to: '/calendar', roles: ['teacher'] },

    // Parent navigation
    { label: 'Dashboard', icon: <LayoutDashboard size={18} />, to: '/parent', end: true, roles: ['parent'] },
    { label: 'My Children', icon: <GraduationCap size={18} />, to: '/parent/children', roles: ['parent'] },
    { label: 'Fee Payments', icon: <CreditCard size={18} />, to: '/parent/fees', roles: ['parent'] },
    { label: 'Academic Reports', icon: <FileText size={18} />, to: '/parent/reports', roles: ['parent'] },
    { label: 'Tickets & Messages', icon: <MessageSquare size={18} />, to: '/parent/tickets', roles: ['parent'] },
    { label: 'Notifications', icon: <Bell size={18} />, to: '/notifications', roles: ['parent'] },
    { label: 'School Calendar', icon: <CalendarDays size={18} />, to: '/calendar', roles: ['parent'] },

    // Student navigation
    { label: 'Dashboard', icon: <LayoutDashboard size={18} />, to: '/student', end: true, roles: ['student'] },
    { label: 'My Grades', icon: <BookOpen size={18} />, to: '/student/grades', roles: ['student'] },
    { label: 'My Attendance', icon: <CalendarCheck size={18} />, to: '/student/attendance', roles: ['student'] },
    { label: 'Notifications', icon: <Bell size={18} />, to: '/notifications', roles: ['student'] },
    { label: 'School Calendar', icon: <CalendarDays size={18} />, to: '/calendar', roles: ['student'] },
];

const BOTTOM_ITEMS = [
    { label: 'Settings', icon: <Settings size={18} />, to: '/settings', roles: ['admin', 'teacher', 'parent', 'student'] },
];

interface SidebarProps {
    collapsed: boolean;
    onToggle: () => void;
    onLinkClick?: () => void;
}

export default function Sidebar({ collapsed, onToggle, onLinkClick }: SidebarProps) {
    const { user, logout } = useAuth();
    const { tenant } = useTenant();
    const navigate = useNavigate();

    const handleLogout = async () => {
        await logout();
        navigate('/login');
    };

    const linkBase =
        'flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors duration-150 relative group';
    const activeClass = 'bg-primary/12 text-primary border border-primary/25 font-semibold';
    const inactiveClass = 'text-muted-foreground hover:text-foreground hover:bg-muted/70 border border-transparent';

    const userRole = user?.role || '';
    const roleLabel = userRole === 'student' ? 'Pupil' : userRole;
    const filteredNavItems = NAV_ITEMS.filter((item) => item.roles.includes(userRole));
    const [ticketUnread, setTicketUnread] = useState(0);

    useEffect(() => {
        if (userRole === 'admin') {
            api.get<{ count: number }>(endpoints.tickets.unreadCount)
                .then((d) => setTicketUnread(d.count))
                .catch(() => { });
        }
    }, [userRole]);

    const navItemsWithBadge = filteredNavItems.map((item) =>
        item.to === '/admin/tickets' && ticketUnread > 0
            ? { ...item, badge: ticketUnread }
            : item
    );

    return (
        <aside
            className={`flex flex-col h-[100dvh] sticky top-0 bg-card border-r border-border transition-all duration-200 shrink-0 ${collapsed ? 'w-14' : 'w-60'
                }`}
        >
            {/* Brand Header */}
            <div className="flex items-center justify-between px-3 py-4 border-b border-border min-h-[68px]">
                {!collapsed ? (
                    <>
                        <SkulifyLogo
                            size={34}
                            subtitle={`${tenant.shortName} · ${roleLabel ? `${roleLabel[0].toUpperCase()}${roleLabel.slice(1)}` : 'Portal'}`}
                        />
                        <button
                            type="button"
                            onClick={onToggle}
                            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors ml-1 shrink-0 hidden lg:inline-flex"
                            aria-label="Collapse sidebar"
                            title="Collapse sidebar"
                        >
                            <ChevronLeft size={16} />
                        </button>
                    </>
                ) : (
                    <button
                        type="button"
                        onClick={onToggle}
                        className="mx-auto flex items-center justify-center hover:opacity-85 transition-opacity"
                        title="Expand Sidebar"
                        aria-label="Expand sidebar"
                    >
                        <SkulifyLogo size={30} showWordmark={false} />
                    </button>
                )}
            </div>

            {/* Main Nav */}
            <nav className="flex-1 overflow-y-auto px-2 py-3 space-y-0.5">
                {navItemsWithBadge.map((item) => (
                    <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.end}
                        onClick={onLinkClick}
                        className={({ isActive }) =>
                            `${linkBase} ${collapsed ? 'justify-center px-2' : ''} ${isActive ? activeClass : inactiveClass}`
                        }
                        title={collapsed ? item.label : undefined}
                    >
                        <span className="shrink-0">{item.icon}</span>
                        {!collapsed && <span className="truncate">{item.label}</span>}
                        {item.badge && !collapsed && (
                            <span className="ml-auto bg-primary text-primary-foreground text-[10px] font-bold px-1.5 py-0.5 rounded-full min-w-[18px] text-center tabular-nums">
                                {item.badge}
                            </span>
                        )}
                        {item.badge && collapsed && (
                            <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-primary rounded-full" />
                        )}
                        {collapsed && (
                            <div className="hidden lg:block absolute left-full ml-3 px-2.5 py-1.5 bg-popover text-popover-foreground text-xs font-medium rounded-lg opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity whitespace-nowrap z-50 border border-border shadow-lg">
                                {item.label}
                            </div>
                        )}
                    </NavLink>
                ))}
            </nav>

            {/* Bottom Actions */}
            <div className="px-2 pb-2 space-y-0.5 border-t border-border pt-2.5">
                {BOTTOM_ITEMS.filter((i) => i.roles.includes(userRole)).map((item) => (
                    <NavLink
                        key={item.to}
                        to={item.to}
                        onClick={onLinkClick}
                        className={({ isActive }) =>
                            `${linkBase} ${collapsed ? 'justify-center px-2' : ''} ${isActive ? activeClass : inactiveClass}`
                        }
                        title={collapsed ? item.label : undefined}
                    >
                        <span className="shrink-0">{item.icon}</span>
                        {!collapsed && <span className="truncate">{item.label}</span>}
                        {collapsed && (
                            <div className="hidden lg:block absolute left-full ml-3 px-2.5 py-1.5 bg-popover text-popover-foreground text-xs font-medium rounded-lg opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity whitespace-nowrap z-50 border border-border shadow-lg">
                                {item.label}
                            </div>
                        )}
                    </NavLink>
                ))}

                <button
                    type="button"
                    onClick={handleLogout}
                    className={`${linkBase} ${collapsed ? 'justify-center px-2' : ''} ${inactiveClass} w-full text-left hover:text-destructive hover:bg-destructive/10`}
                    title={collapsed ? 'Sign Out' : undefined}
                >
                    <LogOut size={18} className="shrink-0" />
                    {!collapsed && <span>Sign Out</span>}
                    {collapsed && (
                        <div className="hidden lg:block absolute left-full ml-3 px-2.5 py-1.5 bg-popover text-popover-foreground text-xs font-medium rounded-lg opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity whitespace-nowrap z-50 border border-border shadow-lg">
                            Sign Out
                        </div>
                    )}
                </button>
            </div>

            {/* User Card */}
            {!collapsed && user && (
                <div className="px-3 pb-3 pt-2 border-t border-border">
                    <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-muted/60">
                        <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-600 to-emerald-500 flex items-center justify-center text-foreground text-xs font-bold shrink-0">
                            {user.first_name?.[0] || '?'}
                            {user.last_name?.[0] || ''}
                        </div>
                        <div className="min-w-0">
                            <p className="text-foreground text-xs font-semibold truncate">{user.full_name}</p>
                            <p className="text-muted-foreground text-[10px] capitalize truncate">{roleLabel}</p>
                        </div>
                    </div>
                </div>
            )}
        </aside>
    );
}
