/**
 * SessionContext — Provides the active academic year & term across the entire portal.
 *
 * Rules:
 * - Every user (Admin, Teacher, Parent, Pupil) defaults to the school's active (`is_current=true`)
 *   Academic Year and Term so records from other years never leak in.
 * - Temporary Historical Views are strictly Admin-only (activated from Academic Management -> Academic Years)
 *   and optional per-class historical grants can be enabled by Admin for specific classes' teachers.
 */
import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import { api, endpoints } from '../utils/api';
import { fetchGradingScale } from '../utils/helpers';
import type { AcademicYear, Term } from '../types';
import { useAuth } from './AuthContext';

export interface ClassHistoryGrant {
    id: string;
    academic_year: string;
    academic_year_name: string;
    term: string | null;
    term_name: string;
    school_class: string | null;
    class_name: string;
    enabled_by_name: string;
    is_active: boolean;
    created_at: string;
}

interface SessionContextValue {
    academicYears: AcademicYear[];
    allTerms: Term[];
    termsForSelectedYear: Term[];
    currentYear: AcademicYear | null;
    currentTerm: Term | null;
    selectedYear: AcademicYear | null;
    selectedTerm: Term | null;
    /** True ONLY when an Admin (or granted class teacher) is in a temporary historical view */
    isHistorical: boolean;
    /** Active Admin-enabled historical grants (all for Admin, assigned-class grants for Teacher) */
    historyGrants: ClassHistoryGrant[];
    /** Admin-only: temporarily switch the portal view to a past Year & optional Term */
    setSelectedYear: (year: AcademicYear) => void;
    setSelectedTerm: (term: Term) => void;
    activateHistoricalView: (year: AcademicYear, term?: Term | null) => void;
    /** Exit temporary historical view and return to the live active Year & Term */
    resetToActive: () => void;
    reload: () => Promise<void>;
    loading: boolean;
}

const SessionContext = createContext<SessionContextValue | null>(null);

const getList = <T,>(res: any): T[] => {
    if (!res) return [];
    if (Array.isArray(res)) return res;
    if (Array.isArray(res.results)) return res.results;
    return [];
};

const HIST_YEAR_KEY = 'skulify_admin_hist_year_id';
const HIST_TERM_KEY = 'skulify_admin_hist_term_id';

