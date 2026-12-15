import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

export type ThemeMode = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';
export type DensityMode = 'compact' | 'default' | 'relaxed';

interface ThemeContextValue {
    theme: ThemeMode;
    resolvedTheme: ResolvedTheme;
    isDark: boolean;
    density: DensityMode;
    setTheme: (theme: ThemeMode) => void;
    toggleTheme: () => void;
    setDensity: (density: DensityMode) => void;
}

const THEME_STORAGE_KEY = 'skulify_theme';
const DENSITY_STORAGE_KEY = 'skulify_density';

const ThemeContext = createContext<ThemeContextValue | null>(null);

function getSystemTheme(): ResolvedTheme {
    if (typeof window === 'undefined' || !window.matchMedia) return 'dark';
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function parseTheme(raw: string | null): ThemeMode {
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
    if (raw === 'slate') return 'dark';
    return 'system';
}

function parseDensity(raw: string | null): DensityMode {
    if (raw === 'compact' || raw === 'default' || raw === 'relaxed') return raw;
    return 'default';
}

function readInitialTheme(): ThemeMode {
    try {
        const direct = localStorage.getItem(THEME_STORAGE_KEY);
        if (direct) return parseTheme(direct);
    } catch {
        // ignore storage errors
    }
    return 'system';
}

function readInitialDensity(): DensityMode {
    try {
        return parseDensity(localStorage.getItem(DENSITY_STORAGE_KEY));
    } catch {
        return 'default';
    }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
    const [theme, setThemeState] = useState<ThemeMode>(readInitialTheme);
    const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(getSystemTheme);
    const [density, setDensityState] = useState<DensityMode>(readInitialDensity);

    const resolvedTheme: ResolvedTheme = theme === 'system' ? systemTheme : theme;

    // Track OS prefers-color-scheme changes live
    useEffect(() => {
        if (typeof window === 'undefined' || !window.matchMedia) return;
        const mq = window.matchMedia('(prefers-color-scheme: dark)');
        const onChange = (e: MediaQueryListEvent) => setSystemTheme(e.matches ? 'dark' : 'light');
        mq.addEventListener('change', onChange);
        return () => mq.removeEventListener('change', onChange);
    }, []);

    // Sync theme & density across open tabs via storage event
    useEffect(() => {
        const onStorage = (e: StorageEvent) => {
            if (e.key === THEME_STORAGE_KEY) {
                setThemeState(parseTheme(e.newValue));
            } else if (e.key === DENSITY_STORAGE_KEY) {
                setDensityState(parseDensity(e.newValue));
            }
        };
        window.addEventListener('storage', onStorage);
        return () => window.removeEventListener('storage', onStorage);
    }, []);

    // Apply root class, color-scheme, density, and mobile theme-color meta
    useEffect(() => {
        const root = document.documentElement;
        root.dataset.theme = resolvedTheme;
        root.dataset.themeMode = theme;
        root.dataset.density = density;
        root.style.colorScheme = resolvedTheme;

        root.classList.remove('light', 'dark', 'density-compact', 'density-default', 'density-relaxed');
        root.classList.add(resolvedTheme, `density-${density}`);

        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta) {
            meta.setAttribute('content', resolvedTheme === 'light' ? '#f4f7fb' : '#090f1a');
        }

        try {
            localStorage.setItem(THEME_STORAGE_KEY, theme);
            localStorage.setItem(DENSITY_STORAGE_KEY, density);
        } catch {
            // ignore storage errors
        }
    }, [theme, resolvedTheme, density]);

    const setTheme = useCallback((next: ThemeMode) => setThemeState(next), []);
    const toggleTheme = useCallback(() => {
        setThemeState((prev) => {
            const current = prev === 'system' ? getSystemTheme() : prev;
            return current === 'light' ? 'dark' : 'light';
        });
    }, []);
    const setDensity = useCallback((next: DensityMode) => setDensityState(next), []);

    return (
        <ThemeContext.Provider
            value={{
                theme,
                resolvedTheme,
                isDark: resolvedTheme === 'dark',
                density,
                setTheme,
                toggleTheme,
                setDensity,
            }}
        >
            {children}
        </ThemeContext.Provider>
    );
}

export function useTheme(): ThemeContextValue {
    const ctx = useContext(ThemeContext);
    if (!ctx) throw new Error('useTheme must be used within a ThemeProvider');
    return ctx;
}
