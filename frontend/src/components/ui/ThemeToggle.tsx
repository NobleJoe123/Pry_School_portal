import { useEffect, useRef, useState } from 'react';
import { Check, Monitor, Moon, Sun } from 'lucide-react';
import { useTheme, type ThemeMode } from '../../context/ThemeContext';

const OPTIONS: { id: ThemeMode; label: string; icon: typeof Sun }[] = [
    { id: 'light', label: 'Light', icon: Sun },
    { id: 'dark', label: 'Dark', icon: Moon },
    { id: 'system', label: 'System', icon: Monitor },
];

/**
 * ThemeToggle — 3-mode (Light / Dark / System) dropdown button.
 * Displays the opposite icon of the resolved theme (Sun in dark, Moon in light).
 */
export default function ThemeToggle({ align = 'end' }: { align?: 'start' | 'end' }) {
    const { theme, isDark, setTheme } = useTheme();
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;
        const onPointerDown = (e: MouseEvent | TouchEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) {
                setOpen(false);
            }
        };
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setOpen(false);
        };
        document.addEventListener('mousedown', onPointerDown);
        document.addEventListener('touchstart', onPointerDown, { passive: true });
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('mousedown', onPointerDown);
            document.removeEventListener('touchstart', onPointerDown);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [open]);

    return (
        <div className="relative" ref={ref}>
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                aria-label="Theme mode"
                aria-haspopup="menu"
                aria-expanded={open}
                title={`Theme: ${theme}`}
                className="btn-press p-2 rounded-xl bg-card border border-border text-muted-foreground hover:text-foreground hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 transition-colors"
            >
                {isDark ? <Sun size={16} /> : <Moon size={16} />}
            </button>

            {open && (
                <div
                    role="menu"
                    aria-label="Choose theme"
                    className={`absolute top-full mt-2 w-36 rounded-xl bg-popover text-popover-foreground border border-border shadow-xl p-1 z-50 animate-fade-down ${
                        align === 'end' ? 'end-0 origin-top-right' : 'start-0 origin-top-left'
                    }`}
                >
                    {OPTIONS.map((opt) => {
                        const Icon = opt.icon;
                        const selected = theme === opt.id;
                        return (
                            <button
                                key={opt.id}
                                type="button"
                                role="menuitemradio"
                                aria-checked={selected}
                                onClick={() => {
                                    setTheme(opt.id);
                                    setOpen(false);
                                }}
                                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                                    selected
                                        ? 'bg-primary/12 text-primary'
                                        : 'text-foreground hover:bg-muted'
                                }`}
                            >
                                <span className="inline-flex items-center gap-2">
                                    <Icon size={14} />
                                    <span>{opt.label}</span>
                                </span>
                                {selected && <Check size={13} className="text-primary shrink-0" />}
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
