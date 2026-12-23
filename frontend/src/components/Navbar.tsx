import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
    Bell, Menu, Check, CalendarDays, Wifi, WifiOff, CloudUpload,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSession } from '../context/SessionContext';
import { useTenant } from '../context/TenantContext';
import ThemeToggle from './ui/ThemeToggle';
import { api, endpoints } from '../utils/api';
import type { Notification } from '../types';
import { getList } from '../utils/helpers';

interface NavbarProps {
    onMenuClick: () => void;
    title?: string;
    showMenuIcon?: boolean;
}

export default function Navbar({ onMenuClick, title = 'Dashboard', showMenuIcon = false }: NavbarProps) {
    const { user } = useAuth();
    const { selectedYear, selectedTerm } = useSession();
    const { isOnline, outboxCount } = useTenant();
    const [notifications, setNotifications] = useState<Notification[]>([]);
    const [showDropdown, setShowDropdown] = useState(false);
    const dropdownRef = useRef<HTMLDivElement>(null);

    const dateStr = new Date().toLocaleDateString('en-US', {
        weekday: 'short', month: 'short', day: 'numeric', year: 'numeric',
    });

    useEffect(() => {
        if (!user) return;
        let active = true;
        const load = async () => {
            try {
                const res = await api.get<any>(`${endpoints.auth.notifications}?page_size=5`);
                if (active) setNotifications(getList<Notification>(res));
            } catch (err) {
                console.error('Failed to load navbar notifications', err);
            }
        };
        void load();
        const interval = setInterval(() => {
            void load();
        }, 60000);
        return () => {
            active = false;
            clearInterval(interval);
        };
    }, [user]);

    useEffect(() => {
        function handleOutsideClick(event: MouseEvent | TouchEvent) {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
                setShowDropdown(false);
            }
        }
        function handleEscape(event: KeyboardEvent) {
            if (event.key === 'Escape') setShowDropdown(false);
        }
        document.addEventListener('mousedown', handleOutsideClick);
        document.addEventListener('touchstart', handleOutsideClick, { passive: true });
        document.addEventListener('keydown', handleEscape);
        return () => {
            document.removeEventListener('mousedown', handleOutsideClick);
            document.removeEventListener('touchstart', handleOutsideClick);
            document.removeEventListener('keydown', handleEscape);
        };
    }, []);

    const handleMarkRead = async (id: string, e: React.MouseEvent) => {
        e.stopPropagation();
        try {
            await api.post(`${endpoints.auth.notifications}${id}/mark_read/`, {});
            setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
        } catch (err) {
            console.error(err);
        }
    };

    const unreadCount = notifications.filter((n) => !n.is_read).length;

    return (
        <header className="sticky top-0 z-30 glass border-x-0 border-t-0 flex items-center justify-between px-4 sm:px-6 py-3 min-h-[68px]">
            {/* Left */}
            <div className="flex items-center gap-3 min-w-0">
                <button
                    type="button"
                    title="Toggle navigation"
                    aria-label="Toggle navigation"
                    onClick={onMenuClick}
                    className={`p-2 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted transition-colors ${
                        showMenuIcon ? 'inline-flex' : 'inline-flex lg:hidden'
                    }`}
                >
                    <Menu size={18} />
                </button>
                <div className="min-w-0">
                    <h1 className="font-display text-foreground font-bold text-lg leading-tight truncate">
                        {title}
                    </h1>
                    <p className="text-muted-foreground text-xs hidden sm:block">{dateStr}</p>
                </div>
            </div>

            {/* Right */}
            <div className="flex items-center gap-2 sm:gap-2.5 relative" ref={dropdownRef}>
                {/* Active Session / Term Pill */}
                {(selectedYear || selectedTerm) && (
                    <div
                        className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary/10 border border-primary/20 text-primary text-xs font-semibold tabular-nums"
                        title="Active Academic Session & Term"
                    >
                        <CalendarDays size={13} />
                        <span>
                            {selectedYear?.name || 'Session'}
                            {selectedTerm ? ` · ${selectedTerm.name}` : ''}
                        </span>
                    </div>
                )}

                {/* Offline / Outbox Status Indicator */}
                {(!isOnline || outboxCount > 0) && (
                    <div
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold tabular-nums ${
                            !isOnline
                                ? 'bg-warning/15 border-warning/30 text-warning'
                                : 'bg-primary/10 border-primary/20 text-primary'
                        }`}
                        title={!isOnline ? 'Offline — changes queued locally' : `${outboxCount} queued item(s) waiting to sync`}
                    >
                        {!isOnline ? <WifiOff size={13} /> : <CloudUpload size={13} />}
                        <span className="hidden sm:inline">
                            {!isOnline ? 'Offline' : `${outboxCount} Syncing`}
                        </span>
                    </div>
                )}
                {isOnline && outboxCount === 0 && (
                    <span
                        className="hidden xl:inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-success bg-success/10"
                        title="Connected"
                    >
                        <Wifi size={12} />
                        Live
                    </span>
                )}

                {/* Theme Toggle (Light / Dark / System) */}
                <ThemeToggle />

                {/* Notifications Bell */}
                <button
                    type="button"
                    title="Notifications"
                    aria-label="Notifications"
                    onClick={() => setShowDropdown((v) => !v)}
                    className="relative p-2 rounded-xl bg-card border border-border text-muted-foreground hover:text-foreground hover:border-primary/40 transition-colors"
                >
                    <Bell size={16} />
                    {unreadCount > 0 && (
                        <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-primary rounded-full ring-2 ring-card" />
                    )}
                </button>

                {/* Notifications Dropdown Panel */}
                {showDropdown && (
                    <div className="absolute right-0 top-full mt-2 w-80 bg-popover text-popover-foreground border border-border rounded-2xl shadow-2xl overflow-hidden z-50 animate-fade-down origin-top-right">
                        <div className="px-4 py-3 border-b border-border flex items-center justify-between">
                            <span className="text-foreground font-bold text-xs">Recent Notifications</span>
                            {unreadCount > 0 && (
                                <span className="bg-primary/10 text-primary text-[10px] font-bold px-2 py-0.5 rounded-full tabular-nums">
                                    {unreadCount} new
                                </span>
                            )}
                        </div>

                        <div className="max-h-64 overflow-y-auto divide-y divide-border">
                            {notifications.map((n) => (
                                <div
                                    key={n.id}
                                    className={`p-3.5 hover:bg-muted/50 transition-colors flex gap-3 ${
                                        n.is_read ? 'opacity-65' : 'bg-primary/[0.04]'
                                    }`}
                                >
                                    <span
                                        className={`w-2 h-2 rounded-full shrink-0 mt-1.5 ${
                                            n.is_read ? 'bg-muted-foreground/30' : 'bg-primary'
                                        }`}
                                    />
                                    <div className="min-w-0 flex-1">
                                        <p className="text-foreground text-xs font-semibold truncate">{n.title}</p>
                                        <p className="text-muted-foreground text-[11px] mt-0.5 line-clamp-2 leading-relaxed">
                                            {n.message}
                                        </p>
                                    </div>
                                    {!n.is_read && (
                                        <button
                                            type="button"
                                            onClick={(e) => handleMarkRead(n.id, e)}
                                            className="p-1 text-muted-foreground hover:text-success hover:bg-muted rounded-lg self-start transition-colors"
                                            title="Mark as read"
                                        >
                                            <Check size={13} />
                                        </button>
                                    )}
                                </div>
                            ))}

                            {notifications.length === 0 && (
                                <div className="p-8 text-center text-muted-foreground text-xs">
                                    <Bell size={20} className="mx-auto mb-2 opacity-35" />
                                    No notifications yet.
                                </div>
                            )}
                        </div>

                        <Link
                            to="/notifications"
                            onClick={() => setShowDropdown(false)}
                            className="block p-3 border-t border-border text-center text-primary hover:bg-muted/50 text-xs font-semibold transition-colors"
                        >
                            View all notices
                        </Link>
                    </div>
                )}

                {/* User Pill */}
                {user && (
                    <div className="flex items-center gap-2.5 pl-2.5 border-l border-border">
                        <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-600 to-emerald-500 flex items-center justify-center text-foreground text-xs font-bold select-none">
                            {user.first_name?.[0] || '?'}
                            {user.last_name?.[0] || ''}
                        </div>
                        <div className="hidden sm:block">
                            <p className="text-foreground text-xs font-semibold leading-tight">{user.full_name}</p>
                            <p className="text-muted-foreground text-[10px] capitalize leading-none mt-0.5">
                                {user.role === 'student' ? 'Pupil' : user.role}
                            </p>
                        </div>
                    </div>
                )}
            </div>
        </header>
    );
}
