import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    GraduationCap, Users, CalendarCheck, BookOpen, Clock,
    AlertCircle, TrendingUp, CheckCircle, XCircle, Award,
    ChevronRight, RefreshCw, Star, BarChart2, Bell, UserCircle
} from 'lucide-react';
import { api, endpoints } from '../../utils/api';
import { useAuth } from '../../context/AuthContext';
import type { SchoolClass, User } from '../../types';
import { getList } from '../../utils/helpers';
import { CollapsibleBand, NeedsNowLane } from '../../components/ui/LayoutPrimitives';
import { usePersistedSet } from '../../hooks/usePersistedSet';
import { AnimatedProgressBar } from '../../components/ui/MotionPrimitives';

function StatCard({ label, value, icon, iconBg, iconColor, sub, loading }: {
    label: string; value: string | number; icon: React.ReactNode;
    iconBg: string; iconColor: string; sub?: string; loading?: boolean;
}) {
    return (
        <div className="group rounded-2xl bg-card border border-border p-5 flex items-start gap-4 hover-lift hover:border-primary/40 shadow-sm">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${iconBg} ${iconColor}`}>
                {icon}
            </div>
            <div className="min-w-0">
                {loading ? (
                    <>
                        <div className="h-6 w-12 bg-muted rounded animate-pulse mb-1" />
                        <div className="h-3 w-20 bg-muted rounded animate-pulse" />
                    </>
                ) : (
                    <>
                        <p className="text-foreground text-xl font-black tabular-nums">{value}</p>
                        <p className="text-muted-foreground text-xs mt-0.5">{label}</p>
                        {sub && <p className="hidden sm:block text-muted-foreground/80 text-[10px] mt-0.5">{sub}</p>}
                    </>
                )}
            </div>
        </div>
    );
}

export default function TeacherDashboard() {
    const { user } = useAuth();
    const navigate = useNavigate();

    const collapsedBands = usePersistedSet('skulify_teacher_collapsed_bands');
    const [loading, setLoading] = useState(true);
    const [assignedClasses, setAssignedClasses] = useState<SchoolClass[]>([]);
    const [students, setStudents] = useState<User[]>([]);
    const [attendanceToday, setAttendanceToday] = useState<any[]>([]);
    const [notifications, setNotifications] = useState<any[]>([]);
    const [currentTerm, setCurrentTerm] = useState<any>(null);

    const totalStudents = students.length;
    const presentToday = attendanceToday.filter(a => a.status === 'present').length;
    const absentToday = attendanceToday.filter(a => a.status === 'absent').length;
    const attendancePct = totalStudents > 0
        ? Math.round((presentToday / totalStudents) * 100) : 0;

    useEffect(() => {
        async function load() {
            try {
                const [classesRes, notifRes, termsRes] = await Promise.all([
                    api.get<any>(endpoints.academics.classes),
                    api.get<any>(endpoints.auth.notifications),
                    api.get<any>(endpoints.academics.terms),
                ]);

                const classList = getList<SchoolClass>(classesRes);
                const myClasses = classList.filter((c: any) =>
                    c.teacher === user?.id || c.teacher_name === user?.full_name
                );

                setAssignedClasses(myClasses);
                setNotifications(getList(notifRes).slice(0, 5));

                const termList = getList(termsRes);
                const current = termList.find((t: any) => t.is_current) || termList[0];
                setCurrentTerm(current);

                // Load students from first assigned class
                if (myClasses.length > 0) {
                    const studentsRes = await api.get<any>(
                        `${endpoints.students.list}?school_class=${myClasses[0].id}`
                    );
                    const studentList = getList<User>(studentsRes);
                    setStudents(studentList);

                    // Load attendance for today
                    const today = new Date().toISOString().split('T')[0];
                    try {
                        const attRes = await api.get<any>(
                            `${endpoints.attendance.students}?school_class=${myClasses[0].id}&date=${today}`
                        );
                        setAttendanceToday(getList(attRes));
                    } catch {
                        setAttendanceToday([]);
                    }
                }
            } catch (err) {
                console.error('Teacher dashboard load error:', err);
            } finally {
                setLoading(false);
            }
        }
        load();
    }, [user]);

    const myClass = assignedClasses[0];

    const stats = [
        {
            label: 'My Pupils', value: loading ? '—' : totalStudents,
            icon: <GraduationCap size={18} />, iconBg: 'bg-amber-500/15', iconColor: 'text-amber-400',
            sub: myClass ? myClass.name : 'No class assigned'
        },
        {
            label: 'Present Today', value: loading ? '—' : presentToday,
            icon: <CheckCircle size={18} />, iconBg: 'bg-emerald-500/15', iconColor: 'text-emerald-400',
            sub: `${attendancePct}% attendance rate`
        },
        {
            label: 'Absent Today', value: loading ? '—' : absentToday,
            icon: <XCircle size={18} />, iconBg: 'bg-red-500/15', iconColor: 'text-red-400',
            sub: absentToday > 0 ? 'Requires follow-up' : 'Full class present!'
        },
        {
            label: 'Current Term', value: loading ? '—' : (currentTerm?.name || 'N/A'),
            icon: <Clock size={18} />, iconBg: 'bg-sky-500/15', iconColor: 'text-sky-400',
            sub: currentTerm ? currentTerm.academic_year_name || '' : ''
        },
    ];

    return (
        <div className="space-y-6 max-w-screen-xl">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h2 className="font-display text-foreground text-2xl font-black tracking-tight">
                        Teacher Hub
                    </h2>
                    <p className="text-muted-foreground text-sm mt-0.5">
                        Welcome back, <span className="text-primary font-semibold">{user?.first_name}</span>.
                        {myClass ? ` You are managing ${myClass.name}.` : ' No class assigned yet.'}
                    </p>
                </div>
                <button
                    onClick={() => window.location.reload()}
                    className="flex items-center gap-2 px-4 py-2 bg-card hover:bg-muted text-muted-foreground hover:text-foreground rounded-xl border border-border text-sm font-medium transition-all self-start shadow-sm"
                >
                    <RefreshCw size={14} />
                    Refresh
                </button>
            </div>

            {/* Priority Action Lane */}
            {!loading && (
                <NeedsNowLane
                    heading="Action Needed Today"
                    items={[
                        ...(attendanceToday.length === 0 && students.length > 0
                            ? [{
                                id: 'mark-attendance',
                                title: `Today's attendance for ${myClass?.name || 'your class'} has not been recorded`,
                                meta: `${students.length} pupils waiting to be marked`,
                                severity: 'warning' as const,
                                to: '/teacher/attendance',
                                actionLabel: 'Mark Attendance',
                            }]
                            : []),
                        ...(notifications.filter((n) => !n.is_read).length > 0
                            ? [{
                                id: 'unread-notifs',
                                title: 'Unread school announcements',
                                meta: 'Review notices from administration and parents',
                                count: notifications.filter((n) => !n.is_read).length,
                                severity: 'primary' as const,
                                to: '/notifications',
                                actionLabel: 'Review',
                            }]
                            : []),
                    ]}
                />
            )}

            {/* Stats */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {stats.map((card, idx) => (
                    <div key={card.label} className={`animate-fade-up stagger-${Math.min(idx + 1, 4)}`}>
                        <StatCard {...card} loading={loading} />
                    </div>
                ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Left: Class Roster + Attendance */}
                <div className="lg:col-span-2 space-y-6">
                    <CollapsibleBand
                        title="Class Roster"
                        subtitle={myClass ? myClass.name : 'Assigned class'}
                        collapsed={collapsedBands.has('roster')}
                        onToggle={() => collapsedBands.toggle('roster')}
                    >
                    {/* Class Overview */}
                    <div className="rounded-2xl bg-card border border-border overflow-hidden shadow-sm">
                        <div className="flex items-center justify-between px-6 py-4 border-b border-border">
                            <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center text-primary">
                                    <Users size={16} />
                                </div>
                                <div>
                                    <h3 className="text-foreground font-bold text-sm">
                                        {myClass ? myClass.name : 'My Class'}
                                    </h3>
                                    <p className="text-muted-foreground text-xs">Class Roster</p>
                                </div>
                            </div>
                            <button
                                onClick={() => navigate('/teacher/attendance')}
                                className="flex items-center gap-1.5 px-3.5 py-2 bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl text-xs font-semibold transition-all shadow-sm"
                            >
                                <CalendarCheck size={13} />
                                Mark Attendance
                            </button>
                        </div>

                        <div className="divide-y divide-border/60">
                            {loading ? (
                                Array.from({ length: 5 }).map((_, i) => (
                                    <div key={i} className="flex items-center gap-3 px-6 py-3 animate-pulse">
                                        <div className="w-9 h-9 rounded-full bg-muted" />
                                        <div className="flex-1 space-y-1.5">
                                            <div className="h-3 w-32 bg-muted rounded" />
                                            <div className="h-2.5 w-20 bg-muted rounded" />
                                        </div>
                                        <div className="h-5 w-16 bg-muted rounded-full" />
                                    </div>
                                ))
                            ) : students.length > 0 ? (
                                students.slice(0, 8).map((student) => {
                                    const att = attendanceToday.find(
                                        (a: any) => a.student === student.id || a.student_id === student.id
                                    );
                                    const status = att?.status;
                                    const statusMap: Record<string, { label: string; color: string }> = {
                                        present: { label: 'Present', color: 'bg-success/15 text-success border-success/25' },
                                        absent: { label: 'Absent', color: 'bg-destructive/15 text-destructive border-destructive/25' },
                                        late: { label: 'Late', color: 'bg-warning/15 text-warning border-warning/25' },
                                        excused: { label: 'Excused', color: 'bg-primary/15 text-primary border-primary/25' },
                                    };
                                    const badge = status ? statusMap[status] : null;
                                    const initials = `${student.first_name?.[0] || ''}${student.last_name?.[0] || ''}`;
                                    const photoUrl = student.profile_photo_url || (student as any).profile_photo;

                                    return (
                                        <div key={student.id} className="flex items-center gap-3 px-6 py-3 hover:bg-muted/40 transition-all">
                                            <div className="w-9 h-9 rounded-full bg-muted border border-border overflow-hidden flex items-center justify-center text-muted-foreground text-xs font-bold shrink-0">
                                                {photoUrl ? (
                                                    <img src={photoUrl} alt={student.full_name} className="w-full h-full object-cover" />
                                                ) : initials || <UserCircle size={18} />}
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <p className="text-foreground text-sm font-semibold truncate">{student.full_name}</p>
                                                <p className="text-muted-foreground text-xs tabular-nums">{(student as any).admission_number || student.username}</p>
                                            </div>
                                            {badge ? (
                                                <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${badge.color}`}>
                                                    {badge.label}
                                                </span>
                                            ) : (
                                                <span className="text-[11px] text-muted-foreground px-2.5 py-0.5 rounded-full bg-muted">
                                                    Not marked
                                                </span>
                                            )}
                                        </div>
                                    );
                                })
                            ) : (
                                <div className="px-6 py-10 text-center">
                                    <GraduationCap size={32} className="text-muted-foreground/40 mx-auto mb-2" />
                                    <p className="text-muted-foreground text-sm font-medium">No pupils in assigned class</p>
                                    <p className="text-muted-foreground text-xs mt-1">Contact your administrator to assign pupils</p>
                                </div>
                            )}
                        </div>

                        {students.length > 8 && (
                            <div className="px-6 py-3 border-t border-border text-center">
                                <button
                                    onClick={() => navigate('/teacher/class')}
                                    className="text-primary text-xs hover:underline font-semibold"
                                >
                                    View all {students.length} pupils →
                                </button>
                            </div>
                        )}
                    </div>
                    </CollapsibleBand>

                    {/* Today's Attendance Summary */}
                    {attendanceToday.length > 0 && (
                        <div className="rounded-2xl bg-card border border-border p-6 shadow-sm">
                            <div className="flex items-center gap-3 mb-5">
                                <BarChart2 size={16} className="text-primary" />
                                <h3 className="text-foreground font-bold text-sm">Today's Attendance Breakdown</h3>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                {[
                                    { label: 'Present', count: attendanceToday.filter(a => a.status === 'present').length, color: 'text-success', bg: 'bg-success/10 border-success/20' },
                                    { label: 'Absent', count: attendanceToday.filter(a => a.status === 'absent').length, color: 'text-destructive', bg: 'bg-destructive/10 border-destructive/20' },
                                    { label: 'Late', count: attendanceToday.filter(a => a.status === 'late').length, color: 'text-warning', bg: 'bg-warning/10 border-warning/20' },
                                    { label: 'Excused', count: attendanceToday.filter(a => a.status === 'excused').length, color: 'text-primary', bg: 'bg-primary/10 border-primary/20' },
                                ].map(({ label, count, color, bg }) => (
                                    <div key={label} className={`rounded-xl border p-4 text-center ${bg}`}>
                                        <p className={`text-2xl font-extrabold tabular-nums ${color}`}>{count}</p>
                                        <p className="text-muted-foreground text-xs mt-1">{label}</p>
                                    </div>
                                ))}
                            </div>
                            {/* Attendance bar */}
                            <div className="mt-4">
                                <div className="flex justify-between text-xs text-muted-foreground mb-1.5">
                                    <span>Attendance Rate</span>
                                    <span className="text-foreground font-bold tabular-nums">{attendancePct}%</span>
                                </div>
                                <AnimatedProgressBar value={attendancePct} barClassName="bg-success" />
                            </div>
                        </div>
                    )}
                </div>

                {/* Right: Quick Actions, Notifications, Reminders */}
                <div className="space-y-6">
                    {/* Quick Actions */}
                    <div className="rounded-2xl bg-card border border-border p-5 shadow-sm">
                        <h3 className="text-foreground font-bold text-sm mb-4">Quick Actions</h3>
                        <div className="space-y-2.5">
                            <button
                                onClick={() => navigate('/teacher/attendance')}
                                className="flex items-center gap-3 w-full p-3 bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl font-semibold transition-all text-sm group shadow-sm"
                            >
                                <CalendarCheck size={16} />
                                <span className="flex-1 text-left">Mark Attendance</span>
                                <ChevronRight size={14} className="group-hover:translate-x-0.5 transition-transform" />
                            </button>
                            <button
                                onClick={() => navigate('/teacher/scores')}
                                className="flex items-center gap-3 w-full p-3 bg-background hover:bg-muted text-foreground rounded-xl font-semibold border border-border transition-all text-sm group"
                            >
                                <BookOpen size={16} className="text-primary" />
                                <span className="flex-1 text-left">Enter Assessment Scores</span>
                                <ChevronRight size={14} className="text-muted-foreground group-hover:translate-x-0.5 transition-transform" />
                            </button>
                            <button
                                onClick={() => navigate('/teacher/class')}
                                className="flex items-center gap-3 w-full p-3 bg-background hover:bg-muted text-foreground rounded-xl font-semibold border border-border transition-all text-sm group"
                            >
                                <Users size={16} className="text-success" />
                                <span className="flex-1 text-left">View Class Roster</span>
                                <ChevronRight size={14} className="text-muted-foreground group-hover:translate-x-0.5 transition-transform" />
                            </button>
                            <button
                                onClick={() => navigate('/teacher/reports')}
                                className="flex items-center gap-3 w-full p-3 bg-background hover:bg-muted text-foreground rounded-xl font-semibold border border-border transition-all text-sm group"
                            >
                                <Award size={16} className="text-primary" />
                                <span className="flex-1 text-left">Generate Term Reports</span>
                                <ChevronRight size={14} className="text-muted-foreground group-hover:translate-x-0.5 transition-transform" />
                            </button>
                        </div>
                    </div>

                    {/* Assigned Classes */}
                    {assignedClasses.length > 0 && (
                        <div className="rounded-2xl bg-card border border-border p-5 shadow-sm">
                            <div className="flex items-center gap-2 mb-4">
                                <Star size={14} className="text-primary" />
                                <h3 className="text-foreground font-bold text-sm">Assigned Classes</h3>
                            </div>
                            <div className="space-y-2">
                                {assignedClasses.map((cls) => (
                                    <div key={cls.id} className="flex items-center justify-between p-3 bg-background rounded-xl border border-border">
                                        <div>
                                            <p className="text-foreground text-sm font-semibold">{cls.name}</p>
                                            <p className="text-muted-foreground text-xs">{(cls as any).level_name || 'Primary'}</p>
                                        </div>
                                        <span className="text-[11px] text-primary bg-primary/10 border border-primary/20 px-2.5 py-0.5 rounded-full font-semibold">
                                            Class Teacher
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Notifications */}
                    <div className="rounded-2xl bg-card border border-border p-5 shadow-sm">
                        <div className="flex items-center justify-between mb-4">
                            <div className="flex items-center gap-2">
                                <Bell size={14} className="text-primary" />
                                <h3 className="text-foreground font-bold text-sm">Notifications</h3>
                            </div>
                            <button
                                onClick={() => navigate('/notifications')}
                                className="text-primary text-xs font-semibold hover:underline"
                            >
                                View all
                            </button>
                        </div>
                        {notifications.length > 0 ? (
                            <div className="space-y-2">
                                {notifications.map((notif) => (
                                    <div key={notif.id} className={`p-3 rounded-xl border text-xs ${notif.is_read ? 'bg-background border-border' : 'bg-primary/5 border-primary/20'}`}>
                                        <p className={`font-semibold ${notif.is_read ? 'text-muted-foreground' : 'text-foreground'}`}>
                                            {notif.title}
                                        </p>
                                        <p className="text-muted-foreground mt-0.5 line-clamp-1">{notif.message}</p>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <p className="text-muted-foreground text-xs text-center py-4">No new notifications</p>
                        )}
                    </div>

                    {/* Reminders */}
                    <div className="bg-warning/10 rounded-2xl border border-warning/25 p-5">
                        <div className="flex items-center gap-2 text-warning mb-3">
                            <AlertCircle size={16} />
                            <h3 className="font-bold text-sm">Term Checklist</h3>
                        </div>
                        <ul className="space-y-2.5">
                            <li className="text-muted-foreground text-xs flex gap-2">
                                <span className="w-1.5 h-1.5 rounded-full bg-warning mt-1.5 shrink-0" />
                                Submit end-of-term CA & exam scores before deadline.
                            </li>
                            <li className="text-muted-foreground text-xs flex gap-2">
                                <span className="w-1.5 h-1.5 rounded-full bg-warning mt-1.5 shrink-0" />
                                Record daily roll call before 10:00 AM.
                            </li>
                            <li className="text-muted-foreground text-xs flex gap-2">
                                <span className="w-1.5 h-1.5 rounded-full bg-warning mt-1.5 shrink-0" />
                                Review absent pupils and update teacher remarks.
                            </li>
                        </ul>
                    </div>

                    {/* Live Daily Attendance Rate */}
                    <div className="rounded-2xl bg-card border border-border p-5 shadow-sm">
                        <div className="flex items-center gap-2 mb-3">
                            <TrendingUp size={14} className="text-success" />
                            <h3 className="text-foreground font-bold text-sm">Class Attendance Status</h3>
                        </div>
                        {attendanceToday.length > 0 ? (
                            <div className="space-y-3">
                                <div className="flex items-baseline justify-between">
                                    <span className="text-muted-foreground text-xs">Today's Present Rate</span>
                                    <span className="text-xl font-extrabold text-success tabular-nums">{attendancePct}%</span>
                                </div>
                                <AnimatedProgressBar value={attendancePct} barClassName="bg-success" />
                                <p className="text-muted-foreground text-xs tabular-nums">
                                    {attendanceToday.filter(a => a.status === 'present').length} of {attendanceToday.length} marked records present today.
                                </p>
                            </div>
                        ) : (
                            <p className="text-muted-foreground text-xs">
                                No attendance submitted for today yet. Mark roll call to view live rate metrics.
                            </p>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
