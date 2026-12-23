import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
    GraduationCap, UserCheck, UserPlus, BookOpen, RefreshCw,
    X, CheckCircle, ClipboardCheck, AlertTriangle, CreditCard,
    Activity, Calendar, ChevronRight,
    CheckSquare, AlertCircle, School, UserCircle,
} from 'lucide-react';
import { api, endpoints } from '../../utils/api';
import { useDialog } from '../../context/DialogContext';
import type { DashboardStats } from '../../types';
import RecentNotifications from '../../components/RecentNotifications';
import { AnimatedNumber, CollapsibleBand } from '../../components/ui/LayoutPrimitives';
import { usePersistedSet } from '../../hooks/usePersistedSet';

// ──────────────────────────────────────────────────────────────────────────────
// Helper sub-components
// ──────────────────────────────────────────────────────────────────────────────

const Skeleton = ({ className }: { className?: string }) => (
    <div className={`bg-muted rounded animate-pulse ${className}`} />
);

function TermBanner({ term }: { term: DashboardStats['current_term'] }) {
    if (!term) return null;
    const start = new Date(term.start_date);
    const end = new Date(term.end_date);
    const now = new Date();
    const total = end.getTime() - start.getTime();
    const elapsed = Math.max(0, now.getTime() - start.getTime());
    const pct = Math.min(100, Math.round((elapsed / total) * 100));

    return (
        <div className="rounded-2xl bg-card border border-primary/25 px-5 py-3.5 flex flex-wrap items-center gap-4 justify-between shadow-sm">
            <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-primary/12 border border-primary/25 flex items-center justify-center text-primary shrink-0">
                    <Calendar size={16} />
                </div>
                <div>
                    <p className="text-primary font-bold text-sm">{term.name} &nbsp;·&nbsp; {term.academic_year}</p>
                    <p className="text-muted-foreground text-xs mt-0.5">
                        {start.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} –{' '}
                        {end.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </p>
                </div>
            </div>
            <div className="flex items-center gap-3 flex-1 min-w-[180px] max-w-xs">
                <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden">
                    <div className="h-full bg-primary rounded-full transition-all" style={{ width: `${pct}%` }} />
                </div>
                <span className="text-primary text-xs font-bold tabular-nums shrink-0">{pct}%</span>
            </div>
        </div>
    );
}

interface SummaryCardProps {
    label: string;
    value: number | string;
    icon: React.ReactNode;
    iconBg: string;
    iconColor: string;
    subtext?: string;
    to?: string;
    alert?: boolean;
    loading?: boolean;
}

function SummaryCard({ label, value, icon, iconBg, iconColor, subtext, to, alert, loading }: SummaryCardProps) {
    const inner = (
        <div className={`group rounded-2xl bg-card border p-5 flex flex-col gap-3 hover-lift shadow-sm relative ${alert ? 'border-warning/40 hover:border-warning/60' : 'border-border hover:border-primary/40'}`}>
            {/* Status indicator */}
            <div className="absolute left-3 top-3 w-2 h-2 rounded-full animate-pulse" style={{ background: alert ? '#f59e0b' : '#10b981' }} />
            <div className="flex items-center justify-between">
                <div className={`w-10 h-10 rounded-xl ${iconBg} border border-border flex items-center justify-center ${iconColor} transition-transform duration-200 group-hover:scale-105`}>
                    {icon}
                </div>
                {alert && <AlertCircle size={14} className="text-warning" />}
                {to && !alert && <ChevronRight size={14} className="text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5" />}
            </div>
            <div>
                {loading ? (
                    <>
                        <Skeleton className="h-7 w-20 mb-1" />
                        <Skeleton className="h-3 w-24" />
                    </>
                ) : (
                    <>
                        <p className="text-2xl font-extrabold text-foreground tabular-nums">
                            {typeof value === 'number' ? <AnimatedNumber value={value} /> : value}
                        </p>
                        <p className="text-muted-foreground text-xs mt-0.5 font-medium">{label}</p>
                        {subtext && <p className={`hidden sm:block text-xs mt-1 font-semibold ${alert ? 'text-warning' : 'text-muted-foreground'}`}>{subtext}</p>}
                        {/* Quick action */}
                        {!loading && to && (
                            <div className="mt-3">
                                <span className="text-primary text-xs font-semibold inline-flex items-center gap-1">Take Action &rarr;</span>
                            </div>
                        )}
                    </>
                )}
            </div>
        </div>
    );
    if (to) return <Link to={to} className="block btn-press">{inner}</Link>;
    return inner;
}

function AttendanceWidget({ attendance, loading }: { attendance: DashboardStats['attendance_today'] | undefined; loading: boolean }) {
    if (!attendance) return null;
    const { present, absent, late, rate, classes_submitted } = attendance;
    const total = present + absent + late;
    const bars = [
        { label: 'Present', val: present, color: '#10b981', bg: 'bg-emerald-500' },
        { label: 'Absent', val: absent, color: '#ef4444', bg: 'bg-red-500' },
        { label: 'Late', val: late, color: '#f59e0b', bg: 'bg-amber-500' },
    ];
    return (
        <div className="rounded-2xl bg-card border border-border p-5 flex flex-col gap-4 shadow-sm">
            <div className="flex items-center justify-between">
                <div>
                    <h3 className="text-foreground font-bold text-sm">Today's Attendance</h3>
                    <p className="text-muted-foreground text-xs mt-0.5">{new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
                </div>
                <div className="text-end">
                    <p className="text-2xl font-black text-success tabular-nums">{loading ? '—' : `${rate}%`}</p>
                    <p className="text-muted-foreground text-[10px]">Attendance Rate</p>
                </div>
            </div>
            {loading ? (
                <Skeleton className="h-2 w-full rounded-full" />
            ) : (
                <div className="h-2 rounded-full bg-muted overflow-hidden flex">
                    {total > 0 && bars.map(b => (
                        <div key={b.label} className="h-full transition-all" style={{ width: `${(b.val / total) * 100}%`, background: b.color }} />
                    ))}
                </div>
            )}
            <div className="grid grid-cols-3 gap-2">
                {bars.map(b => (
                    <div key={b.label} className="bg-background rounded-xl p-3 text-center border border-border">
                        {loading ? <Skeleton className="h-5 w-10 mx-auto mb-1" /> : (
                            <p className="text-lg font-extrabold tabular-nums" style={{ color: b.color }}>
                                <AnimatedNumber value={b.val} />
                            </p>
                        )}
                        <p className="text-muted-foreground text-[11px] font-medium">{b.label}</p>
                    </div>
                ))}
            </div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground border-t border-border pt-3">
                <ClipboardCheck size={12} />
                <span className="tabular-nums">{loading ? '—' : classes_submitted} class(es) submitted attendance today</span>
                <Link to="/attendance" className="ml-auto text-primary hover:underline font-semibold flex items-center gap-1">
                    View All <ChevronRight size={12} />
                </Link>
            </div>
        </div>
    );
}

function FinanceWidget({ finance, loading }: { finance: DashboardStats['finance'] | undefined; loading: boolean }) {
    if (!finance) return null;
    const { outstanding_fees_count, collected_today, fee_defaulters } = finance;
    return (
        <div className="rounded-2xl bg-card border border-border p-5 flex flex-col gap-4 shadow-sm">
            <div className="flex items-center justify-between">
                <div>
                    <h3 className="text-foreground font-bold text-sm">Fee Collection</h3>
                    <p className="text-muted-foreground text-xs mt-0.5">Outstanding & Today's Collections</p>
                </div>
                <Link to="/finance" className="text-primary text-xs hover:underline font-semibold flex items-center gap-1">
                    Open Ledger <ChevronRight size={12} />
                </Link>
            </div>
            <div className="grid grid-cols-2 gap-3">
                <div className="bg-background border border-border rounded-xl p-3 text-center">
                    {loading ? <Skeleton className="h-6 w-16 mx-auto mb-1" /> : (
                        <p className="text-xl font-extrabold text-destructive tabular-nums">
                            <AnimatedNumber value={outstanding_fees_count} />
                        </p>
                    )}
                    <p className="text-muted-foreground text-[11px] font-medium">Outstanding Fees</p>
                </div>
                <div className="bg-background border border-border rounded-xl p-3 text-center">
                    {loading ? <Skeleton className="h-6 w-16 mx-auto mb-1" /> : (
                        <p className="text-xl font-extrabold text-success tabular-nums">
                            <AnimatedNumber value={collected_today} prefix="₦" />
                        </p>
                    )}
                    <p className="text-muted-foreground text-[11px] font-medium">Collected Today</p>
                </div>
            </div>
            {fee_defaulters.length > 0 && (
                <div>
                    <p className="text-[11px] font-bold text-destructive uppercase tracking-wider mb-2">Fee Defaulters</p>
                    <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                        {fee_defaulters.map((d, i) => (
                            <div key={i} className="flex items-center justify-between bg-destructive/5 border border-destructive/15 rounded-xl px-3 py-2">
                                <div>
                                    <p className="text-foreground text-xs font-semibold">{d.name}</p>
                                    <p className="text-muted-foreground text-[11px]">{d.class_name} · {d.fee_type}</p>
                                </div>
                                <span className="text-destructive text-xs font-bold tabular-nums">₦{d.balance.toLocaleString()}</span>
                            </div>
                        ))}
                    </div>
                </div>
            )}
            {!loading && fee_defaulters.length === 0 && (
                <div className="flex items-center gap-2 text-success text-xs bg-success/10 border border-success/20 rounded-xl px-3 py-2.5">
                    <CheckSquare size={14} />
                    <span className="font-semibold">No outstanding fee defaulters today</span>
                </div>
            )}
        </div>
    );
}

function ClassesWidget({ classes, loading }: { classes: DashboardStats['classes_overview']; loading: boolean }) {
    return (
        <div className="rounded-2xl bg-card border border-border p-5 flex flex-col gap-4 shadow-sm">
            <div className="flex items-center justify-between">
                <div>
                    <h3 className="text-foreground font-bold text-sm">Class Overview</h3>
                    <p className="text-muted-foreground text-xs mt-0.5">Active classes & pupil distribution</p>
                </div>
                <Link to="/academics" className="text-primary text-xs hover:underline font-semibold flex items-center gap-1">
                    Manage <ChevronRight size={12} />
                </Link>
            </div>
            {loading ? (
                <div className="space-y-2">
                    {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-10 w-full rounded-xl" />)}
                </div>
            ) : classes.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
                    <School size={28} className="mb-2 opacity-40" />
                    <p className="text-xs">No classes configured yet</p>
                </div>
            ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                    {classes.map(cls => (
                        <div key={cls.id} className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-background border border-border hover:border-primary/30 transition-colors">
                            <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center text-primary text-xs font-extrabold">
                                    {cls.name.slice(0, 2)}
                                </div>
                                <div>
                                    <p className="text-foreground text-xs font-semibold">{cls.name}</p>
                                    <p className="text-muted-foreground text-[11px]">{cls.teacher_name || 'No class teacher'}</p>
                                </div>
                            </div>
                            <div className="text-right">
                                <p className="text-foreground text-sm font-extrabold tabular-nums">{cls.pupil_count}</p>
                                <p className="text-muted-foreground text-[10px]">Pupils</p>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

function AttendanceMonitor({ classes, attendance: _attendance, loading }: { classes: DashboardStats['classes_overview']; attendance: DashboardStats['attendance_today'] | undefined; loading: boolean }) {
    return (
        <div className="rounded-2xl bg-card border border-border p-5 shadow-sm">
            <div className="flex items-center justify-between mb-3">
                <div>
                    <h3 className="text-foreground font-bold text-sm">Attendance Monitor</h3>
                    <p className="text-muted-foreground text-xs mt-0.5">Quick class submission status</p>
                </div>
                <div className="text-muted-foreground text-xs tabular-nums">Today · {new Date().toLocaleDateString('en-GB')}</div>
            </div>
            {loading ? (
                <div className="space-y-2">
                    {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-10 w-full rounded-xl" />)}
                </div>
            ) : (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                    {classes.map((cls) => {
                        const submitted = (cls as any).attendance_submitted;
                        const status = submitted === true ? 'submitted' : submitted === false ? 'pending' : 'unknown';
                        return (
                            <div key={cls.id} className={`p-3 rounded-xl border ${status === 'submitted' ? 'border-success/25 bg-success/5' : status === 'pending' ? 'border-warning/25 bg-warning/5' : 'border-border bg-background'} flex items-center justify-between`}>
                                <div>
                                    <p className="text-foreground text-sm font-semibold">{cls.name}</p>
                                    <p className="text-muted-foreground text-xs tabular-nums">{cls.pupil_count} Pupils</p>
                                </div>
                                <div className="text-right">
                                    {status === 'submitted' && <span className="text-success text-xs font-bold">Submitted</span>}
                                    {status === 'pending' && <span className="text-warning text-xs font-bold">Pending</span>}
                                    {status === 'unknown' && <span className="text-muted-foreground text-xs">—</span>}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

function QuickActions() {
    const actions = [
        { label: 'Register Pupil', to: '/students', primary: true },
        { label: 'Add Teacher', to: '/teachers' },
        { label: 'Manage Classes', to: '/classes' },
        { label: 'Record Payment', to: '/finance' },
        { label: 'Publish Term Results', to: '/reports' },
        { label: 'Send School Notice', to: '/notifications' },
    ];
    return (
        <div className="rounded-2xl bg-card border border-border p-4 flex gap-2.5 flex-wrap shadow-sm">
            {actions.map(a => (
                <Link
                    key={a.to}
                    to={a.to}
                    className={`px-4 py-2.5 rounded-xl text-xs font-semibold transition-all flex items-center gap-2 ${
                        a.primary
                            ? 'bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm shadow-primary/20'
                            : 'bg-background border border-border text-foreground hover:border-primary/40 hover:bg-muted/60'
                    }`}
                >
                    {a.label}
                </Link>
            ))}
        </div>
    );
}

function ActivityFeed({ items, loading }: { items: DashboardStats['activity_feed']; loading: boolean }) {
    const colorMap: Record<string, string> = {
        emerald: 'border-success/20 bg-success/5',
        amber: 'border-warning/20 bg-warning/5',
        sky: 'border-primary/20 bg-primary/5',
        red: 'border-destructive/20 bg-destructive/5',
    };
    const dotMap: Record<string, string> = {
        emerald: 'bg-success',
        amber: 'bg-warning',
        sky: 'bg-primary',
        red: 'bg-destructive',
    };
    return (
        <div className="rounded-2xl bg-card border border-border p-5 flex flex-col gap-4 shadow-sm">
            <div className="flex items-center justify-between">
                <div>
                    <h3 className="text-foreground font-bold text-sm">School Activity</h3>
                    <p className="text-muted-foreground text-xs mt-0.5">Recent events & enrollment requests</p>
                </div>
                <div className="w-2 h-2 rounded-full bg-success animate-pulse" />
            </div>
            {loading ? (
                <div className="space-y-3">
                    {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12 w-full rounded-xl" />)}
                </div>
            ) : items.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
                    <Activity size={28} className="mb-2 opacity-40" />
                    <p className="text-xs">No recent activity</p>
                </div>
            ) : (
                <div className="space-y-2">
                    {items.map((item, i) => (
                        <div key={i} className={`flex items-start gap-3 px-3 py-2.5 rounded-xl border ${colorMap[item.color] || colorMap.sky}`}>
                            <div className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${dotMap[item.color] || dotMap.sky}`} />
                            <div className="flex-1 min-w-0">
                                <p className="text-foreground text-xs font-semibold truncate">{item.title}</p>
                                <p className="text-muted-foreground text-[11px] mt-0.5">{item.subtitle}</p>
                            </div>
                            {item.time && (
                                <span className="text-muted-foreground text-[10px] shrink-0 mt-0.5 tabular-nums">
                                    {new Date(item.time).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                                </span>
                            )}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

// ──────────────────────────────────────────────────────────────────────────────
// Enrollment tables (kept from existing implementation)
// ──────────────────────────────────────────────────────────────────────────────

function EnrollmentTable({
    enrollments,
    loading,
    onApprove,
    onDeny,
    onViewDetails
}: {
    enrollments: any[];
    loading: boolean;
    onApprove: (id: string) => void;
    onDeny: (id: string) => void;
    onViewDetails: (enrollment: any) => void;
}) {
    const pending = enrollments.filter(e => e.status === 'pending');

    if (loading || pending.length === 0) return null;

    return (
        <div className="rounded-2xl bg-card border border-warning/35 overflow-hidden shadow-sm">
            <div className="flex items-center justify-between px-5 py-4 border-b border-warning/20 bg-warning/10">
                <div className="flex items-center gap-3">
                    <div className="w-2 h-2 rounded-full bg-warning animate-pulse" />
                    <h3 className="text-foreground font-bold text-sm">Action Required: Pending Enrollment Requests</h3>
                </div>
                <span className="text-xs font-bold bg-warning/20 text-warning px-2.5 py-1 rounded-full tabular-nums">{pending.length} Pending</span>
            </div>
            <div className="overflow-x-auto">
                <table className="w-full text-sm">
                    <thead>
                        <tr className="border-b border-border bg-muted/40">
                            <th className="text-left px-5 py-3 text-muted-foreground text-[11px] font-semibold uppercase tracking-wider">Parent Name</th>
                            <th className="text-left px-5 py-3 text-muted-foreground text-[11px] font-semibold uppercase tracking-wider">Pupils</th>
                            <th className="text-left px-5 py-3 text-muted-foreground text-[11px] font-semibold uppercase tracking-wider">Submitted</th>
                            <th className="text-right px-5 py-3 text-muted-foreground text-[11px] font-semibold uppercase tracking-wider">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {pending.map((req) => (
                            <tr key={req.id} className="border-b border-border/60 hover:bg-muted/40 transition-colors">
                                <td className="px-5 py-3.5">
                                    <p className="text-foreground text-sm font-semibold">{req.parent_first_name} {req.parent_last_name}</p>
                                    <p className="text-muted-foreground text-xs font-mono mt-0.5">{req.parent_email}</p>
                                </td>
                                <td className="px-5 py-3.5 text-foreground text-sm font-medium tabular-nums">
                                    {req.students_data?.length || 0} Pupil(s)
                                </td>
                                <td className="px-5 py-3.5 text-muted-foreground text-xs tabular-nums">
                                    {new Date(req.created_at).toLocaleDateString()}
                                </td>
                                <td className="px-5 py-3.5 text-right">
                                    <div className="flex items-center justify-end gap-2">
                                        <button onClick={() => onViewDetails(req)} className="px-3 py-1.5 bg-background hover:bg-muted text-foreground text-xs font-semibold rounded-lg transition-all border border-border">
                                            Review
                                        </button>
                                        <button onClick={() => onDeny(req.id)} className="px-3 py-1.5 bg-destructive/10 hover:bg-destructive/20 text-destructive text-xs font-semibold rounded-lg transition-all">
                                            Decline
                                        </button>
                                        <button onClick={() => onApprove(req.id)} className="px-3.5 py-1.5 bg-success hover:bg-success/90 text-success-foreground text-xs font-bold rounded-lg transition-all shadow-sm">
                                            Approve Enrollment
                                        </button>
                                    </div>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

// ──────────────────────────────────────────────────────────────────────────────
// Main Dashboard Component
// ──────────────────────────────────────────────────────────────────────────────

export default function AdminDashboard() {
    const { confirm, showAlert } = useDialog();
    const [stats, setStats] = useState<DashboardStats | null>(null);
    const [enrollments, setEnrollments] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [refreshing, setRefreshing] = useState(false);

    // Modal states
    const [selectedEnrollment, setSelectedEnrollment] = useState<any | null>(null);
    const [isDetailOpen, setIsDetailOpen] = useState(false);
    const [successData, setSuccessData] = useState<any | null>(null);
    const [isSuccessOpen, setIsSuccessOpen] = useState(false);

    const fetchData = useCallback(async () => {
        try {
            const [statsData, enrollData] = await Promise.all([
                api.get<DashboardStats>(endpoints.auth.dashboardStats),
                api.get<{ results: any[] }>(`${endpoints.auth.enrollment}`)
            ]);
            setStats(statsData);
            setEnrollments(Array.isArray(enrollData) ? enrollData : (enrollData as any).results || []);
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Failed to load dashboard data.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, []);

    const handleApprove = async (id: string) => {
        try {
            const response = await api.post<any>(`${endpoints.auth.enrollment}${id}/approve/`, {});
            setSuccessData(response);
            setIsSuccessOpen(true);
            fetchData();
        } catch (err: any) {
            await showAlert({
                title: 'Approval Failed',
                message: err.message || 'Failed to approve enrollment.',
                variant: 'danger'
            });
        }
    };

    const handleDeny = async (id: string) => {
        if (!await confirm({
            title: 'Deny Enrollment',
            message: "Are you sure you want to deny this enrollment request?",
            confirmText: 'Deny Enrollment',
            variant: 'danger'
        })) return;
        try {
            await api.post(`${endpoints.auth.enrollment}${id}/deny/`, {});
            fetchData();
        } catch (err: any) {
            await showAlert({
                title: 'Denial Failed',
                message: err.message || 'Failed to deny enrollment.',
                variant: 'danger'
            });
        }
    };

    const handleRefresh = () => {
        setRefreshing(true);
        fetchData();
    };

    useEffect(() => { fetchData(); }, [fetchData]);

    const collapsedBands = usePersistedSet('skulify_admin_collapsed_bands');
    const pendingEnrollments = enrollments.filter(e => e.status === 'pending').length;
    const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

    // Summary cards data
    const summaryCards = [
        {
            label: 'Total Pupils',
            value: stats?.total_pupils ?? 0,
            icon: <GraduationCap size={18} />,
            iconBg: 'bg-sky-500/15',
            iconColor: 'text-sky-400',
            subtext: `${stats?.active_students ?? 0} active`,
            to: '/students',
        },
        {
            label: 'Total Teachers',
            value: stats?.total_teachers ?? 0,
            icon: <UserCheck size={18} />,
            iconBg: 'bg-violet-500/15',
            iconColor: 'text-violet-400',
            subtext: 'On staff',
            to: '/teachers',
        },
        {
            label: 'Classes Running',
            value: stats?.active_classes ?? 0,
            icon: <BookOpen size={18} />,
            iconBg: 'bg-indigo-500/15',
            iconColor: 'text-indigo-400',
            subtext: `of ${stats?.total_classes ?? 0} total`,
            to: '/academics',
        },
        {
            label: 'Attendance Submitted',
            value: stats?.attendance_today?.classes_submitted ?? 0,
            icon: <ClipboardCheck size={18} />,
            iconBg: 'bg-emerald-500/15',
            iconColor: 'text-emerald-400',
            subtext: `${stats?.attendance_today?.classes_submitted ?? 0} classes submitted`,
        },
        {
            label: 'Pending Fees',
            value: stats?.finance?.outstanding_fees_count ?? 0,
            icon: <CreditCard size={18} />,
            iconBg: 'bg-red-500/15',
            iconColor: 'text-red-400',
            subtext: 'Need collection',
            to: '/finance',
            alert: (stats?.finance?.outstanding_fees_count ?? 0) > 0,
        },
        {
            label: 'New Admissions',
            value: stats?.new_admissions ?? 0,
            icon: <UserPlus size={18} />,
            iconBg: 'bg-amber-500/15',
            iconColor: 'text-amber-400',
            subtext: 'This week',
            alert: pendingEnrollments > 0,
        },
    ];

    return (
        <div className="space-y-6 max-w-screen-xl">
            {/* Header */}
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                        <h2 className="font-display text-foreground text-2xl font-black tracking-tight">
                            Operations Center
                        </h2>
                        {pendingEnrollments > 0 && (
                            <span className="text-xs font-bold bg-warning/15 text-warning border border-warning/30 px-2.5 py-0.5 rounded-full inline-flex items-center gap-1 tabular-nums">
                                <AlertTriangle size={10} /> {pendingEnrollments} Pending
                            </span>
                        )}
                    </div>
                    <p className="text-muted-foreground text-sm">{today}</p>
                </div>
                <button
                    type="button"
                    onClick={handleRefresh}
                    disabled={refreshing}
                    className="btn-press flex items-center gap-2 px-4 py-2 rounded-xl bg-card border border-border text-muted-foreground hover:text-foreground hover:border-primary/40 transition-all text-sm font-medium disabled:opacity-50 shadow-sm"
                >
                    <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} /> Refresh
                </button>
            </div>

            {error && (
                <div className="px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm flex items-center gap-2">
                    <AlertTriangle size={14} /> {error}
                </div>
            )}

            {/* Term Banner */}
            {!loading && <TermBanner term={stats?.current_term ?? null} />}

            {/* Quick Actions - visible without scrolling */}
            <QuickActions />

            {/* Section 1: Today's Summary – Responsive 2 → 3 → 6 KPI Grid */}
            <div>
                <div className="flex items-center gap-2 mb-3">
                    <Activity size={14} className="text-primary" />
                    <p className="text-primary text-xs font-bold uppercase tracking-widest">Today's School Summary</p>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
                    {summaryCards.map((card, idx) => (
                        <div key={card.label} className={`animate-fade-up stagger-${Math.min(idx + 1, 6)}`}>
                            <SummaryCard {...card} loading={loading} />
                        </div>
                    ))}
                </div>
            </div>

            {/* Responsive 9:3 Split on Desktop (lg:grid-cols-4), Single Column with Collapsible Bands on Mobile */}
            <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-start">
                {/* Primary Operations Column (9/12 on lg+) */}
                <div className="lg:col-span-3 space-y-6 min-w-0">
                    <CollapsibleBand
                        title="Pending Admissions & Enrolments"
                        subtitle="Review entrance exams & approve pupils"
                        collapsed={collapsedBands.has('enrollments')}
                        onToggle={() => collapsedBands.toggle('enrollments')}
                    >
                        <EnrollmentTable
                            enrollments={enrollments}
                            loading={loading}
                            onApprove={handleApprove}
                            onDeny={handleDeny}
                            onViewDetails={(req) => { setSelectedEnrollment(req); setIsDetailOpen(true); }}
                        />
                    </CollapsibleBand>

                    <CollapsibleBand
                        title="Attendance & Finance Monitor"
                        subtitle="Live roll call & tuition collection"
                        collapsed={collapsedBands.has('ops')}
                        onToggle={() => collapsedBands.toggle('ops')}
                    >
                        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                            <AttendanceMonitor classes={stats?.classes_overview ?? []} attendance={stats?.attendance_today} loading={loading} />
                            <FinanceWidget finance={stats?.finance} loading={loading} />
                        </div>
                    </CollapsibleBand>

                    <CollapsibleBand
                        title="Class Overview"
                        subtitle="Active arms & enrolment capacity"
                        collapsed={collapsedBands.has('classes')}
                        onToggle={() => collapsedBands.toggle('classes')}
                    >
                        <ClassesWidget classes={stats?.classes_overview ?? []} loading={loading} />
                    </CollapsibleBand>
                </div>

                {/* Secondary Sidebar Column (3/12 on lg+) */}
                <div className="lg:col-span-1 space-y-6 min-w-0">
                    <CollapsibleBand
                        title="Activity Feed"
                        collapsed={collapsedBands.has('activity')}
                        onToggle={() => collapsedBands.toggle('activity')}
                    >
                        <ActivityFeed items={stats?.activity_feed ?? []} loading={loading} />
                    </CollapsibleBand>

                    <CollapsibleBand
                        title="Recent Notices"
                        collapsed={collapsedBands.has('notices')}
                        onToggle={() => collapsedBands.toggle('notices')}
                    >
                        <RecentNotifications />
                    </CollapsibleBand>
                </div>
            </div>

            {/* Modals */}
            <EnrollmentDetailModal
                enrollment={selectedEnrollment}
                isOpen={isDetailOpen}
                onClose={() => setIsDetailOpen(false)}
                onApprove={handleApprove}
                onDeny={handleDeny}
            />
            <ApprovalSuccessModal
                isOpen={isSuccessOpen}
                data={successData}
                onClose={() => setIsSuccessOpen(false)}
            />
        </div>
    );
}

// ──────────────────────────────────────────────────────────────────────────────
// Modal sub-components
// ──────────────────────────────────────────────────────────────────────────────

function EnrollmentDetailModal({
    enrollment,
    isOpen,
    onClose,
    onApprove,
    onDeny
}: {
    enrollment: any | null;
    isOpen: boolean;
    onClose: () => void;
    onApprove: (id: string) => void;
    onDeny: (id: string) => void;
}) {
    if (!isOpen || !enrollment) return null;

    return (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50 overflow-y-auto backdrop-blur-sm">
            <div className="bg-card border border-border rounded-2xl shadow-2xl max-w-3xl w-full my-8 overflow-hidden animate-in zoom-in-95 flex flex-col max-h-[90vh]">
                {/* Header */}
                <div className="flex items-center justify-between px-6 py-4 bg-background border-b border-border shrink-0">
                    <div>
                        <h2 className="text-lg font-bold text-foreground">Enrollment Request Details</h2>
                        <p className="text-xs text-muted-foreground mt-0.5">Submitted on {new Date(enrollment.created_at).toLocaleDateString()}</p>
                    </div>
                    <button onClick={onClose} className="p-1.5 text-muted-foreground hover:text-foreground rounded-lg hover:bg-muted/50 transition-colors">
                        <X size={18} />
                    </button>
                </div>

                {/* Content */}
                <div className="p-6 space-y-6 overflow-y-auto flex-1 text-foreground/85">
                    {/* Parent Info */}
                    <div className="space-y-3">
                        <h3 className="text-sm font-bold text-sky-400 uppercase tracking-widest border-b border-sky-500/10 pb-1.5">Parent / Guardian Information</h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <span className="block text-[10px] text-muted-foreground uppercase tracking-wider">Full Name</span>
                                <span className="text-foreground text-sm font-semibold">{enrollment.parent_first_name} {enrollment.parent_last_name}</span>
                            </div>
                            <div>
                                <span className="block text-[10px] text-muted-foreground uppercase tracking-wider">Relationship to Pupil</span>
                                <span className="text-foreground text-sm font-semibold capitalize">{enrollment.relationship_to_student}</span>
                            </div>
                            <div>
                                <span className="block text-[10px] text-muted-foreground uppercase tracking-wider">Email Address</span>
                                <span className="text-foreground text-sm font-mono">{enrollment.parent_email}</span>
                            </div>
                            <div>
                                <span className="block text-[10px] text-muted-foreground uppercase tracking-wider">Phone Number</span>
                                <span className="text-foreground text-sm">{enrollment.parent_phone}</span>
                            </div>
                            <div className="md:col-span-2">
                                <span className="block text-[10px] text-muted-foreground uppercase tracking-wider">Residential Address</span>
                                <span className="text-foreground text-sm">{enrollment.parent_address}</span>
                            </div>
                            <div className="md:col-span-2">
                                <span className="block text-[10px] text-muted-foreground uppercase tracking-wider">Employment Details</span>
                                <span className="text-foreground text-sm">{enrollment.employment_details || '—'}</span>
                            </div>
                        </div>
                    </div>

                    {/* Admission Exam Schedule */}
                    {(enrollment.exam_date || enrollment.exam_hall) && (
                        <div className="space-y-3">
                            <h3 className="text-sm font-bold text-amber-400 uppercase tracking-widest border-b border-amber-500/10 pb-1.5">Scheduled Admission Enrolment Exam</h3>
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 rounded-xl bg-amber-500/5 border border-amber-500/15">
                                <div>
                                    <span className="block text-[10px] text-muted-foreground uppercase tracking-wider">Exam Date</span>
                                    <span className="text-foreground text-sm font-semibold">
                                        {enrollment.exam_date ? new Date(enrollment.exam_date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
                                    </span>
                                </div>
                                <div>
                                    <span className="block text-[10px] text-muted-foreground uppercase tracking-wider">Exam Time</span>
                                    <span className="text-foreground text-sm font-semibold">{enrollment.exam_time || '09:00 AM'}</span>
                                </div>
                                <div>
                                    <span className="block text-[10px] text-muted-foreground uppercase tracking-wider">Exam Hall</span>
                                    <span className="text-foreground text-sm font-semibold">{enrollment.exam_hall || '—'}</span>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Pupils Info */}
                    <div className="space-y-4">
                        <h3 className="text-sm font-bold text-emerald-400 uppercase tracking-widest border-b border-emerald-500/10 pb-1.5">Enrolling Pupils ({enrollment.students_data?.length || 0})</h3>
                        {enrollment.students_data?.map((student: any, idx: number) => (
                            <div key={idx} className="p-4 bg-muted/40 border border-border rounded-xl space-y-3">
                                <div className="flex items-center gap-3.5 pb-2 border-b border-border">
                                    <div className="w-12 h-12 rounded-lg border border-dashed border-border bg-muted/50 flex flex-col items-center justify-center text-muted-foreground select-none">
                                        <UserCircle size={20} className="opacity-40" />
                                        <span className="text-[7px] font-bold mt-0.5">PHOTO</span>
                                    </div>
                                    <div>
                                        <h4 className="text-xs font-bold text-foreground uppercase tracking-wider">Pupil #{idx + 1}</h4>
                                        <p className="text-[9px] text-muted-foreground mt-0.5">Passport photo will be uploaded upon portal login.</p>
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                                    <div><span className="block text-[10px] text-muted-foreground uppercase tracking-wider">First Name</span><span className="text-foreground font-medium">{student.first_name}</span></div>
                                    <div><span className="block text-[10px] text-muted-foreground uppercase tracking-wider">Middle Name</span><span className="text-foreground font-medium">{student.middle_name || '—'}</span></div>
                                    <div><span className="block text-[10px] text-muted-foreground uppercase tracking-wider">Last Name</span><span className="text-foreground font-medium">{student.last_name}</span></div>
                                    <div><span className="block text-[10px] text-muted-foreground uppercase tracking-wider">Date of Birth</span><span className="text-foreground font-medium">{student.dob}</span></div>
                                    <div><span className="block text-[10px] text-muted-foreground uppercase tracking-wider">Gender</span><span className="text-foreground font-medium">{student.gender === 'M' ? 'Male' : 'Female'}</span></div>
                                    <div><span className="block text-[10px] text-muted-foreground uppercase tracking-wider">Proposed Class</span><span className="text-amber-400 font-semibold">{student.class}</span></div>
                                    <div><span className="block text-[10px] text-muted-foreground uppercase tracking-wider">State of Origin</span><span className="text-foreground font-medium">{student.state_of_origin || '—'}</span></div>
                                    <div><span className="block text-[10px] text-muted-foreground uppercase tracking-wider">Place of Birth</span><span className="text-foreground font-medium">{student.place_of_birth || '—'}</span></div>
                                    <div><span className="block text-[10px] text-muted-foreground uppercase tracking-wider">Blood Group</span><span className="text-foreground font-medium">{student.blood_group || '—'}</span></div>
                                    {student.medical_conditions && (
                                        <div className="md:col-span-3"><span className="block text-[10px] text-muted-foreground uppercase tracking-wider">Medical Conditions</span><span className="text-red-400 font-medium">{student.medical_conditions}</span></div>
                                    )}
                                </div>
                                {student.emergency_contact_name && (
                                    <div className="pt-2 border-t border-border space-y-1.5">
                                        <span className="block text-[10px] font-bold text-amber-500/80 uppercase tracking-widest">Emergency Contact</span>
                                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                                            <div><span className="block text-[10px] text-muted-foreground">Name</span><span className="text-foreground font-medium">{student.emergency_contact_name}</span></div>
                                            <div><span className="block text-[10px] text-muted-foreground">Phone</span><span className="text-foreground font-medium">{student.emergency_contact_phone}</span></div>
                                            <div><span className="block text-[10px] text-muted-foreground">Relationship</span><span className="text-foreground font-medium capitalize">{student.emergency_contact_relationship}</span></div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                </div>

                {/* Footer */}
                <div className="px-6 py-4 bg-background border-t border-border shrink-0 flex justify-end gap-3">
                    <button onClick={onClose} className="px-4 py-2 border border-border hover:bg-muted/50 text-foreground/85 font-bold text-sm rounded-xl transition-all">Close</button>
                    <button onClick={() => { onDeny(enrollment.id); onClose(); }} className="px-4 py-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 font-bold text-sm rounded-xl transition-all">Deny Request</button>
                    <button onClick={() => { onApprove(enrollment.id); onClose(); }} className="px-5 py-2 bg-emerald-500 hover:bg-emerald-600 text-emerald-950 font-black text-sm rounded-xl transition-all shadow-lg shadow-emerald-500/20">Verify & Enroll</button>
                </div>
            </div>
        </div>
    );
}

function ApprovalSuccessModal({
    isOpen,
    data,
    onClose
}: {
    isOpen: boolean;
    data: {
        parent_email: string;
        temporary_username?: string;
        temporary_password?: string;
        login_url?: string;
        students: { admission_number: string; linking_pin?: string; student_name: string }[];
    } | null;
    onClose: () => void;
}) {
    if (!isOpen || !data) return null;

    return (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50 backdrop-blur-sm">
            <div className="bg-card border border-emerald-500/30 rounded-2xl shadow-2xl max-w-md w-full overflow-hidden animate-in zoom-in-95">
                <div className="px-6 py-8 text-center space-y-4">
                    <div className="w-16 h-16 mx-auto bg-emerald-500/10 text-emerald-400 rounded-full flex items-center justify-center border border-emerald-500/20">
                        <CheckCircle size={32} className="text-emerald-400" />
                    </div>
                    <div>
                        <h2 className="text-xl font-bold text-foreground">Enrollment Approved!</h2>
                        <p className="text-xs text-muted-foreground mt-1">Temporary credentials & login link have been emailed to the parent.</p>
                    </div>

                    <div className="text-left space-y-3 bg-muted/40 border border-border p-4 rounded-xl">
                        <div>
                            <span className="block text-[10px] text-muted-foreground uppercase tracking-wider">Parent Email</span>
                            <span className="text-foreground text-sm font-semibold font-mono">{data.parent_email}</span>
                        </div>
                        {data.temporary_username && (
                            <div className="grid grid-cols-2 gap-2 border-t border-border pt-2">
                                <div>
                                    <span className="block text-[10px] text-muted-foreground uppercase tracking-wider">Temp Username</span>
                                    <span className="text-amber-300 text-xs font-mono font-bold select-all">{data.temporary_username}</span>
                                </div>
                                <div>
                                    <span className="block text-[10px] text-muted-foreground uppercase tracking-wider">Temp Password</span>
                                    <span className="text-amber-300 text-xs font-mono font-bold select-all">{data.temporary_password}</span>
                                </div>
                            </div>
                        )}
                        <div className="border-t border-border pt-2">
                            <span className="block text-[10px] text-muted-foreground uppercase tracking-wider mb-1">Generated Admission Numbers</span>
                            <div className="space-y-1.5 flex flex-col">
                                {data.students?.map((student, i) => (
                                    <div key={i} className="flex justify-between items-center bg-background px-2.5 py-1.5 rounded-lg border border-border">
                                        <span className="text-foreground/85 text-xs font-medium">{student.student_name}</span>
                                        <div className="text-right">
                                            <span className="text-emerald-400 text-xs font-mono font-bold select-all">{student.admission_number}</span>
                                            {student.linking_pin && (
                                                <span className="block text-[10px] text-muted-foreground font-mono">PIN: {student.linking_pin}</span>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>

                <div className="px-6 py-4 bg-background border-t border-border">
                    <button onClick={onClose} className="w-full py-3 bg-emerald-500 hover:bg-emerald-600 text-emerald-950 font-black text-sm rounded-xl transition-all shadow-lg shadow-emerald-500/20">
                        Done
                    </button>
                </div>
            </div>
        </div>
    );
}
