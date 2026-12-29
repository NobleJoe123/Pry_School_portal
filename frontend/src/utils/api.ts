import type { ApiError } from '../types';

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api';

// Token Base

let _accessToken: string | null = null;
let _authFailureHandled = false;

export const AccessToken = {
    get: () => _accessToken,
    set: (token: string) => {
        _accessToken = token;
        _authFailureHandled = false;
        return token;
    },
    clear: () => (_accessToken = null),
};


// Auth Failure Callback & Handler
type AuthFailureCallback = () => void;
let _onAuthFailure: AuthFailureCallback | null = null;

export const setOnAuthFailure = (cb: AuthFailureCallback) => {
    _onAuthFailure = cb;
};

export const handleAuthFailure = () => {
    AccessToken.clear();
    if (_authFailureHandled) {
        return;
    }
    _authFailureHandled = true;
    if (_onAuthFailure) {
        try {
            _onAuthFailure();
        } catch (e) {
            console.error('Error in onAuthFailure callback:', e);
        }
    }
    if (typeof window !== 'undefined') {
        const path = window.location.pathname;
        const publicPaths = ['/login', '/admin/login', '/enrol', '/register', '/forgot-password', '/'];
        const isPublic = publicPaths.some(p => path === p || path.startsWith('/enrol') || path.startsWith('/register'));
        if (!isPublic) {
            const redirectUrl = path.startsWith('/admin') ? '/admin/login' : '/login';
            if (window.location.pathname !== redirectUrl) {
                window.location.href = redirectUrl;
            }
        }
    }
};

// Token Refresh Singleton Promise
let _refreshPromise: Promise<string | null> | null = null;

export const refreshAccessToken = async (): Promise<string | null> => {
    if (_refreshPromise) {
        return _refreshPromise;
    }

    _refreshPromise = (async () => {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 10000);

        try {
            const refreshHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
            if (typeof window !== 'undefined') {
                const urlSlug = new URLSearchParams(window.location.search).get('school');
                const activeSlug = urlSlug || localStorage.getItem('skulify_school_slug');
                if (activeSlug) {
                    refreshHeaders['X-School-Slug'] = activeSlug;
                }
            }
            const res = await fetch(`${API_BASE}/auth/token/refresh/`, {
                method: 'POST',
                credentials: 'include',
                headers: refreshHeaders,
                signal: controller.signal,
            });

            if (!res.ok) {
                handleAuthFailure();
                return null;
            }

            const data = await res.json();
            const newToken: string = data.access_token;
            if (!newToken) {
                handleAuthFailure();
                return null;
            }
            AccessToken.set(newToken);
            return newToken;
        } catch {
            handleAuthFailure();
            return null;
        } finally {
            clearTimeout(timeoutId);
            _refreshPromise = null;
        }
    })();

    return _refreshPromise;
};

// fetch Wrapper

interface FetchOptions extends RequestInit {
    skipAuth?: boolean;
}

export async function apiFetch<T>(
    endpoint: string,
    options: FetchOptions = {}
): Promise<T> {
    const { skipAuth = false, ...rest } = options;

    // Don't set Content-Type for FormData – browser sets it with boundary
    const isFormData = rest.body instanceof FormData;

    const headers: Record<string, string> = isFormData
        ? {}
        : {
              'Content-Type': 'application/json',
              ...(rest.headers as Record<string, string>),
          };

    if (!isFormData && rest.headers) {
        Object.assign(headers, rest.headers as Record<string, string>);
    }

    // Forward active school tenant slug for multi-tenant isolation in dev/custom flows
    if (typeof window !== 'undefined') {
        const urlSlug = new URLSearchParams(window.location.search).get('school');
        const activeSlug = urlSlug || localStorage.getItem('skulify_school_slug');
        if (activeSlug && !headers['X-School-Slug']) {
            headers['X-School-Slug'] = activeSlug;
        }
    }

    if (!skipAuth) {
        const token = AccessToken.get();
        if (token) headers['Authorization'] = `Bearer ${token}`;
    }

    const url = endpoint.startsWith('http') ? endpoint : `${API_BASE}${endpoint}`;

    let res = await fetch(url, { ...rest, headers, credentials: 'include' });

    // Auto refresh on 401
    if (res.status === 401 && !skipAuth) {
        const refreshed = await refreshAccessToken();
        if (refreshed) {
            headers['Authorization'] = `Bearer ${refreshed}`;
            res = await fetch(url, { ...rest, headers, credentials: 'include' });
            if (res.status === 401) {
                handleAuthFailure();
            }
        } else {
            handleAuthFailure();
        }
    }

    if (!res.ok) {
        const errorData: ApiError = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
        const message =
            errorData.error ||
            errorData.detail ||
            Object.values(errorData).flat().join(' ') || 'Something went wrong';
        throw new Error(message);

    }

    if (res.status === 204) return {} as T;
    return res.json() as Promise<T>;


}



