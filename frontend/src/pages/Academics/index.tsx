import { useCallback, useEffect, useState } from 'react';
import {
    BookOpen,
    Building2,
    Calendar,
    CheckCircle2,
    Clock,
    GraduationCap,
    History,
    MapPin,
    Plus,
    RotateCcw,
    Search,
    Sparkles,
    Trash2,
    Users,
    X,
} from 'lucide-react';
import { api, endpoints } from '../../utils/api';
import { useDialog } from '../../context/DialogContext';
import { useSession, type ClassHistoryGrant } from '../../context/SessionContext';
import { getList } from '../../utils/helpers';
import type { AcademicYear, SchoolClass, Subject, Term } from '../../types';

type Tab = 'years' | 'terms' | 'classes' | 'subjects' | 'halls';

interface ExamHall {
    id: string;
    name: string;
    capacity: number;
    location: string;
    is_default: boolean;
    is_active: boolean;
}

const INPUT_CLASS =
    'w-full bg-background border border-input rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary transition-colors';

const LABEL_CLASS =
    'block text-[11px] uppercase tracking-wider text-muted-foreground font-semibold mb-1.5';

function timelineBadge(status?: string) {
    if (status === 'ongoing') return 'bg-success/15 text-success border-success/30';
    if (status === 'upcoming') return 'bg-primary/15 text-primary border-primary/30';
    return 'bg-muted text-muted-foreground border-border';
}

