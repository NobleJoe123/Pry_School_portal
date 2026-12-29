import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import { api } from '../utils/api';

export interface TenantBranding {
    schoolId: string | null;
    slug: string;
    name: string;
    shortName: string;
    motto: string;
    platformName: string;
    logoUrl: string | null;
    spinnerLogoUrl: string | null;
    heroImageUrl: string | null;
    heroTitle: string;
    heroHighlight: string;
    heroSubtitle: string;
    primaryColor: string;
    accentColor: string;
    brandAccentKey: string;
    contactEmail: string;
    contactPhone: string;
    address: string;
    examHallDefault: string;
    examTimeDefault: string;
    enabledModules: string[];
}

const DEFAULT_TENANT: TenantBranding = {
    schoolId: null,
    slug: 'skulify',
    name: 'Academic Portal',
    shortName: 'Skulify',
    motto: 'Excellence, Discipline & Discovery',
    platformName: 'Skulify Academic Portal',
    logoUrl: null,
    spinnerLogoUrl: null,
    heroImageUrl: null,
    heroTitle: 'Where curious learners',
    heroHighlight: 'thrive together.',
    heroSubtitle: 'A unified academic workspace connecting Administrators, Teachers, Parents, and Pupils for attendance, continuous assessment, fee billing, and transparent reporting.',
    primaryColor: '#2563eb',
    accentColor: '#10b981',
    brandAccentKey: 'royal-emerald',
    contactEmail: 'admissions@skulify.edu.ng',
    contactPhone: '+234 800 SKULIFY',
    address: 'Plot 14, Education Way, Enugu, Nigeria',
    examHallDefault: 'Main Examination Hall (Block A)',
    examTimeDefault: '09:00 AM',
    enabledModules: ['academics', 'attendance', 'finance', 'payroll', 'materials', 'tickets', 'enrollment'],
};

interface TenantContextValue {
    tenant: TenantBranding;
    loading: boolean;
    isOnline: boolean;
    outboxCount: number;
    refreshTenant: () => Promise<void>;
    queueOutboxCount: (count: number) => void;
}

const TenantContext = createContext<TenantContextValue | null>(null);

