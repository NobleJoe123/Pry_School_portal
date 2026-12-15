import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    GraduationCap, CreditCard, Bell, CalendarDays,
    MessageSquare, ChevronRight, AlertCircle, CheckCircle,
    Clock, TrendingUp, Users, BookOpen, CalendarCheck
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { api, endpoints } from '../../utils/api';
import ParentProfileCompletionModal from '../../components/ParentProfileCompletionModal';
import ParentAccountSetupModal from '../../components/ParentAccountSetupModal';
import EnrollmentAdmissionModal from '../../components/EnrollmentAdmissionModal';
import SkulifyLoader from '../../components/ui/SkulifyLoader';
import { NeedsNowLane } from '../../components/ui/LayoutPrimitives';
import { getList } from '../../utils/helpers';

function ChildAvatar({ child, size = 'w-10 h-10' }: { child: any; size?: string }) {
    const [failed, setFailed] = useState(false);
    const user = child?.user || {};
    const initials = `${user.first_name?.[0] ?? ''}${user.last_name?.[0] ?? ''}`.toUpperCase() || 'P';
    const photoUrl = user.profile_photo_url;

    return (
        <div className={`${size} rounded-xl bg-slate-800 border border-white/10 overflow-hidden flex items-center justify-center text-white font-bold text-sm shrink-0`}>
            {photoUrl && !failed ? (
                <img
                    src={photoUrl}
                    alt=""
                    onError={() => setFailed(true)}
                    className="w-full h-full object-cover"
                />
            ) : initials}
        </div>
    );
}

function QuickNavCard({ icon, label, desc, to, color }: {
    icon: React.ReactNode; label: string; desc: string; to: string; color: string;
}) {
    const navigate = useNavigate();
    return (
        <button
            onClick={() => navigate(to)}
            className="group btn-press hover-lift flex items-center gap-4 p-4 rounded-2xl bg-card border border-border hover:border-primary/40 text-left w-full shadow-sm"
        >
            <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 ${color}`}>
                {icon}
            </div>
            <div className="flex-1 min-w-0">
                <p className="text-foreground font-bold text-sm">{label}</p>
                <p className="text-muted-foreground text-xs mt-0.5 truncate">{desc}</p>
            </div>
            <ChevronRight size={16} className="text-muted-foreground group-hover:text-primary group-hover:translate-x-1 transition-all shrink-0" />
        </button>
    );
}

function StatCard({ icon, label, value, sub, color }: {
    icon: React.ReactNode; label: string; value: string | number; sub?: string; color: string;
}) {
    return (
        <div className="group rounded-2xl bg-card border border-border p-5 flex flex-col gap-3 hover-lift hover:border-primary/40 shadow-sm animate-fade-up">
            <div className="flex items-center justify-between">
                <p className="text-muted-foreground text-[11px] font-semibold uppercase tracking-wider">{label}</p>
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center transition-transform duration-200 group-hover:scale-105 ${color}`}>{icon}</div>
            </div>
            <div>
                <p className="text-foreground text-2xl font-extrabold tabular-nums">{value}</p>
                {sub && <p className="text-muted-foreground text-xs mt-0.5">{sub}</p>}
            </div>
        </div>
    );
}