export default function Academics() {
    const { showAlert, confirm } = useDialog();
    const {
        selectedYear,
        selectedTerm,
        isHistorical,
        activateHistoricalView,
        resetToActive,
        reload: reloadSession,
    } = useSession();

    const [activeTab, setActiveTab] = useState<Tab>('years');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [search, setSearch] = useState('');

    const [showAdd, setShowAdd] = useState(false);
    const [form, setForm] = useState<Record<string, string>>({});

    // History Grant Modal (per-class teacher history activation)
    const [grantYear, setGrantYear] = useState<AcademicYear | null>(null);
    const [grantTermId, setGrantTermId] = useState('');
    const [grantClassId, setGrantClassId] = useState('');

    // Activate Term Modal
    const [activatingTerm, setActivatingTerm] = useState<Term | null>(null);
    const [resumptionDate, setResumptionDate] = useState('');
    const [activating, setActivating] = useState(false);

    const [data, setData] = useState<{
        years: (AcademicYear & { timeline_status?: string })[];
        terms: (Term & { timeline_status?: string })[];
        classes: SchoolClass[];
        subjects: Subject[];
        halls: ExamHall[];
        grants: ClassHistoryGrant[];
    }>({ years: [], terms: [], classes: [], subjects: [], halls: [], grants: [] });

    const loadData = useCallback(async () => {
        setLoading(true);
        try {
            const [years, terms, classes, subjects, halls, grants] = await Promise.all([
                api.get<any>(endpoints.academics.years),
                api.get<any>(endpoints.academics.terms),
                api.get<any>(endpoints.academics.classes),
                api.get<any>(endpoints.academics.subjects),
                api.get<any>(endpoints.academics.examHalls).catch(() => []),
                api.get<any>(endpoints.academics.historyAccess).catch(() => []),
            ]);
            setData({
                years: getList(years),
                terms: getList(terms),
                classes: getList(classes),
                subjects: getList(subjects),
                halls: getList(halls),
                grants: getList(grants),
            });
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadData();
    }, [loadData]);

    const currentYear = data.years.find((y) => y.is_current) ?? data.years[0] ?? null;
    const activeViewYearId = selectedYear?.id || currentYear?.id || '';

    // Filter classes/terms cleanly to the currently active/previewed year so other years never leak in
    const visibleTerms = data.terms.filter((t) => !activeViewYearId || t.academic_year === activeViewYearId);
    const visibleClasses = data.classes.filter((c) => !activeViewYearId || c.academic_year === activeViewYearId);

    const tabs: { id: Tab; label: string; icon: typeof Calendar; count: number }[] = [
        { id: 'years', label: 'Academic Years', icon: Calendar, count: data.years.length },
        { id: 'terms', label: 'Terms', icon: Clock, count: visibleTerms.length },
        { id: 'classes', label: 'Classes', icon: GraduationCap, count: visibleClasses.length },
        { id: 'subjects', label: 'Subjects', icon: BookOpen, count: data.subjects.length },
        { id: 'halls', label: 'Exam Halls', icon: Building2, count: data.halls.length },
    ];

    const openAdd = () => {
        const now = new Date();
        const yyyy = now.getFullYear();
        const todayIso = now.toISOString().split('T')[0];
        const nextYearIso = `${yyyy + 1}-07-31`;

        const defaults: Record<Tab, Record<string, string>> = {
            years: {
                name: `${yyyy}/${yyyy + 1}`,
                start_date: todayIso,
                end_date: nextYearIso,
            },
            terms: {
                academic_year: activeViewYearId,
                name: '1st Term',
                start_date: todayIso,
                end_date: '',
                resumption_date: todayIso,
            },
            classes: {
                name: '',
                academic_year: activeViewYearId,
            },
            subjects: {
                name: '',
                code: '',
                school_class: visibleClasses[0]?.id || '',
            },
            halls: {
                name: '',
                capacity: '50',
                location: '',
                is_default: data.halls.length === 0 ? 'true' : 'false',
            },
        };
        setForm(defaults[activeTab]);
        setShowAdd(true);
    };

    const submitAdd = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        try {
            const endpointMap: Record<Tab, string> = {
                years: endpoints.academics.years,
                terms: endpoints.academics.terms,
                classes: endpoints.academics.classes,
                subjects: endpoints.academics.subjects,
                halls: endpoints.academics.examHalls,
            };
            const payload: Record<string, unknown> = { ...form };
            if (activeTab === 'halls') {
                payload.capacity = Number(form.capacity) || 50;
                payload.is_default = form.is_default === 'true';
                payload.is_active = true;
            }
            if (activeTab === 'subjects' && !form.school_class) {
                delete payload.school_class;
            }
            if (activeTab === 'terms' && !form.resumption_date) {
                delete payload.resumption_date;
            }
            await api.post(endpointMap[activeTab], payload);
            setShowAdd(false);
            await loadData();
            await reloadSession();
        } catch (err) {
            await showAlert({
                title: 'Could Not Save',
                message: err instanceof Error ? err.message : 'Please check your fields and try again.',
                variant: 'danger',
            });
        } finally {
            setSaving(false);
        }
    };

    const handleSetActiveYear = async (year: AcademicYear) => {
        const ok = await confirm({
            title: `Activate ${year.name}?`,
            message: `Setting ${year.name} as the active academic year scopes the entire portal (pupils, teachers, parents, attendance, finance, scores, and materials) to ${year.name}. All other years remain safely archived.`,
            confirmText: 'Set Active Year',
        });
        if (!ok) return;
        try {
            await api.post(endpoints.academics.setYearCurrent(year.id), {});
            resetToActive();
            await loadData();
            await reloadSession();
        } catch (err) {
            await showAlert({
                title: 'Activation Failed',
                message: err instanceof Error ? err.message : 'Failed to activate academic year.',
                variant: 'danger',
            });
        }
    };

    const handleActivateTermSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!activatingTerm) return;
        setActivating(true);
        try {
            await api.post(endpoints.academics.setTermCurrent(activatingTerm.id), {
                resumption_date: resumptionDate || activatingTerm.resumption_date || activatingTerm.start_date,
            });
            setActivatingTerm(null);
            resetToActive();
            await loadData();
            await reloadSession();
        } catch (err) {
            await showAlert({
                title: 'Term Activation Failed',
                message: err instanceof Error ? err.message : 'Could not activate term.',
                variant: 'danger',
            });
        } finally {
            setActivating(false);
        }
    };

    const handleCreateClassHistoryGrant = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!grantYear) return;
        setSaving(true);
        try {
            await api.post(endpoints.academics.historyAccess, {
                academic_year: grantYear.id,
                term: grantTermId || null,
                school_class: grantClassId || null,
                is_active: true,
            });
            setGrantYear(null);
            setGrantTermId('');
            setGrantClassId('');
            await loadData();
            await reloadSession();
        } catch (err) {
            await showAlert({
                title: 'Grant Failed',
                message: err instanceof Error ? err.message : 'Could not enable historical class view.',
                variant: 'danger',
            });
        } finally {
            setSaving(false);
        }
    };

    const handleRevokeGrant = async (id: string) => {
        try {
            await api.delete(endpoints.academics.historyAccessDetail(id));
            await loadData();
            await reloadSession();
        } catch (err) {
            await showAlert({
                title: 'Could Not Revoke',
                message: err instanceof Error ? err.message : 'Failed to revoke historical access.',
                variant: 'danger',
            });
        }
    };

    const handleDeleteSubject = async (sub: Subject) => {
        const ok = await confirm({
            title: `Delete ${sub.name}?`,
            message: 'This removes the subject from future assessments.',
            confirmText: 'Delete Subject',
            variant: 'danger',
        });
        if (!ok) return;
        try {
            await api.delete(`${endpoints.academics.subjects}${sub.id}/`);
            await loadData();
        } catch (err) {
            await showAlert({
                title: 'Delete Failed',
                message: err instanceof Error ? err.message : 'Subject is linked to existing scores.',
                variant: 'danger',
            });
        }
    };

    const handleSetDefaultHall = async (hall: ExamHall) => {
        try {
            await api.post(endpoints.academics.setExamHallDefault(hall.id), {});
            await loadData();
        } catch (err) {
            await showAlert({
                title: 'Update Failed',
                message: err instanceof Error ? err.message : 'Could not set default hall.',
                variant: 'danger',
            });
        }
    };

    const handleDeleteHall = async (hall: ExamHall) => {
        const ok = await confirm({
            title: `Remove ${hall.name}?`,
            message: 'New admission enrolments will no longer be assigned to this hall.',
            confirmText: 'Remove Hall',
            variant: 'danger',
        });
        if (!ok) return;
        try {
            await api.delete(endpoints.academics.examHallDetail(hall.id));
            await loadData();
        } catch (err) {
            await showAlert({
                title: 'Delete Failed',
                message: err instanceof Error ? err.message : 'Could not delete hall.',
                variant: 'danger',
            });
        }
    };

    const q = search.trim().toLowerCase();
    const filteredClasses = visibleClasses.filter((c) => !q || c.name.toLowerCase().includes(q));
    const filteredSubjects = data.subjects.filter(
        (s) => !q || s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q)
    );
    const filteredHalls = data.halls.filter(
        (h) => !q || h.name.toLowerCase().includes(q) || h.location.toLowerCase().includes(q)
    );

    const addButtonLabel: Record<Tab, string> = {
        years: 'Add Academic Year',
        terms: 'Add Term',
        classes: 'Add Class',
        subjects: 'Add Subject',
        halls: 'Add Hall',
    };

    return (
        <div className="space-y-6 max-w-screen-xl">
            {/* Header */}
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h1 className="font-display text-2xl font-extrabold text-foreground tracking-tight">
                        Academic Management
                    </h1>
                    <p className="text-sm text-muted-foreground mt-0.5">
                        Manage academic years, terms, classes, subjects, admission exam halls, and Admin-only historical views.
                    </p>
                </div>

                <div className="flex items-center gap-2.5 flex-wrap">
                    {isHistorical && (
                        <button
                            type="button"
                            onClick={resetToActive}
                            className="btn-press inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-card border border-primary/40 text-primary text-xs font-semibold hover:bg-primary/10 transition-colors"
                        >
                            <RotateCcw size={14} /> Exit Historical Preview
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={openAdd}
                        className="btn-press inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold shadow-sm transition-colors"
                    >
                        <Plus size={15} />
                        {addButtonLabel[activeTab]}
                    </button>
                </div>
            </div>

            {/* Tabs — Royal Blue & Emerald semantic design */}
            <div className="flex gap-1.5 p-1.5 bg-card border border-border rounded-2xl overflow-x-auto shadow-sm">
                {tabs.map((tab) => {
                    const Icon = tab.icon;
                    const active = activeTab === tab.id;
                    return (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => {
                                setActiveTab(tab.id);
                                setSearch('');
                            }}
                            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                                active
                                    ? 'bg-primary text-primary-foreground shadow-sm shadow-primary/20'
                                    : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                            }`}
                        >
                            <Icon size={15} />
                            <span>{tab.label}</span>
                            <span
                                className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums ${
                                    active ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-muted text-muted-foreground'
                                }`}
                            >
                                {tab.count}
                            </span>
                        </button>
                    );
                })}
            </div>

            {/* Search Bar for list-heavy tabs */}
            {(activeTab === 'classes' || activeTab === 'subjects' || activeTab === 'halls') && (
                <div className="relative max-w-md">
                    <Search size={15} className="absolute start-3.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                    <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder={`Search ${activeTab}...`}
                        className={`${INPUT_CLASS} ps-10 pe-9`}
                    />
                    {search && (
                        <button
                            type="button"
                            onClick={() => setSearch('')}
                            aria-label="Clear search"
                            className="absolute end-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                        >
                            <X size={14} />
                        </button>
                    )}
                </div>
            )}

            {/* Loading State */}
            {loading ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {[1, 2, 3].map((i) => (
                        <div key={i} className="h-36 rounded-2xl bg-card border border-border animate-pulse" />
                    ))}
                </div>
            ) : (
                <>
                    {/* ── 1. Academic Years + Admin-Only Historical View Controls ── */}
                    {activeTab === 'years' && (
                        <div className="space-y-6">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {data.years.map((year) => {
                                    const yearTerms = data.terms.filter((t) => t.academic_year === year.id);
                                    const isPreviewing = isHistorical && selectedYear?.id === year.id;
                                    return (
                                        <div
                                            key={year.id}
                                            className={`rounded-2xl bg-card border p-5 space-y-4 shadow-sm transition-all ${
                                                year.is_current
                                                    ? 'border-success/45 ring-1 ring-success/20'
                                                    : isPreviewing
                                                      ? 'border-primary/50 ring-1 ring-primary/20'
                                                      : 'border-border'
                                            }`}
                                        >
                                            <div className="flex items-start justify-between gap-3">
                                                <div>
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <h3 className="text-base font-extrabold text-foreground">{year.name}</h3>
                                                        {year.is_current && (
                                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-success/15 text-success border border-success/30 text-[10px] font-bold uppercase">
                                                                <CheckCircle2 size={11} /> Active Session
                                                            </span>
                                                        )}
                                                        {isPreviewing && (
                                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/30 text-[10px] font-bold uppercase">
                                                                <History size={11} /> Admin Previewing
                                                            </span>
                                                        )}
                                                        {year.timeline_status && (
                                                            <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold capitalize ${timelineBadge(year.timeline_status)}`}>
                                                                {year.timeline_status}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <p className="text-xs text-muted-foreground mt-1 tabular-nums">
                                                        {year.start_date} → {year.end_date} · {yearTerms.length} term(s)
                                                    </p>
                                                </div>
                                            </div>

                                            {/* Quick Term Pills for Admin Temporary Historical Preview */}
                                            {yearTerms.length > 0 && (
                                                <div className="flex flex-wrap gap-1.5">
                                                    {yearTerms.map((t) => {
                                                        const isSelectedPreviewTerm = isPreviewing && selectedTerm?.id === t.id;
                                                        return (
                                                            <button
                                                                key={t.id}
                                                                type="button"
                                                                onClick={() => activateHistoricalView(year, t)}
                                                                title={`Temporarily inspect ${year.name} · ${t.name} (Admin only)`}
                                                                className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors ${
                                                                    t.is_current
                                                                        ? 'bg-success/12 text-success border-success/30'
                                                                        : isSelectedPreviewTerm
                                                                          ? 'bg-primary text-primary-foreground border-primary'
                                                                          : 'bg-background text-muted-foreground border-border hover:border-primary/40 hover:text-foreground'
                                                                }`}
                                                            >
                                                                {t.name}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            )}

                                            {/* Action Buttons */}
                                            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border">
                                                {!year.is_current && (
                                                    <button
                                                        type="button"
                                                        onClick={() => void handleSetActiveYear(year)}
                                                        className="btn-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-success text-success-foreground text-xs font-semibold hover:bg-success/90"
                                                    >
                                                        <Sparkles size={13} /> Set Active Year
                                                    </button>
                                                )}
                                                {!year.is_current && (
                                                    <button
                                                        type="button"
                                                        onClick={() => activateHistoricalView(year, yearTerms[0] ?? null)}
                                                        className="btn-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary/10 text-primary border border-primary/25 text-xs font-semibold hover:bg-primary hover:text-primary-foreground transition-colors"
                                                    >
                                                        <History size={13} /> Preview History (Admin)
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setGrantYear(year);
                                                        setGrantTermId(yearTerms[0]?.id || '');
                                                        setGrantClassId('');
                                                    }}
                                                    className="btn-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-muted text-foreground border border-border text-xs font-semibold hover:border-primary/40 transition-colors"
                                                >
                                                    <Users size={13} /> Enable Class History
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                            {/* Active Per-Class Historical Access Grants */}
                            {data.grants.length > 0 && (
                                <div className="rounded-2xl bg-card border border-border p-5 space-y-3 shadow-sm">
                                    <div className="flex items-center justify-between">
                                        <div>
                                            <h3 className="text-sm font-bold text-foreground">
                                                Active Per-Class Historical Access (Teachers &amp; Admin)
                                            </h3>
                                            <p className="text-xs text-muted-foreground">
                                                Temporarily enabled historical years/terms per class. Revoke at any time.
                                            </p>
                                        </div>
                                    </div>
                                    <div className="divide-y divide-border">
                                        {data.grants.map((g) => (
                                            <div key={g.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <span className="font-bold text-foreground">{g.academic_year_name}</span>
                                                    <span className="px-2 py-0.5 rounded-md bg-primary/10 text-primary font-semibold">{g.term_name}</span>
                                                    <span className="px-2 py-0.5 rounded-md bg-muted text-foreground font-semibold">{g.class_name}</span>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => void handleRevokeGrant(g.id)}
                                                    className="text-destructive hover:underline font-semibold inline-flex items-center gap-1"
                                                >
                                                    <Trash2 size={12} /> Revoke
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {/* ── 2. Terms (Scoped strictly to Active/Previewed Academic Year) ── */}
                    {activeTab === 'terms' && (
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            {visibleTerms.map((term) => (
                                <div
                                    key={term.id}
                                    className={`rounded-2xl bg-card border p-5 space-y-3 shadow-sm ${
                                        term.is_current ? 'border-success/45 ring-1 ring-success/20' : 'border-border'
                                    }`}
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <div>
                                            <h3 className="font-bold text-foreground text-base">{term.name}</h3>
                                            <p className="text-xs text-muted-foreground">{term.academic_year_name}</p>
                                        </div>
                                        {term.is_current ? (
                                            <span className="px-2 py-0.5 rounded-full bg-success/15 text-success border border-success/30 text-[10px] font-bold uppercase">
                                                Active
                                            </span>
                                        ) : (
                                            <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold capitalize ${timelineBadge(term.timeline_status)}`}>
                                                {term.timeline_status || 'scheduled'}
                                            </span>
                                        )}
                                    </div>
                                    <div className="text-xs text-muted-foreground space-y-1 tabular-nums">
                                        <p>Duration: <strong className="text-foreground">{term.start_date} → {term.end_date}</strong></p>
                                        {term.resumption_date && (
                                            <p>Resumption: <strong className="text-foreground">{term.resumption_date}</strong></p>
                                        )}
                                    </div>
                                    {!term.is_current && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setActivatingTerm(term);
                                                setResumptionDate(term.resumption_date || term.start_date);
                                            }}
                                            className="btn-press w-full py-2 rounded-xl bg-primary/10 hover:bg-primary text-primary hover:text-primary-foreground border border-primary/25 text-xs font-semibold transition-colors"
                                        >
                                            Set Active Term
                                        </button>
                                    )}
                                </div>
                            ))}
                            {visibleTerms.length === 0 && (
                                <div className="md:col-span-3 rounded-2xl bg-card border border-border p-10 text-center text-sm text-muted-foreground">
                                    No terms configured for the selected academic year.
                                </div>
                            )}
                        </div>
                    )}

                    {/* ── 3. Classes (Direct creation without Class Levels) ── */}
                    {activeTab === 'classes' && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                            {filteredClasses.map((cls) => (
                                <div key={cls.id} className="rounded-2xl bg-card border border-border p-5 space-y-2 hover-lift shadow-sm">
                                    <div className="flex items-center justify-between gap-2">
                                        <h3 className="font-bold text-foreground text-base">{cls.name}</h3>
                                        <span className="px-2 py-0.5 rounded-md bg-primary/10 text-primary text-[10px] font-bold">
                                            {(cls as any).academic_year_name || selectedYear?.name || 'Active'}
                                        </span>
                                    </div>
                                    <p className="text-xs text-muted-foreground">
                                        Class Teacher:{' '}
                                        <strong className="text-foreground">{cls.teacher_name || 'Unassigned'}</strong>
                                    </p>
                                </div>
                            ))}
                            {filteredClasses.length === 0 && (
                                <div className="sm:col-span-2 lg:col-span-3 rounded-2xl bg-card border border-border p-10 text-center text-sm text-muted-foreground">
                                    No classes found for this academic year. Click &ldquo;Add Class&rdquo; to create one.
                                </div>
                            )}
                        </div>
                    )}

                    {/* ── 4. Subjects ── */}
                    {activeTab === 'subjects' && (
                        <div className="rounded-2xl bg-card border border-border overflow-hidden shadow-sm">
                            <div className="overflow-x-auto">
                                <table className="w-full text-start border-collapse text-sm">
                                    <thead>
                                        <tr className="border-b border-border bg-muted/40 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                                            <th className="py-3 px-4 text-start">Subject</th>
                                            <th className="py-3 px-4 text-start">Code</th>
                                            <th className="py-3 px-4 text-start">Class Scope</th>
                                            <th className="py-3 px-4 text-end">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border">
                                        {filteredSubjects.map((sub) => (
                                            <tr key={sub.id} className="hover:bg-muted/35 transition-colors">
                                                <td className="py-3 px-4 font-semibold text-foreground">{sub.name}</td>
                                                <td className="py-3 px-4 font-mono text-xs text-primary font-bold">{sub.code}</td>
                                                <td className="py-3 px-4 text-xs text-muted-foreground">
                                                    {(sub as any).class_name || sub.level_name || 'All Classes'}
                                                </td>
                                                <td className="py-3 px-4 text-end">
                                                    <button
                                                        type="button"
                                                        onClick={() => void handleDeleteSubject(sub)}
                                                        aria-label={`Delete ${sub.name}`}
                                                        className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                        {filteredSubjects.length === 0 && (
                                            <tr>
                                                <td colSpan={4} className="py-10 text-center text-sm text-muted-foreground">
                                                    No subjects found.
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {/* ── 5. Exam Halls (Admission Enrolments) ── */}
                    {activeTab === 'halls' && (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                            {filteredHalls.map((hall) => (
                                <div
                                    key={hall.id}
                                    className={`rounded-2xl bg-card border p-5 space-y-3 shadow-sm ${
                                        hall.is_default ? 'border-success/45 ring-1 ring-success/20' : 'border-border'
                                    }`}
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            <h3 className="font-bold text-foreground text-base truncate">{hall.name}</h3>
                                            {hall.location && (
                                                <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                                                    <MapPin size={12} className="shrink-0" /> {hall.location}
                                                </p>
                                            )}
                                        </div>
                                        {hall.is_default && (
                                            <span className="px-2 py-0.5 rounded-full bg-success/15 text-success border border-success/30 text-[10px] font-bold uppercase shrink-0">
                                                Default Hall
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-xs text-muted-foreground tabular-nums">
                                        Seating Capacity: <strong className="text-foreground">{hall.capacity} pupils</strong>
                                    </p>
                                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-border">
                                        {!hall.is_default ? (
                                            <button
                                                type="button"
                                                onClick={() => void handleSetDefaultHall(hall)}
                                                className="text-xs font-semibold text-primary hover:underline"
                                            >
                                                Set as Default Hall
                                            </button>
                                        ) : (
                                            <span className="text-[11px] text-success font-medium">Assigned to new enrolments</span>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => void handleDeleteHall(hall)}
                                            aria-label={`Remove ${hall.name}`}
                                            className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                                        >
                                            <Trash2 size={14} />
                                        </button>
                                    </div>
                                </div>
                            ))}
                            {filteredHalls.length === 0 && (
                                <div className="md:col-span-2 lg:col-span-3 rounded-2xl bg-card border border-border p-10 text-center space-y-2">
                                    <Building2 size={28} className="mx-auto text-muted-foreground/40" />
                                    <p className="text-sm font-semibold text-foreground">No exam halls configured yet</p>
                                    <p className="text-xs text-muted-foreground">
                                        Add an examination hall to automatically assign it to +7 day admission enrolment exams.
                                    </p>
                                </div>
                            )}
                        </div>
                    )}
                </>
            )}

            {/* ── Add Modal ── */}
            {showAdd && (
                <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
                    <div className="w-full max-w-md rounded-2xl bg-card border border-border shadow-2xl overflow-hidden animate-modal-in">
                        <div className="px-5 py-4 border-b border-border flex items-center justify-between">
                            <h2 className="font-bold text-foreground text-base">{addButtonLabel[activeTab]}</h2>
                            <button
                                type="button"
                                onClick={() => setShowAdd(false)}
                                aria-label="Close modal"
                                className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted"
                            >
                                <X size={16} />
                            </button>
                        </div>

                        <form onSubmit={submitAdd} className="p-5 space-y-4">
                            {activeTab === 'years' && (
                                <>
                                    <div>
                                        <label className={LABEL_CLASS}>Academic Year Name</label>
                                        <input
                                            type="text"
                                            required
                                            value={form.name || ''}
                                            onChange={(e) => setForm({ ...form, name: e.target.value })}
                                            placeholder="e.g. 2026/2027"
                                            className={INPUT_CLASS}
                                        />
                                    </div>
                                    <div className="grid grid-cols-2 gap-3">
                                        <div>
                                            <label className={LABEL_CLASS}>Start Date</label>
                                            <input
                                                type="date"
                                                required
                                                value={form.start_date || ''}
                                                onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                                                className={INPUT_CLASS}
                                            />
                                        </div>
                                        <div>
                                            <label className={LABEL_CLASS}>End Date</label>
                                            <input
                                                type="date"
                                                required
                                                value={form.end_date || ''}
                                                onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                                                className={INPUT_CLASS}
                                            />
                                        </div>
                                    </div>
                                </>
                            )}

                            {activeTab === 'terms' && (
                                <>
                                    <div>
                                        <label className={LABEL_CLASS}>Academic Year</label>
                                        <select
                                            required
                                            value={form.academic_year || ''}
                                            onChange={(e) => setForm({ ...form, academic_year: e.target.value })}
                                            className={INPUT_CLASS}
                                        >
                                            {data.years.map((y) => (
                                                <option key={y.id} value={y.id}>{y.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div>
                                        <label className={LABEL_CLASS}>Term Name</label>
                                        <select
                                            required
                                            value={form.name || '1st Term'}
                                            onChange={(e) => setForm({ ...form, name: e.target.value })}
                                            className={INPUT_CLASS}
                                        >
                                            <option value="1st Term">1st Term</option>
                                            <option value="2nd Term">2nd Term</option>
                                            <option value="3rd Term">3rd Term</option>
                                        </select>
                                    </div>
                                    <div className="grid grid-cols-2 gap-3">
                                        <div>
                                            <label className={LABEL_CLASS}>Start Date</label>
                                            <input
                                                type="date"
                                                required
                                                value={form.start_date || ''}
                                                onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                                                className={INPUT_CLASS}
                                            />
                                        </div>
                                        <div>
                                            <label className={LABEL_CLASS}>End Date</label>
                                            <input
                                                type="date"
                                                required
                                                value={form.end_date || ''}
                                                onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                                                className={INPUT_CLASS}
                                            />
                                        </div>
                                    </div>
                                    <div>
                                        <label className={LABEL_CLASS}>Resumption Date</label>
                                        <input
                                            type="date"
                                            value={form.resumption_date || ''}
                                            onChange={(e) => setForm({ ...form, resumption_date: e.target.value })}
                                            className={INPUT_CLASS}
                                        />
                                    </div>
                                </>
                            )}

                            {activeTab === 'classes' && (
                                <>
                                    <div>
                                        <label className={LABEL_CLASS}>Class Name</label>
                                        <input
                                            type="text"
                                            required
                                            value={form.name || ''}
                                            onChange={(e) => setForm({ ...form, name: e.target.value })}
                                            placeholder="e.g. Primary 1A"
                                            className={INPUT_CLASS}
                                        />
                                    </div>
                                    <div>
                                        <label className={LABEL_CLASS}>Academic Year</label>
                                        <select
                                            required
                                            value={form.academic_year || ''}
                                            onChange={(e) => setForm({ ...form, academic_year: e.target.value })}
                                            className={INPUT_CLASS}
                                        >
                                            {data.years.map((y) => (
                                                <option key={y.id} value={y.id}>{y.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                </>
                            )}

                            {activeTab === 'subjects' && (
                                <>
                                    <div>
                                        <label className={LABEL_CLASS}>Subject Name</label>
                                        <input
                                            type="text"
                                            required
                                            value={form.name || ''}
                                            onChange={(e) => setForm({ ...form, name: e.target.value })}
                                            placeholder="e.g. Mathematics"
                                            className={INPUT_CLASS}
                                        />
                                    </div>
                                    <div>
                                        <label className={LABEL_CLASS}>Subject Code</label>
                                        <input
                                            type="text"
                                            required
                                            maxLength={10}
                                            value={form.code || ''}
                                            onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                                            placeholder="e.g. MTH101"
                                            className={INPUT_CLASS}
                                        />
                                    </div>
                                    <div>
                                        <label className={LABEL_CLASS}>Class (Optional)</label>
                                        <select
                                            value={form.school_class || ''}
                                            onChange={(e) => setForm({ ...form, school_class: e.target.value })}
                                            className={INPUT_CLASS}
                                        >
                                            <option value="">All Classes (General)</option>
                                            {visibleClasses.map((c) => (
                                                <option key={c.id} value={c.id}>{c.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                </>
                            )}

                            {activeTab === 'halls' && (
                                <>
                                    <div>
                                        <label className={LABEL_CLASS}>Exam Hall Name</label>
                                        <input
                                            type="text"
                                            required
                                            value={form.name || ''}
                                            onChange={(e) => setForm({ ...form, name: e.target.value })}
                                            placeholder="e.g. Main Assembly Hall (Block A)"
                                            className={INPUT_CLASS}
                                        />
                                    </div>
                                    <div className="grid grid-cols-2 gap-3">
                                        <div>
                                            <label className={LABEL_CLASS}>Seating Capacity</label>
                                            <input
                                                type="number"
                                                min={5}
                                                required
                                                value={form.capacity || '50'}
                                                onChange={(e) => setForm({ ...form, capacity: e.target.value })}
                                                className={INPUT_CLASS}
                                            />
                                        </div>
                                        <div>
                                            <label className={LABEL_CLASS}>Default for Enrolments</label>
                                            <select
                                                value={form.is_default || 'false'}
                                                onChange={(e) => setForm({ ...form, is_default: e.target.value })}
                                                className={INPUT_CLASS}
                                            >
                                                <option value="true">Yes (Default)</option>
                                                <option value="false">No</option>
                                            </select>
                                        </div>
                                    </div>
                                    <div>
                                        <label className={LABEL_CLASS}>Location / Block (Optional)</label>
                                        <input
                                            type="text"
                                            value={form.location || ''}
                                            onChange={(e) => setForm({ ...form, location: e.target.value })}
                                            placeholder="e.g. Ground Floor, Admin Wing"
                                            className={INPUT_CLASS}
                                        />
                                    </div>
                                </>
                            )}

                            <div className="flex justify-end gap-2 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setShowAdd(false)}
                                    className="px-4 py-2 rounded-xl border border-border text-xs font-semibold text-muted-foreground hover:text-foreground"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={saving}
                                    className="btn-press px-5 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold disabled:opacity-50"
                                >
                                    {saving ? 'Saving...' : 'Save'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* ── Activate Term Modal ── */}
            {activatingTerm && (
                <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
                    <div className="w-full max-w-md rounded-2xl bg-card border border-border shadow-2xl overflow-hidden animate-modal-in">
                        <div className="px-5 py-4 border-b border-border flex items-center justify-between">
                            <h2 className="font-bold text-foreground text-base">Activate {activatingTerm.name}</h2>
                            <button type="button" onClick={() => setActivatingTerm(null)} className="p-1.5 rounded-lg hover:bg-muted">
                                <X size={16} />
                            </button>
                        </div>
                        <form onSubmit={handleActivateTermSubmit} className="p-5 space-y-4">
                            <p className="text-xs text-muted-foreground leading-relaxed">
                                Activating <strong className="text-foreground">{activatingTerm.name} ({activatingTerm.academic_year_name})</strong> sets it as the live term across the portal, auto-bills enrolled pupils, and notifies parents and teachers.
                            </p>
                            <div>
                                <label className={LABEL_CLASS}>Resumption Date</label>
                                <input
                                    type="date"
                                    required
                                    value={resumptionDate}
                                    onChange={(e) => setResumptionDate(e.target.value)}
                                    className={INPUT_CLASS}
                                />
                            </div>
                            <div className="flex justify-end gap-2 pt-1">
                                <button
                                    type="button"
                                    onClick={() => setActivatingTerm(null)}
                                    className="px-4 py-2 rounded-xl border border-border text-xs font-semibold text-muted-foreground"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={activating}
                                    className="btn-press px-5 py-2 rounded-xl bg-success text-success-foreground text-xs font-semibold disabled:opacity-50"
                                >
                                    {activating ? 'Activating...' : 'Confirm & Activate'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* ── Enable Class History Grant Modal ── */}
            {grantYear && (
                <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
                    <div className="w-full max-w-md rounded-2xl bg-card border border-border shadow-2xl overflow-hidden animate-modal-in">
                        <div className="px-5 py-4 border-b border-border flex items-center justify-between">
                            <h2 className="font-bold text-foreground text-base">Enable Class History · {grantYear.name}</h2>
                            <button type="button" onClick={() => setGrantYear(null)} className="p-1.5 rounded-lg hover:bg-muted">
                                <X size={16} />
                            </button>
                        </div>
                        <form onSubmit={handleCreateClassHistoryGrant} className="p-5 space-y-4">
                            <p className="text-xs text-muted-foreground leading-relaxed">
                                Temporarily allow a specific class&apos;s teacher (or Admin only) to inspect past records for <strong className="text-foreground">{grantYear.name}</strong>.
                            </p>
                            <div>
                                <label className={LABEL_CLASS}>Term</label>
                                <select
                                    value={grantTermId}
                                    onChange={(e) => setGrantTermId(e.target.value)}
                                    className={INPUT_CLASS}
                                >
                                    <option value="">All Terms in {grantYear.name}</option>
                                    {data.terms
                                        .filter((t) => t.academic_year === grantYear.id)
                                        .map((t) => (
                                            <option key={t.id} value={t.id}>{t.name}</option>
                                        ))}
                                </select>
                            </div>
                            <div>
                                <label className={LABEL_CLASS}>Class Scope</label>
                                <select
                                    value={grantClassId}
                                    onChange={(e) => setGrantClassId(e.target.value)}
                                    className={INPUT_CLASS}
                                >
                                    <option value="">All Classes (Admin Only)</option>
                                    {data.classes
                                        .filter((c) => c.academic_year === grantYear.id)
                                        .map((c) => (
                                            <option key={c.id} value={c.id}>{c.name}</option>
                                        ))}
                                </select>
                            </div>
                            <div className="flex justify-end gap-2 pt-1">
                                <button
                                    type="button"
                                    onClick={() => setGrantYear(null)}
                                    className="px-4 py-2 rounded-xl border border-border text-xs font-semibold text-muted-foreground"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={saving}
                                    className="btn-press px-5 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold disabled:opacity-50"
                                >
                                    {saving ? 'Enabling...' : 'Enable History'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
