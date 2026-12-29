import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from "react";
import type { User, LoginRequest, EnrollmentStatus } from '../types';
import { api, endpoints, AccessToken, refreshAccessToken, setOnAuthFailure } from '../utils/api';


// Context Types

interface LoginResult {
    user: User;
    enrollmentStatus?: EnrollmentStatus;
}

interface AuthContextValue {
    user: User | null;
    isAuthenticated: boolean;
    isLoading: boolean;
    login: (credentials: LoginRequest) => Promise<LoginResult>;
    logout: () => Promise<void>;
    refreshUser: () => Promise<void>;
}

interface LoginApiResponse {
    user: User;
    access_token: string;
    message: string;

}

// Context

const AuthContext = createContext<AuthContextValue | null>(null);


//Provider

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [isLoading, setIsLoading] = useState<boolean>(true);

    // On mount: register unauth handler and restore session

    useEffect(() => {
        setOnAuthFailure(() => {
            localStorage.removeItem('skulify_has_session');
            setUser(null);
            setIsLoading(false);
        });

        const restoreSession = async () => {
            // Avoid noisy 401 refresh calls on public pages when user has no active session flag
            const path = typeof window !== 'undefined' ? window.location.pathname : '';
            const isPublicPath =
                path === '/' ||
                path === '/login' ||
                path === '/admin/login' ||
                path === '/forgot-password' ||
                path.startsWith('/enrol') ||
                path.startsWith('/register');
            const hasSessionFlag = localStorage.getItem('skulify_has_session') === '1';
            if (isPublicPath && !hasSessionFlag) {
                setIsLoading(false);
                return;
            }

            try {
                const token = await refreshAccessToken();
                if (!token) {
                    localStorage.removeItem('skulify_has_session');
                    setUser(null);
                    setIsLoading(false);
                    return;
                }
                const data = await api.get<{ user: User }>(endpoints.auth.profile);
                setUser(data.user);
            } catch {
                localStorage.removeItem('skulify_has_session');
                setUser(null);

            } finally {
                setIsLoading(false);
            }
        };

        restoreSession();
    }, []);


    const login = useCallback(async (credentials: LoginRequest) => {
        const data = await api.post<any>(endpoints.auth.login, credentials,
            { skipAuth: true }
        );

        if (data.pending_enrollment) {
            return {
                user: { role: 'parent' } as any,
                enrollmentStatus: {
                    status: data.status,
                    linked_students_count: 0,
                    has_enrollment_request: true,
                    enrollment_created_at: null
                }
            };
        }

        AccessToken.set(data.access_token);
        localStorage.setItem('skulify_has_session', '1');
        const userSchoolSlug = data.user?.school_slug || data.user?.school?.slug;
        if (userSchoolSlug) {
            localStorage.setItem('skulify_school_slug', userSchoolSlug);
            window.dispatchEvent(new CustomEvent('skulify:tenant-changed', { detail: { slug: userSchoolSlug } }));
        }
        setUser(data.user);

        // For parent users, check enrollment status
        let enrollmentStatus: EnrollmentStatus | undefined;
        if (data.user.role === 'parent') {
            try {
                enrollmentStatus = await api.get<EnrollmentStatus>(
                    '/auth/parent-enrollment-status/'
                );
            } catch (err) {
                // If enrollment status check fails, continue without it
                console.warn('Could not fetch enrollment status');
            }
        }

        return { user: data.user, enrollmentStatus };
    }, []);



    const logout = useCallback(async () => {
        try {
            await api.post(endpoints.auth.logout, {});
        } catch {

        } finally {
            AccessToken.clear();
            localStorage.removeItem('skulify_has_session');
            setUser(null);

        }

    }, []);

    const refreshUser = useCallback(async () => {
        const data = await api.get<{ user: User }>(endpoints.auth.profile);
        setUser(data.user);
    }, []);

    return (
        <AuthContext.Provider value={{ user, isAuthenticated: !!user, isLoading, login, logout, refreshUser, }}>{children}</AuthContext.Provider>);
}



export function useAuth(): AuthContextValue {
    const ctx = useContext(AuthContext);
    if (!ctx) throw new Error('useAuth must be used within <AuthProvider>');
    return ctx;
}