export default function ParentDashboard() {
    const { user, refreshUser } = useAuth();
    const navigate = useNavigate();
    const [loading, setLoading] = useState(true);
    const [needsProfileCompletion, setNeedsProfileCompletion] = useState(false);
    const [profileCheckDone, setProfileCheckDone] = useState(false);
    const [showLinkModal, setShowLinkModal] = useState(false);

    // Summary data
    const [notifications, setNotifications] = useState<any[]>([]);
    const [fees, setFees] = useState<any[]>([]);
    const [upcomingEvent, setUpcomingEvent] = useState<any>(null);
    const [attendanceSummary, setAttendanceSummary] = useState({ present: 0, total: 0 });

    const children = user?.children || [];

    useEffect(() => {
        const checkProfile = async () => {
            try {
                const data = await api.get<any>(endpoints.auth.parentEnrollmentStatus);
                if (data && typeof (data as any).completed_profile === 'boolean') {
                    setNeedsProfileCompletion(!(data as any).completed_profile);
                }
            } catch { /* silent */ } finally {
                setProfileCheckDone(true);
            }
        };
        checkProfile();
    }, []);

    useEffect(() => {
        Promise.allSettled([
            api.get<any>(endpoints.auth.notifications),
            api.get<any>(endpoints.finance.studentFees),
            api.get<any>(endpoints.academics.events),
            api.get<any>(endpoints.attendance.students),
        ]).then(([notifRes, feesRes, eventsRes, attRes]) => {
            if (notifRes.status === 'fulfilled') {
                const list = getList<any>(notifRes.value);
                setNotifications(list.filter((n: any) => !n.is_read).slice(0, 3));
            }
            if (feesRes.status === 'fulfilled') {
                setFees(getList<any>(feesRes.value));
            }
            if (eventsRes.status === 'fulfilled') {
                const events = getList<any>(eventsRes.value);
                const today = new Date();
                const next = events
                    .filter((e: any) => e.date && new Date(e.date) >= today)
                    .sort((a: any, b: any) => new Date(a.date).getTime() - new Date(b.date).getTime())[0];
                setUpcomingEvent(next || null);
            }
            if (attRes.status === 'fulfilled') {
                const list = getList<any>(attRes.value);
                const today = new Date().toISOString().slice(0, 10);
                const todayRecs = list.filter((a: any) => a.date === today);
                const present = todayRecs.filter((a: any) => a.status === 'present' || a.status === 'late').length;
                setAttendanceSummary({ present, total: todayRecs.length });
            }
        }).finally(() => setLoading(false));
    }, []);

    const outstanding = fees.filter(f => f.status !== 'paid');
    const totalOwed = outstanding.reduce((s, f) => s + parseFloat(f.balance || '0'), 0);
    const nextDue = outstanding.sort((a, b) =>
        new Date(a.due_date || '9999').getTime() - new Date(b.due_date || '9999').getTime()
    )[0];

    const unreadCount = notifications.length;

    const formatCurrency = (n: number) => `₦${n.toLocaleString('en-NG', { minimumFractionDigits: 2 })}`;

    const formatDate = (d: string) => {
        try { return new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); }
        catch { return d; }
    };

    if (!profileCheckDone) {
        return <SkulifyLoader variant="section" size="md" label="Loading your family portal..." />;
    }

    const needsAccountSetup = Boolean(user && user.role === 'parent' && !user.first_login_completed);

    return (
        <div className="space-y-7 max-w-screen-xl">
            {needsAccountSetup && user && (
                <ParentAccountSetupModal
                    isOpen={true}
                    parentName={user.full_name}
                    parentEmail={user.email}
                    currentUsername={user.username}
                    onSuccess={async () => {
                        await refreshUser();
                    }}
                />
            )}

            {!needsAccountSetup && needsProfileCompletion && (
                <ParentProfileCompletionModal onComplete={() => { setNeedsProfileCompletion(false); window.location.reload(); }} />
            )}

            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-extrabold text-foreground tracking-tight">
                        Welcome back, {user?.first_name}
                    </h1>
                    <p className="text-muted-foreground text-sm mt-0.5">Here's a quick overview of your children's school life.</p>
                </div>
                <button
                    onClick={() => setShowLinkModal(true)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold rounded-xl transition-all shadow-sm shadow-primary/20 shrink-0"
                >
                    <Users size={14} /> Link Another Pupil
                </button>
            </div>

            {/* Priority Action Lane */}
            {!loading && (
                <NeedsNowLane
                    heading="Needs Attention"
                    items={[
                        ...(totalOwed > 0
                            ? [{
                                id: 'outstanding-fees',
                                title: `Outstanding fee balance of ${formatCurrency(totalOwed)}`,
                                meta: `${outstanding.length} invoice${outstanding.length > 1 ? 's' : ''} awaiting payment`,
                                severity: 'destructive' as const,
                                to: '/parent/fees',
                                actionLabel: 'Pay Fees',
                            }]
                            : []),
                        ...(children.length === 0
                            ? [{
                                id: 'link-child',
                                title: 'Link your child to view attendance, grades, and fees',
                                meta: 'Use the admission number and linking PIN from your approval email',
                                severity: 'warning' as const,
                                onClick: () => setShowLinkModal(true),
                                actionLabel: 'Link Pupil',
                            }]
                            : []),
                    ]}
                />
            )}

            {/* Stats Row */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard
                    icon={<GraduationCap size={18} />}
                    label="My Children"
                    value={children.length}
                    sub={children.length === 1 ? 'enrolled pupil' : 'enrolled pupils'}
                    color="bg-primary/15 text-primary"
                />
                <StatCard
                    icon={<CreditCard size={18} />}
                    label="Outstanding Fees"
                    value={loading ? '—' : formatCurrency(totalOwed)}
                    sub={outstanding.length > 0 ? `${outstanding.length} invoice${outstanding.length > 1 ? 's' : ''} pending` : 'All fees cleared'}
                    color={totalOwed > 0 ? 'bg-destructive/15 text-destructive' : 'bg-success/15 text-success'}
                />
                <StatCard
                    icon={<Bell size={18} />}
                    label="New Notifications"
                    value={loading ? '—' : unreadCount}
                    sub="unread messages"
                    color="bg-warning/15 text-warning"
                />
                <StatCard
                    icon={<CalendarCheck size={18} />}
                    label="Today's Attendance"
                    value={loading ? '—' : attendanceSummary.total > 0 ? `${attendanceSummary.present}/${attendanceSummary.total}` : 'N/A'}
                    sub={attendanceSummary.total > 0 ? 'children present today' : 'No attendance data'}
                    color="bg-success/15 text-success"
                />
            </div>

            {/* Main content */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

                {/* Left col — 2/3 */}
                <div className="lg:col-span-2 space-y-6">

                    {/* Children quick list */}
                    {children.length > 0 && (
                        <div className="rounded-2xl bg-card border border-border overflow-hidden shadow-sm">
                            <div className="px-5 py-3.5 border-b border-border flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <GraduationCap size={15} className="text-primary" />
                                    <span className="text-foreground text-sm font-bold">My Children</span>
                                </div>
                                <button onClick={() => navigate('/parent/children')}
                                    className="text-primary text-xs font-semibold hover:underline flex items-center gap-1">
                                    View All <ChevronRight size={12} />
                                </button>
                            </div>
                            <div className="divide-y divide-border/60">
                                {children.map((child: any, i: number) => (
                                    <div key={i} className="flex items-center gap-4 px-5 py-3.5 hover:bg-muted/40 transition-all">
                                        <ChildAvatar child={child} />
                                        <div className="flex-1 min-w-0">
                                            <p className="text-foreground font-semibold text-sm truncate">{child.user?.full_name}</p>
                                            <p className="text-muted-foreground text-xs mt-0.5 tabular-nums">
                                                {child.profile?.current_class?.name || 'Unassigned'} · {child.profile?.admission_number}
                                            </p>
                                        </div>
                                        <span className="px-2.5 py-0.5 bg-success/10 text-success text-[10px] font-bold rounded-full border border-success/20 uppercase shrink-0">
                                            {child.profile?.status || 'Active'}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {children.length === 0 && !loading && (
                        <div className="rounded-2xl bg-card border border-dashed border-border p-10 flex flex-col items-center text-center shadow-sm">
                            <GraduationCap size={40} className="text-muted-foreground/40 mb-3" />
                            <p className="text-foreground font-bold text-sm mb-1">No Children Linked Yet</p>
                            <p className="text-muted-foreground text-xs max-w-xs">Link your child using their admission number and linking PIN from the school's approval email.</p>
                            <button onClick={() => setShowLinkModal(true)}
                                className="mt-4 px-5 py-2.5 bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold rounded-xl transition-all shadow-sm">
                                Link a Pupil
                            </button>
                        </div>
                    )}

                    {/* Recent Notifications */}
                    <div className="rounded-2xl bg-card border border-border overflow-hidden shadow-sm">
                        <div className="px-5 py-3.5 border-b border-border flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <Bell size={15} className="text-primary" />
                                <span className="text-foreground text-sm font-bold">Recent Notifications</span>
                            </div>
                            <button onClick={() => navigate('/notifications')}
                                className="text-primary text-xs font-semibold hover:underline flex items-center gap-1">
                                See All <ChevronRight size={12} />
                            </button>
                        </div>
                        {loading ? (
                            <div className="px-5 py-6 space-y-3">
                                {[1, 2].map(i => <div key={i} className="h-12 bg-muted rounded-xl animate-pulse" />)}
                            </div>
                        ) : notifications.length === 0 ? (
                            <div className="px-5 py-8 text-center">
                                <Bell size={24} className="text-muted-foreground/40 mx-auto mb-2" />
                                <p className="text-muted-foreground text-xs">No new notifications</p>
                            </div>
                        ) : (
                            <div className="divide-y divide-border/60">
                                {notifications.map((n: any) => (
                                    <div key={n.id} className="flex gap-3 px-5 py-3.5 hover:bg-muted/40 transition-all">
                                        <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
                                            <Bell size={13} className="text-primary" />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <p className="text-foreground text-xs font-semibold">{n.title}</p>
                                            <p className="text-muted-foreground text-xs mt-0.5 leading-relaxed line-clamp-3">{n.message}</p>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>

                {/* Right col — 1/3 */}
                <div className="space-y-4">

                    {/* Upcoming Event */}
                    <div className="rounded-2xl bg-card border border-border p-5 shadow-sm">
                        <div className="flex items-center gap-2 mb-3">
                            <CalendarDays size={15} className="text-primary" />
                            <span className="text-foreground text-sm font-bold">Upcoming Event</span>
                        </div>
                        {loading ? (
                            <div className="h-16 bg-muted rounded-xl animate-pulse" />
                        ) : upcomingEvent ? (
                            <div className="p-3 bg-primary/5 border border-primary/15 rounded-xl">
                                <p className="text-foreground text-sm font-bold">{upcomingEvent.title}</p>
                                <p className="text-primary text-xs mt-1 font-semibold tabular-nums">{formatDate(upcomingEvent.date)}</p>
                                {upcomingEvent.description && (
                                    <p className="text-muted-foreground text-xs mt-1 line-clamp-2">{upcomingEvent.description}</p>
                                )}
                            </div>
                        ) : (
                            <p className="text-muted-foreground text-xs text-center py-4">No upcoming events scheduled</p>
                        )}
                        <button onClick={() => navigate('/calendar')}
                            className="mt-3 w-full py-2 text-xs font-semibold text-primary hover:bg-primary hover:text-primary-foreground border border-primary/25 rounded-xl transition-all">
                            View Full Calendar
                        </button>
                    </div>

                    {/* Next Fee Deadline */}
                    <div className="rounded-2xl bg-card border border-border p-5 shadow-sm">
                        <div className="flex items-center gap-2 mb-3">
                            <CreditCard size={15} className={totalOwed > 0 ? 'text-destructive' : 'text-success'} />
                            <span className="text-foreground text-sm font-bold">Fee Status</span>
                        </div>
                        {loading ? (
                            <div className="h-16 bg-muted rounded-xl animate-pulse" />
                        ) : totalOwed > 0 ? (
                            <div className="space-y-2">
                                <div className="p-3 bg-destructive/5 border border-destructive/20 rounded-xl">
                                    <p className="text-destructive text-xs font-semibold flex items-center gap-1.5">
                                        <AlertCircle size={12} /> Outstanding Balance
                                    </p>
                                    <p className="text-foreground text-lg font-extrabold mt-1 tabular-nums">{formatCurrency(totalOwed)}</p>
                                    {nextDue?.due_date && (
                                        <p className="text-muted-foreground text-[11px] mt-0.5 tabular-nums">Due: {formatDate(nextDue.due_date)}</p>
                                    )}
                                </div>
                            </div>
                        ) : (
                            <div className="p-3 bg-success/10 border border-success/20 rounded-xl flex items-center gap-2">
                                <CheckCircle size={16} className="text-success shrink-0" />
                                <p className="text-success text-xs font-semibold">All fees are cleared</p>
                            </div>
                        )}
                        <button onClick={() => navigate('/parent/fees')}
                            className="mt-3 w-full py-2.5 text-xs font-semibold bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl transition-all shadow-sm">
                            {totalOwed > 0 ? 'Pay Fees via Paystack' : 'View Fee Receipts'}
                        </button>
                    </div>

                    {/* Quick Nav */}
                    <div className="space-y-2">
                        <p className="text-muted-foreground text-[11px] font-semibold uppercase tracking-wider px-1">Quick Access</p>
                        <QuickNavCard icon={<TrendingUp size={16} />} label="Academic Reports" desc="View term results & download" to="/parent/reports" color="bg-success/15 text-success" />
                        <QuickNavCard icon={<BookOpen size={16} />} label="My Children" desc="Full child profiles & records" to="/parent/children" color="bg-sky-500/15 text-sky-400" />
                        <QuickNavCard icon={<MessageSquare size={16} />} label="Tickets & Messages" desc="Contact teachers & admin" to="/parent/tickets" color="bg-violet-500/15 text-violet-400" />
                        <QuickNavCard icon={<Clock size={16} />} label="Fee Payments" desc="Invoices, receipts & payments" to="/parent/fees" color="bg-amber-500/15 text-amber-400" />
                    </div>
                </div>
            </div>

            <EnrollmentAdmissionModal
                isOpen={showLinkModal}
                parentId={user?.id || ''}
                onSuccess={() => { setShowLinkModal(false); window.location.reload(); }}
            />
        </div>
    );
}