function hexToHslTriplet(hex: string): string | null {
    const clean = (hex || '').replace('#', '').trim();
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    let h = 0;
    let s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
        else if (max === g) h = (b - r) / d + 2;
        else h = (r - g) / d + 4;
        h /= 6;
    }
    return `${Math.round(h * 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

function getContrastForegroundHsl(hex: string): string {
    const clean = (hex || '').replace('#', '').trim();
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return '210 40% 98%';
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    // Relative luminance (WCAG)
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return lum > 0.62 ? '222 47% 11%' : '210 40% 98%';
}

export function TenantProvider({ children }: { children: ReactNode }) {
    const [tenant, setTenant] = useState<TenantBranding>(DEFAULT_TENANT);
    const [loading, setLoading] = useState(false);
    const [isOnline, setIsOnline] = useState<boolean>(() =>
        typeof navigator !== 'undefined' ? navigator.onLine : true
    );
    const [outboxCount, setOutboxCount] = useState<number>(() => {
        try {
            const raw = localStorage.getItem('skulify_offline_outbox');
            const parsed = raw ? JSON.parse(raw) : [];
            return Array.isArray(parsed) ? parsed.length : 0;
        } catch {
            return 0;
        }
    });

    const refreshTenant = useCallback(async () => {
        setLoading(true);
        try {
            const urlSlug = new URLSearchParams(window.location.search).get('school');
            if (urlSlug) localStorage.setItem('skulify_school_slug', urlSlug);
            const slug = urlSlug || localStorage.getItem('skulify_school_slug');
            const query = slug ? `?school=${encodeURIComponent(slug)}` : '';
            const raw = await api.get<Record<string, any>>(`/tenant/config/${query}`, { skipAuth: true });
            if (raw && raw.name) {
                const mapped: Partial<TenantBranding> = {
                    schoolId: raw.school_id ?? raw.schoolId ?? null,
                    slug: raw.slug ?? 'anyi',
                    name: raw.name,
                    shortName: raw.short_name ?? raw.shortName ?? raw.name,
                    motto: raw.motto ?? DEFAULT_TENANT.motto,
                    platformName: raw.platform_name ?? raw.platformName ?? DEFAULT_TENANT.platformName,
                    logoUrl: raw.logo_url ?? raw.logoUrl ?? null,
                    spinnerLogoUrl: raw.spinner_logo_url ?? raw.spinnerLogoUrl ?? null,
                    heroImageUrl: raw.hero_image_url ?? raw.heroImageUrl ?? null,
                    heroTitle: raw.hero_title ?? raw.heroTitle ?? DEFAULT_TENANT.heroTitle,
                    heroHighlight: raw.hero_highlight ?? raw.heroHighlight ?? DEFAULT_TENANT.heroHighlight,
                    heroSubtitle: raw.hero_subtitle ?? raw.heroSubtitle ?? DEFAULT_TENANT.heroSubtitle,
                    primaryColor: raw.primary_color ?? raw.primaryColor ?? DEFAULT_TENANT.primaryColor,
                    accentColor: raw.accent_color ?? raw.accentColor ?? DEFAULT_TENANT.accentColor,
                    brandAccentKey: raw.brand_accent_key ?? raw.brandAccentKey ?? DEFAULT_TENANT.brandAccentKey,
                    contactEmail: raw.contact_email ?? raw.contactEmail ?? DEFAULT_TENANT.contactEmail,
                    contactPhone: raw.contact_phone ?? raw.contactPhone ?? DEFAULT_TENANT.contactPhone,
                    address: raw.address ?? DEFAULT_TENANT.address,
                    examHallDefault: raw.exam_hall_default ?? raw.examHallDefault ?? DEFAULT_TENANT.examHallDefault,
                    examTimeDefault: raw.exam_time_default ?? raw.examTimeDefault ?? DEFAULT_TENANT.examTimeDefault,
                    enabledModules: raw.enabled_modules ?? raw.enabledModules ?? DEFAULT_TENANT.enabledModules,
                };
                setTenant(prev => ({ ...prev, ...mapped }));
                if (mapped.slug) localStorage.setItem('skulify_school_slug', mapped.slug);
            }
        } catch {
            // Keep clean Skulify default config in single-tenant / offline mode
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        refreshTenant();
        const onTenantChanged = () => {
            refreshTenant();
        };
        window.addEventListener('skulify:tenant-changed', onTenantChanged);
        return () => {
            window.removeEventListener('skulify:tenant-changed', onTenantChanged);
        };
    }, [refreshTenant]);

    useEffect(() => {
        const onOnline = () => setIsOnline(true);
        const onOffline = () => setIsOnline(false);
        window.addEventListener('online', onOnline);
        window.addEventListener('offline', onOffline);
        return () => {
            window.removeEventListener('online', onOnline);
            window.removeEventListener('offline', onOffline);
        };
    }, []);

    useEffect(() => {
        const root = document.documentElement;
        root.dataset.brandAccent = tenant.brandAccentKey;
        root.style.setProperty('--brand-primary', tenant.primaryColor);
        root.style.setProperty('--brand-accent', tenant.accentColor);
        const primaryHsl = hexToHslTriplet(tenant.primaryColor);
        const accentHsl = hexToHslTriplet(tenant.accentColor);
        if (primaryHsl) {
            root.style.setProperty('--primary', primaryHsl);
            root.style.setProperty('--ring', primaryHsl);
            root.style.setProperty('--primary-foreground', getContrastForegroundHsl(tenant.primaryColor));
        }
        if (accentHsl) {
            root.style.setProperty('--success', accentHsl);
            root.style.setProperty('--success-foreground', getContrastForegroundHsl(tenant.accentColor));
        }
        const cleanName = tenant.name && !/anyi\s+primary/i.test(tenant.name) ? tenant.name : '';
        document.title = cleanName ? `${cleanName} · Skulify` : 'Skulify';
    }, [tenant]);

    const queueOutboxCount = useCallback((count: number) => {
        setOutboxCount(Math.max(0, count));
    }, []);

    return (
        <TenantContext.Provider
            value={{
                tenant,
                loading,
                isOnline,
                outboxCount,
                refreshTenant,
                queueOutboxCount,
            }}
        >
            {children}
        </TenantContext.Provider>
    );
}

export function useTenant(): TenantContextValue {
    const ctx = useContext(TenantContext);
    if (!ctx) throw new Error('useTenant must be used within a TenantProvider');
    return ctx;
}
