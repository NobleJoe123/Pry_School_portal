import { useCallback, useState } from 'react';

/**
 * Persisted string Set in localStorage — used to remember which dashboard bands
 * a user has collapsed/expanded on mobile and desktop.
 */
export function usePersistedSet(storageKey: string, defaultValues: string[] = []) {
    const [items, setItems] = useState<Set<string>>(() => {
        try {
            const raw = localStorage.getItem(storageKey);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed)) {
                    return new Set(parsed.filter((v): v is string => typeof v === 'string'));
                }
            }
        } catch {
            // ignore storage errors
        }
        return new Set(defaultValues);
    });

    const toggle = useCallback(
        (key: string) => {
            setItems((prev) => {
                const next = new Set(prev);
                if (next.has(key)) next.delete(key);
                else next.add(key);
                try {
                    localStorage.setItem(storageKey, JSON.stringify([...next]));
                } catch {
                    // ignore storage errors
                }
                return next;
            });
        },
        [storageKey]
    );

    const has = useCallback((key: string) => items.has(key), [items]);

    return { items, has, toggle };
}