// Convience Methods


export const api = {
    get: <T>(endpoint: string, options?: FetchOptions) =>
        apiFetch<T>(endpoint, { method: 'GET', ...options }),


    post: <T>(endpoint: string, body: unknown, options?: FetchOptions) =>
        apiFetch<T>(endpoint, {
            method: 'POST', body: JSON.stringify(body), ...options,
        }),

    patch: <T>(endpoint: string, body: unknown, options?: FetchOptions) =>
        apiFetch<T>(endpoint, {
            method: 'PATCH', body: JSON.stringify(body), ...options,

        }),

    put: <T>(endpoint: string, body: unknown, options?: FetchOptions) =>
        apiFetch<T>(endpoint, {
            method: 'PUT', body: JSON.stringify(body), ...options,

        }),

    delete: <T>(endpoint: string, options?: FetchOptions) =>
        apiFetch<T>(endpoint, { method: 'DELETE', ...options }),

    postFormData: <T>(endpoint: string, formData: FormData) =>
        apiFetch<T>(endpoint, {
            method: 'POST',
            body: formData,
        }),

    patchFormData: <T>(endpoint: string, formData: FormData) =>
        apiFetch<T>(endpoint, {
            method: 'PATCH',
            body: formData,
        }),

};


// API Endpoints

export const endpoints = {
    auth: {
        login: '/auth/login/',
        logout: '/auth/logout/',
        register: '/auth/register/',
        profile: '/auth/profile/',
        refresh: '/auth/token/refresh/',
        changepassword: '/auth/change-password/',
        dashboardStats: '/auth/dashboard/stats/',
        enrollment: '/auth/enrollment/',
        notifications: '/auth/notifications/',
        completeFirstLogin: '/auth/complete-first-login/',
        forgotPassword: '/auth/forgot-password/',
        resetPassword: '/auth/reset-password/',
        parentCompleteProfile: '/auth/parent/complete-profile/',
        parentEnrollmentStatus: '/auth/parent-enrollment-status/',
    },

    students: {
        list: '/auth/students/',
        detail: (id: string) => `/auth/students/${id}/`,
        stats: '/auth/students/stats/',
    },

    teachers: {
        list: '/auth/teachers/',
        detail: (id: string) => `/auth/teachers/${id}/`,
        stats: '/auth/teachers/stats/'
    },

    parents: {
        list: '/auth/parents/',
        detail: (id: string) => `/auth/parents/${id}/`,
        linkStudents: '/auth/parents/link_students/',
        idDocument: (id: string) => `/auth/parents/${id}/id-document/`,
    },

    academics: {
        years: '/academics/years/',
        setYearCurrent: (id: string) => `/academics/years/${id}/set-current/`,
        rolloverYear: (id: string) => `/academics/years/${id}/rollover/`,
        terms: '/academics/terms/',
        setTermCurrent: (id: string) => `/academics/terms/${id}/set-current/`,
        transitionVacation: (id: string) => `/academics/terms/${id}/transition-vacation/`,
        levels: '/academics/levels/',
        classes: '/academics/classes/',
        subjects: '/academics/subjects/',
        assessmentTypes: '/academics/assessment-types/',
        assessments: '/academics/assessments/',
        scores: '/academics/scores/',
        reportCards: '/academics/report-cards/',
        events: '/academics/events/',
        materials: '/academics/materials/',
        materialDetail: (id: string) => `/academics/materials/${id}/`,
        materialSetStatus: (id: string) => `/academics/materials/${id}/set-status/`,
        materialDownload: (id: string) => `/academics/materials/${id}/download/`,
        behaviorNotes: '/academics/behavior-notes/',
        behaviorNoteDetail: (id: string) => `/academics/behavior-notes/${id}/`,
        examHalls: '/academics/exam-halls/',
        examHallDetail: (id: string) => `/academics/exam-halls/${id}/`,
        setExamHallDefault: (id: string) => `/academics/exam-halls/${id}/set-default/`,
        historyAccess: '/academics/history-access/',
        historyAccessDetail: (id: string) => `/academics/history-access/${id}/`,
        gradingScale: '/academics/grading-scale/',
    },

    finance: {
        feeTypes: '/finance/fee-types/',
        feeTypeDetail: (id: string) => `/finance/fee-types/${id}/`,
        studentFees: '/finance/student-fees/',
        studentFeeDetail: (id: string) => `/finance/student-fees/${id}/`,
        studentFeesSummary: '/finance/student-fees/summary/',
        studentFeesBulkAssign: '/finance/student-fees/bulk_assign/',
        studentFeeBill: '/finance/student-fees/bill-student/',
        studentFeeRecord: (id: string) => `/finance/student-fees/${id}/record_payment/`,
        studentDirectory: '/finance/student-fees/student_directory/',
        payments: '/finance/payments/',
        paymentsPending: '/finance/payments/?confirmed=false&is_rejected=false',
        paymentsRejected: '/finance/payments/?is_rejected=true',
        paymentDetail: (id: string) => `/finance/payments/${id}/`,
        confirmPayment: (id: string) => `/finance/payments/${id}/confirm_payment/`,
        rejectPayment: (id: string) => `/finance/payments/${id}/reject_payment/`,
        payroll: '/finance/payroll/',
        payrollSummary: '/finance/payroll/summary/',
        payrollStaffDirectory: '/finance/payroll/staff_directory/',
        payrollMysalary: '/finance/payroll/my_salary/',
        payrollGenerateMonthly: '/finance/payroll/generate_monthly/',
        payrollBulkPay: '/finance/payroll/bulk_pay/',
        payrollBulkApprove: '/finance/payroll/bulk_approve/',
        payrollReports: '/finance/payroll/reports/',
        payrollAction: (id: string, action: string) => `/finance/payroll/${id}/${action}/`,
        payrollPayslip: (id: string) => `/finance/payroll/${id}/payslip/`,
        payrollAuditLogs: (id: string) => `/finance/payroll/${id}/audit_logs/`,
        paystackInitialize: (id: string) => `/finance/student-fees/${id}/initialize_paystack/`,
        paystackVerify: '/finance/student-fees/verify_paystack/',
    },

    attendance: {
        students: '/attendance/students/',
        teachers: '/attendance/teachers/',
        submissions: '/attendance/submissions/',
    },

    tickets: {
        list: '/auth/tickets/',
        detail: (id: string) => `/auth/tickets/${id}/`,
        messages: (id: string) => `/auth/tickets/${id}/messages/`,
        unreadCount: '/auth/tickets/unread-count/',
    },

    tenant: {
        config: '/tenant/config/',
        roles: '/tenant/roles/',
        roleDetail: (id: string) => `/tenant/roles/${id}/`,
        assignRole: '/tenant/roles/assign/',
        permissions: '/tenant/permissions/',
    },

};
