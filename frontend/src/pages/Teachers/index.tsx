import { useEffect, useState, useCallback } from 'react';
import { UserPlus, Search, RefreshCw, Pencil, UserX, ChevronLeft, ChevronRight, UserCheck, XCircle, CheckCircle, } from 'lucide-react';
import Modal from '../../components/ui/Modal';
import TeacherForm from './TeacherForm';
import FilterDropdown from '../../components/ui/FilterDropdown';
import { api, endpoints } from '../../utils/api';
import type { User } from '../../types';



// Types

type EmploymentStatus = 'full_time' | 'part_time' | 'contract';

type TeacherUser = User & {
    last_login?: string | null;
    teacher_profile?: {
        staff_id: string;
        employment_status: EmploymentStatus;
        specialization: string | null;
        subjects_taught: string | null;
        is_class_teacher: boolean;
        assigned_class: string | null;
        date_of_joining: string;
        highest_qualification?: string | null;
        years_of_experience?: number;
        monthly_salary?: string | null;
        emergency_contact_name?: string | null;
        emergency_contact_phone?: string | null;
    };
};


// COnstants

const PAGE_SIZE = 10;

const STATUS_COLORS: Record<EmploymentStatus, string> = {
    full_time: 'bg-emerald-500/15 text-emerald-400',
    part_time: 'bg-amber-500/15 text-amber-400',
    contract: 'bg-sky-500/15 text-primary',

};

const STATUS_LABELS: Record<EmploymentStatus, string> = {
    full_time: 'FULL TIME',
    part_time: 'PART TIME',
    contract: 'CONTRACT',
};

// Confirm Deactivate

function ConfirmDeactivate({ teacher, onConfirm, onCancel, loading, }: {
    teacher: TeacherUser; onConfirm: () => void;
    onCancel: () => void; loading: boolean;
}) {
    return (
        <div className="space-y-4">
            <div className="flex items-center gap-3 p-4 rounded-xl bg-red-500/10 border border-red-500/20">
                <UserX size={20} className="text-red-400 shrink-0" />
                <p className="text-red-300 text-sm"> This will deactivate{' '}
                    <span className="font-bold">{teacher.full_name}</span>'s account.
                    They will no longer be able to login.
                </p>
            </div>
            <div className="flex gap-3 mt-4">
                <button onClick={onCancel}
                    className="flex-1 py-2.5 rounded-xl text-sm text-muted-foreground border border-border hover:bg-muted/50 hover:text-foreground transition-all" >
                    Cancel
                </button>
                <button onClick={onConfirm} disabled={loading}
                    className="flex-1 py-2.5 rounded-xl text-sm font-semibold text-white bg-red-500/80 hover:bg-red-500 transition-all disabled:opacity-50">
                    {loading ? 'Deactivating...' : 'Deactivate'}

                </button>
            </div>
        </div>
    );
}


interface TeacherDetailViewProps {
    teacher: TeacherUser;
    studentCount: number;
    onClose: () => void;
}