export function SessionProvider({ children }: { children: ReactNode }) {
    const { user, isAuthenticated, isLoading: authLoading } = useAuth();
    const isAdmin = user?.role === 'admin';
    const [loading, setLoading] = useState(true);
    const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
    const [allTerms, setAllTerms] = useState<Term[]>([]);
    const [historyGrants, setHistoryGrants] = useState<ClassHistoryGrant[]>([]);
    const [selectedYear, setSelectedYearState] = useState<AcademicYear | null>(null);
    const [selectedTerm, setSelectedTermState] = useState<Term | null>(null);

    const reload = useCallback(async () => {
        setLoading(true);
        try {
            const requests: Promise<any>[] = [
                api.get<any>(endpoints.academics.years),
                api.get<any>(endpoints.academics.terms),
                fetchGradingScale(),
            ];
            if (isAuthenticated && (user?.role === 'admin' || user?.role === 'teacher')) {
                requests.push(api.get<any>(`${endpoints.academics.historyAccess}?active_only=1`).catch(() => []));
            }

            const [yearsRes, termsRes, , grantsRes] = await Promise.all(requests);
            const years = getList<AcademicYear>(yearsRes);
            const terms = getList<Term>(termsRes);
            const grants = getList<ClassHistoryGrant>(grantsRes);

            years.sort((a, b) => b.start_date.localeCompare(a.start_date));
            setAcademicYears(years);
            setAllTerms(terms);
            setHistoryGrants(grants);

            const currentYear = years.find((y) => y.is_current) ?? years[0] ?? null;
            const currentTerm =
                terms.find((t) => t.is_current && (!currentYear || t.academic_year === currentYear.id)) ??
                terms.find((t) => t.is_current) ??
                (currentYear ? terms.find((t) => t.academic_year === currentYear.id) : null) ??
                null;

            // Only Admin can restore a temporary historical view from storage
            if (isAdmin) {
                const savedYearId = sessionStorage.getItem(HIST_YEAR_KEY);
                const savedTermId = sessionStorage.getItem(HIST_TERM_KEY);
                const restoredYear = (savedYearId && years.find((y) => y.id === savedYearId)) || currentYear;
                const termsForYear = restoredYear ? terms.filter((t) => t.academic_year === restoredYear.id) : terms;
                const restoredTerm =
                    (savedTermId && termsForYear.find((t) => t.id === savedTermId)) ||
                    termsForYear.find((t) => t.is_current) ||
                    termsForYear[0] ||
                    currentTerm;

                setSelectedYearState(restoredYear);
                setSelectedTermState(restoredTerm);
            } else {
                // Non-admins always see the school's active Year & Term
                sessionStorage.removeItem(HIST_YEAR_KEY);
                sessionStorage.removeItem(HIST_TERM_KEY);
                setSelectedYearState(currentYear);
                setSelectedTermState(currentTerm);
            }
        } catch (err) {
            console.error('SessionContext: failed to load years/terms', err);
        } finally {
            setLoading(false);
        }
    }, [isAuthenticated, isAdmin, user?.role]);

    useEffect(() => {
        if (!authLoading) {
            void reload();
        }
    }, [authLoading, isAuthenticated, reload]);

    const currentYear = academicYears.find((y) => y.is_current) ?? academicYears[0] ?? null;
    const currentTerm =
        allTerms.find((t) => t.is_current && (!currentYear || t.academic_year === currentYear.id)) ??
        allTerms.find((t) => t.is_current) ??
        null;

    const termsForSelectedYear = selectedYear
        ? allTerms.filter((t) => t.academic_year === selectedYear.id)
        : allTerms;

    const activateHistoricalView = useCallback(
        (year: AcademicYear, term?: Term | null) => {
            if (!isAdmin) return;
            setSelectedYearState(year);
            const yearTerms = allTerms.filter((t) => t.academic_year === year.id);
            const targetTerm = term || yearTerms.find((t) => t.is_current) || yearTerms[0] || null;
            setSelectedTermState(targetTerm);
            try {
                sessionStorage.setItem(HIST_YEAR_KEY, year.id);
                if (targetTerm) sessionStorage.setItem(HIST_TERM_KEY, targetTerm.id);
                else sessionStorage.removeItem(HIST_TERM_KEY);
            } catch {
                // ignore
            }
        },
        [isAdmin, allTerms]
    );

    const setSelectedYear = useCallback(
        (year: AcademicYear) => {
            activateHistoricalView(year, null);
        },
        [activateHistoricalView]
    );

    const setSelectedTerm = useCallback(
        (term: Term) => {
            if (!isAdmin) return;
            setSelectedTermState(term);
            try {
                sessionStorage.setItem(HIST_TERM_KEY, term.id);
            } catch {
                // ignore
            }
        },
        [isAdmin]
    );

    const resetToActive = useCallback(() => {
        setSelectedYearState(currentYear);
        setSelectedTermState(currentTerm);
        try {
            sessionStorage.removeItem(HIST_YEAR_KEY);
            sessionStorage.removeItem(HIST_TERM_KEY);
        } catch {
            // ignore
        }
    }, [currentYear, currentTerm]);

    const isHistorical = Boolean(
        isAdmin &&
            ((selectedYear && currentYear && selectedYear.id !== currentYear.id) ||
                (selectedTerm && currentTerm && selectedTerm.id !== currentTerm.id))
    );

    return (
        <SessionContext.Provider
            value={{
                academicYears,
                allTerms,
                termsForSelectedYear,
                currentYear,
                currentTerm,
                selectedYear,
                selectedTerm,
                isHistorical,
                historyGrants,
                setSelectedYear,
                setSelectedTerm,
                activateHistoricalView,
                resetToActive,
                reload,
                loading,
            }}
        >
            {children}
        </SessionContext.Provider>
    );
}

export function useSession() {
    const ctx = useContext(SessionContext);
    if (!ctx) throw new Error('useSession must be used inside SessionProvider');
    return ctx;
}