function TeacherDetailView({ teacher, studentCount, onClose }: TeacherDetailViewProps) {
    const profile = teacher.teacher_profile;
    const getStatusLabel = (status: EmploymentStatus) => {
        switch(status) {
            case 'full_time': return 'Full Time';
            case 'part_time': return 'Part Time';
            case 'contract': return 'Contract';
            default: return status;
        }
    };

    return (
        <div className="space-y-6 text-foreground/85">
            {/* Top Stats Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl bg-muted/50 border border-border flex flex-col justify-between">
                    <span className="text-xs text-muted-foreground font-semibold uppercase">Assigned Class</span>
                    <span className="text-lg font-bold text-foreground mt-1">
                        {profile?.assigned_class || 'No class assigned'}
                    </span>
                </div>
                <div className="p-4 rounded-xl bg-muted/50 border border-border flex flex-col justify-between">
                    <span className="text-xs text-muted-foreground font-semibold uppercase">Students under care</span>
                    <span className="text-lg font-bold text-primary mt-1">
                        {profile?.assigned_class ? `${studentCount} Students` : '0 Students'}
                    </span>
                </div>
                <div className="p-4 rounded-xl bg-muted/50 border border-border flex flex-col justify-between">
                    <span className="text-xs text-muted-foreground font-semibold uppercase">Salary Status</span>
                    <span className="inline-flex items-center gap-1.5 text-emerald-400 text-sm font-semibold mt-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        Paid (On Schedule)
                    </span>
                </div>
            </div>

            {/* Profile Info Sections */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Personal Info */}
                <div className="space-y-4">
                    <h4 className="text-xs font-bold text-primary uppercase tracking-wider">Personal Details</h4>
                    <div className="space-y-2.5">
                        <div className="flex justify-between border-b border-border pb-2 text-sm">
                            <span className="text-muted-foreground">Email</span>
                            <span className="text-foreground font-medium">{teacher.email}</span>
                        </div>
                        <div className="flex justify-between border-b border-border pb-2 text-sm">
                            <span className="text-muted-foreground">Phone</span>
                            <span className="text-foreground font-medium">{teacher.phone || 'N/A'}</span>
                        </div>
                        <div className="flex justify-between border-b border-border pb-2 text-sm">
                            <span className="text-muted-foreground">Date of Birth</span>
                            <span className="text-foreground font-medium">
                                {teacher.date_of_birth ? new Date(teacher.date_of_birth).toLocaleDateString() : 'N/A'}
                            </span>
                        </div>
                        <div className="flex justify-between pb-2 text-sm">
                            <span className="text-muted-foreground">Address</span>
                            <span className="text-foreground font-medium text-right max-w-[200px] truncate" title={teacher.address || undefined}>
                                {teacher.address || 'N/A'}
                            </span>
                        </div>
                    </div>
                </div>

                {/* Employment Info */}
                <div className="space-y-4">
                    <h4 className="text-xs font-bold text-primary uppercase tracking-wider">Employment Details</h4>
                    <div className="space-y-2.5">
                        <div className="flex justify-between border-b border-border pb-2 text-sm">
                            <span className="text-muted-foreground">Staff ID</span>
                            <span className="text-foreground font-mono font-medium">{profile?.staff_id || 'N/A'}</span>
                        </div>
                        <div className="flex justify-between border-b border-border pb-2 text-sm">
                            <span className="text-muted-foreground">Status</span>
                            <span className="text-foreground font-medium">
                                {profile?.employment_status ? getStatusLabel(profile.employment_status) : 'N/A'}
                            </span>
                        </div>
                        <div className="flex justify-between border-b border-border pb-2 text-sm">
                            <span className="text-muted-foreground">Date Joined</span>
                            <span className="text-foreground font-medium">
                                {profile?.date_of_joining ? new Date(profile.date_of_joining).toLocaleDateString() : 'N/A'}
                            </span>
                        </div>
                        <div className="flex justify-between pb-2 text-sm">
                            <span className="text-muted-foreground">Experience</span>
                            <span className="text-foreground font-medium">
                                {profile?.years_of_experience !== undefined ? `${profile.years_of_experience} Years` : 'N/A'}
                            </span>
                        </div>
                    </div>
                </div>
            </div>

            {/* Academic Info */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
                <div className="space-y-4">
                    <h4 className="text-xs font-bold text-primary uppercase tracking-wider">Academic Profile</h4>
                    <div className="space-y-2.5">
                        <div className="flex justify-between border-b border-border pb-2 text-sm">
                            <span className="text-muted-foreground">Qualification</span>
                            <span className="text-foreground font-medium">{profile?.highest_qualification || 'N/A'}</span>
                        </div>
                        <div className="flex justify-between border-b border-border pb-2 text-sm">
                            <span className="text-muted-foreground">Specialization</span>
                            <span className="text-foreground font-medium">{profile?.specialization || 'N/A'}</span>
                        </div>
                        <div className="flex justify-between pb-2 text-sm">
                            <span className="text-muted-foreground">Subjects Taught</span>
                            <span className="text-foreground font-medium text-right max-w-[200px] truncate" title={profile?.subjects_taught || undefined}>
                                {profile?.subjects_taught || 'N/A'}
                            </span>
                        </div>
                    </div>
                </div>

                {/* Financial & Audit Info */}
                <div className="space-y-4">
                    <h4 className="text-xs font-bold text-primary uppercase tracking-wider">Financial & Audit Info</h4>
                    <div className="space-y-2.5">
                        <div className="flex justify-between border-b border-border pb-2 text-sm">
                            <span className="text-muted-foreground">Monthly Salary</span>
                            <span className="text-foreground font-medium">
                                {profile?.monthly_salary ? `₦${Number(profile.monthly_salary).toLocaleString()}` : 'N/A'}
                            </span>
                        </div>
                        <div className="flex justify-between border-b border-border pb-2 text-sm">
                            <span className="text-muted-foreground">Last Login</span>
                            <span className="text-foreground text-xs font-medium font-mono">
                                {teacher.last_login ? new Date(teacher.last_login).toLocaleString() : 'Never logged in'}
                            </span>
                        </div>
                        <div className="flex justify-between pb-2 text-sm">
                            <span className="text-muted-foreground">Account Status</span>
                            <span className={`font-semibold ${teacher.is_active ? 'text-emerald-400' : 'text-red-400'}`}>
                                {teacher.is_active ? 'Active' : 'Inactive'}
                            </span>
                        </div>
                    </div>
                </div>
            </div>

            {/* Emergency Contact */}
            <div className="p-4 rounded-xl bg-muted/50 border border-border space-y-3">
                <h4 className="text-xs font-bold text-primary uppercase tracking-wider">Emergency Contact</h4>
                <div className="grid grid-cols-2 gap-4 text-sm">
                    <div>
                        <span className="text-muted-foreground block text-xs">Contact Name</span>
                        <span className="text-foreground font-medium">{profile?.emergency_contact_name || 'N/A'}</span>
                    </div>
                    <div>
                        <span className="text-muted-foreground block text-xs">Contact Phone</span>
                        <span className="text-foreground font-medium">{profile?.emergency_contact_phone || 'N/A'}</span>
                    </div>
                </div>
            </div>

            {/* Actions */}
            <div className="flex gap-3 pt-2">
                <button
                    onClick={onClose}
                    className="w-full py-2.5 rounded-xl text-sm font-semibold text-muted-foreground border border-border hover:bg-muted/50 hover:text-foreground transition-all"
                >
                    Close Profile
                </button>
            </div>
        </div>
    );
}


// Teachers Page

export default function Teachers() {
    const [teachers, setTeachers] = useState<TeacherUser[]>([]);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('');
    const [page, setPage] = useState(1);
    const [addOpen, setAddOpen] = useState(false);
    const [editTarget, setEditTarget] = useState<TeacherUser | null>(null);
    const [deactivateTarget, setDeactivateTarget] = useState<TeacherUser | null>(null);
    const [deactivating, setDeactivating] = useState(false);
    const [viewTarget, setViewTarget] = useState<TeacherUser | null>(null);
    const [classCounts, setClassCounts] = useState<Record<string, number>>({});

    // Fetch

    const fetchTeachers = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const params = new URLSearchParams({
                page: String(page), page_size: String(PAGE_SIZE),

            });
            if (search) params.set('search', search);
            if (statusFilter) params.set('employment_status', statusFilter);
            const data = await api.get<{ results: TeacherUser[]; count: number }>(
                `${endpoints.teachers.list}?${params}`
            );
            setTeachers(data.results);
            setTotal(data.count);

        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Failed to load teachers.');

        } finally {
            setLoading(false);
        }
    }, [search, statusFilter, page]);

    const fetchClassCounts = useCallback(async () => {
        try {
            const statsData = await api.get<any>(endpoints.students.stats);
            const counts: Record<string, number> = {};
            if (statsData && statsData.by_class) {
                statsData.by_class.forEach((item: any) => {
                    const name = item.student_profile__current_class__name;
                    if (name) counts[name] = item.count;
                });
            }
            setClassCounts(counts);
        } catch (err) {
            console.error("Failed to load class counts", err);
        }
    }, []);

    useEffect(() => { fetchTeachers(); }, [fetchTeachers]);
    useEffect(() => { fetchClassCounts(); }, [fetchClassCounts]);
    useEffect(() => { setPage(1); }, [search, statusFilter]);

    // Deactivate

    const handleDeactivate = async () => {
        if (!deactivateTarget) return;
        setDeactivating(true);

        try {
            await api.delete(endpoints.teachers.detail(deactivateTarget.id));
            setDeactivateTarget(null);
            fetchTeachers();

        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Failed to deactivate teacher.');
        } finally {
            setDeactivating(false);
        }

    };

    const handleReactivate = async (teacher: TeacherUser) => {
        try {
            await api.patch(endpoints.teachers.detail(teacher.id), { is_active: true });
            setTeachers(current => current.map(t => t.id === teacher.id ? { ...t, is_active: true } : t));
            setViewTarget(current => current?.id === teacher.id ? { ...current, is_active: true } : current);
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Failed to reactivate teacher.');
        }
    };

    const totalPages = Math.ceil(total / PAGE_SIZE);
    const skeletonRows = Array.from({ length: 6 });

    const getStatus = (t: TeacherUser): EmploymentStatus =>
        t.teacher_profile?.employment_status ?? 'full_time';
    const getStaffId = (t: TeacherUser) => t.teacher_profile?.staff_id ?? '_';
    const getSubjects = (t: TeacherUser) => t.teacher_profile?.subjects_taught ?? '_';
    const getClass = (t: TeacherUser) => t.teacher_profile?.assigned_class ?? '_';
    const isClassTeacher = (t: TeacherUser) => t.teacher_profile?.is_class_teacher ?? false;
    const getInitials = (t: TeacherUser) =>
        `${t.first_name?.[0] ?? ''}${t.last_name?.[0] ?? ''}`.toUpperCase();

    return (
        <div className="space-y-5 max-w-screen-xl">

            {/* Header */}
            <div className="flex items-start justify-between flex-wrap gap-4">

                <div>
                    <h2 className="text-foreground text-2xl font-black font-serif"> Teachers </h2>
                    <p className="text-muted-foreground text-sm mt-0.5">
                        {total > 0 ? `${total} teachers on staff` : 'No teachers yet'}
                    </p>

                </div>
                <button onClick={() => setAddOpen(true)}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-br from-sky-500 to-blue-600 shadow-lg shadow-sky-500/25 transition-all hover:scale-[1.02] active:scale-[0.97]"
                >
                    <UserPlus size={16} />
                    Add Teacher
                </button>
            </div>

            {/* Error */}

            {error && (
                <div className="px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm flex items-center gap-2">
                    <XCircle size={16} /> {error}
                </div>

            )}

            {/* Filters */}

            <div className="rounded-2xl border border-border p-4 flex flex-wrap gap-3 bg-muted/50">

                <div className="relative flex-1 min-w-[200px]">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search by name. email, staff ID..."
                        className="w-full pl-9 pr-4 py-2.5 bg-muted/50 border border-border rounded-xl text-white text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500/40 transition-all" />
                </div>

                <FilterDropdown
                    value={statusFilter}
                    options={[
                        { id: '', label: 'All Statuses' },
                        { id: 'full_time', label: 'Full Time' },
                        { id: 'part_time', label: 'Part Time' },
                        { id: 'contract', label: 'Contract' },
                    ]}
                    onChange={setStatusFilter}
                    placeholder="All Statuses"
                />

                <button onClick={fetchTeachers}
                    className="p-2.5 rounded-xl bg-muted/50 border border-border text-muted-foreground hover:text-foreground hover:bg-muted transition-all" title="Refresh">
                    <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
                </button>
            </div>

            {/* Table */}
            <div className="rounded-2xl border border-border overflow-hidden bg-gradient-to-br from-[#0d1b2a] to-[#0a1628]">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="border-b border-border">
                                {['Teacher', 'Staff ID', 'Subjects', 'Class', 'Status', 'Active', 'Actions'].map((h) => (
                                    <th key={h} className="text-left px-5 py-3.5 text-muted-foreground text-xs font-semibold uppercase tracking-wide whitespace-nowrap">
                                        {h}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {loading ? (
                                skeletonRows.map((_, i) => (
                                    <tr key={i} className="border-b border-border">
                                        {[1, 2, 3, 4, 5, 6, 7].map((j) => (
                                            <td key={j} className="px-5 py-4">
                                                <div className="h-3 bg-muted/50 rounded animate-pulse w-24" />
                                            </td>
                                        ))}
                                    </tr>
                                ))
                            ) : teachers.length === 0 ? (
                                <tr>
                                    <td colSpan={7} className="px-5 py-16 text-center">
                                        <UserCheck size={36} className="text-slate-700 mx-auto mb-3" />
                                        <p className="text-muted-foreground text-sm"> No teachers found.</p>
                                        <p className="text-muted-foreground text-xs mt-1">
                                            {search || statusFilter
                                                ? 'Try adjusting your filters.'
                                                : 'Click "Add Teacher" to get started.'}
                                        </p>
                                    </td>
                                </tr>
                            ) : (
                                teachers.map((t) => (
                                    <tr key={t.id}
                                        onClick={() => setViewTarget(t)}
                                        className="border-b border-border hover:bg-muted/35 cursor-pointer transition-colors">

                                        {/* Name & Profile */}
                                        <td className="px-5 py-3.5">
                                            <div className="flex items-center gap-3">
                                                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-sky-400 to-emerald-500 flex items-center justify-center text-foreground text-[10px] font-bold shrink-0">
                                                    {getInitials(t)}
                                                </div>
                                                <div>
                                                    <div className="flex items-center gap-1.5">
                                                        <p className="text-foreground text-xs font-semibold">{t.full_name}</p>
                                                        {isClassTeacher(t) && (
                                                            <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-sky-500/20 text-primary font-semibold">
                                                                Class Teacher
                                                            </span>
                                                        )}

                                                    </div>
                                                    <p className="text-muted-foreground text-[11px]">{t.email}</p>
                                                </div>
                                            </div>
                                        </td>

                                        {/* Staff ID */}
                                        <td className="px-5 py-3.5 text-muted-foreground text-xs font-mono">{getStaffId(t)}</td>
                                        <td className="px-5 py-3.5 text-muted-foreground text-xs max-w-[160px] truncate">{getSubjects(t)}</td>
                                        <td className="px-5 py-3.5 text-muted-foreground text-xs">{getClass(t)}</td>
                                        <td className="px-5 py-3.5">
                                            <span className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-1 rounded-full ${STATUS_COLORS[getStatus(t)]}`}>
                                                <span className="w-1 h-1 rounded-full  bg-current" />
                                                {STATUS_LABELS[getStatus(t)]}
                                            </span>
                                        </td>

                                        <td className="px-5 py-3.5">
                                            {t.is_active ? <CheckCircle size={15} className="text-emerald-500" />
                                                : <XCircle size={15} className="text-red-500" />}
                                        </td>

                                        <td className="px-5 py-3.5">
                                            <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                                                <button 
                                                    onClick={() => setEditTarget(t)}
                                                    className="p-1.5 rounded-lg text-muted-foreground hover:text-primary hover:bg-primary/10 transition-all" 
                                                    title="Edit teacher"
                                                    aria-label={`Edit ${t.full_name}`}
                                                >
                                                    <Pencil size={14} />
                                                </button>
                                                {t.is_active ? (
                                                    <button 
                                                        onClick={() => setDeactivateTarget(t)}
                                                        className="p-1.5 rounded-lg text-red-500 hover:text-red-400 hover:bg-red-500/10 transition-all" 
                                                        title="Deactivate teacher"
                                                        aria-label={`Deactivate ${t.full_name}`}
                                                    >
                                                        <UserX size={14} />
                                                    </button>
                                                ) : (
                                                    <button
                                                        onClick={() => handleReactivate(t)}
                                                        className="p-1.5 rounded-lg text-emerald-500 hover:text-emerald-400 hover:bg-emerald-500/10 transition-all"
                                                        title="Reactivate teacher"
                                                        aria-label={`Reactivate ${t.full_name}`}
                                                    >
                                                        <UserCheck size={14} />
                                                    </button>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>

                {/* Pagination */}
                {totalPages > 1 && (
                    <div className="flex items-center justify-between px-5 py-3.5 border-t border-border">
                        <p className="text-muted-foreground text-xs">
                            showing {(page - 1) * PAGE_SIZE + 1}-{Math.min(page * PAGE_SIZE, total)} of {total} teachers
                        </p>
                        <div className="flex items-center gap-2">
                            <button 
                                onClick={() => setPage((p) => Math.max(1, p - 1))} 
                                disabled={page === 1}
                                className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-all disabled:opacity-30 disabled:cursor-not-allowed"
                                title="Previous Page"
                                aria-label="Go to previous page"
                            >
                                <ChevronLeft size={15} />
                            </button>
                            {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                                <button key={p} onClick={() => setPage(p)}
                                    className={`w-7 h-7 rounded-lg text-xs font-semibold transition-all
                    ${p === page
                                            ? 'bg-sky-500/20 text-primary border border-sky-500/30'
                                            : 'text-muted-foreground hover:text-foreground hover:bg-muted'}`}>
                                    {p}
                                </button>
                            ))}
                            <button 
                                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                                disabled={page === totalPages}
                                className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-all disabled:opacity-30 disabled:cursor-not-allowed"
                                title="Next Page"
                                aria-label="Go to next page"
                            >
                                <ChevronRight size={15} />
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* ── Detail Modal ── */}
            <Modal isOpen={!!viewTarget} onClose={() => setViewTarget(null)}
                title="Teacher Profile Details" subtitle="View complete details and status." size="lg">
                {viewTarget && (
                    <TeacherDetailView
                        teacher={viewTarget}
                        studentCount={viewTarget.teacher_profile?.assigned_class ? classCounts[viewTarget.teacher_profile.assigned_class] ?? 0 : 0}
                        onClose={() => setViewTarget(null)}
                    />
                )}
            </Modal>

            {/* ── Add Modal ── */}
            <Modal isOpen={addOpen} onClose={() => setAddOpen(false)}
                title="Add New Teacher" subtitle="Fill in the details to add a new staff member."
                size="lg">
                <TeacherForm
                    onSuccess={() => { setAddOpen(false); fetchTeachers(); }}
                    onCancel={() => setAddOpen(false)}
                />
            </Modal>

            {/* ── Edit Modal ── */}
            <Modal isOpen={!!editTarget} onClose={() => setEditTarget(null)}
                title="Edit Teacher" subtitle={editTarget?.full_name} size="lg">
                {editTarget && (
                    <TeacherForm
                        teacherId={editTarget.id}
                        onSuccess={() => { setEditTarget(null); fetchTeachers(); }}
                        onCancel={() => setEditTarget(null)}
                    />
                )}
            </Modal>

            {/* ── Deactivate Modal ── */}
            <Modal isOpen={!!deactivateTarget} onClose={() => setDeactivateTarget(null)}
                title="Deactivate Teacher" size="sm">
                {deactivateTarget && (
                    <ConfirmDeactivate
                        teacher={deactivateTarget}
                        onConfirm={handleDeactivate}
                        onCancel={() => setDeactivateTarget(null)}
                        loading={deactivating}
                    />
                )}
            </Modal>
        </div>
    );
}
