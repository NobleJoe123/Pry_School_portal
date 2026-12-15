import type { ReactNode } from 'react';

export function PeekChrome({
    title,
    badge,
    children,
    compact = false,
}: {
    title: string;
    badge?: string;
    children: ReactNode;
    compact?: boolean;
}) {
    return (
        <div className="relative rounded-2xl bg-card border border-border shadow-lg overflow-hidden">
            <div className={`flex items-center justify-between gap-2 border-b border-border bg-muted/45 ${compact ? 'px-3 py-2' : 'px-4 py-2.5'}`}>
                <div className="flex items-center gap-1.5 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-destructive/75 shrink-0" />
                    <span className="w-2 h-2 rounded-full bg-warning/80 shrink-0" />
                    <span className="w-2 h-2 rounded-full bg-success/80 shrink-0" />
                    <span className="ml-1.5 text-[11px] font-semibold text-muted-foreground truncate">
                        {title}
                    </span>
                </div>
                {badge && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-bold uppercase tracking-wider shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-success animate-pulse" />
                        {badge}
                    </span>
                )}
            </div>
            <div className={`relative ${compact ? 'p-3.5' : 'p-4 sm:p-5'}`}>
                {children}
            </div>
        </div>
    );
}

export function PeekCard({
    children,
    highlight = false,
    className = '',
}: {
    children: ReactNode;
    highlight?: boolean;
    className?: string;
}) {
    return (
        <div
            className={`rounded-xl border p-3 transition-all duration-300 ${
                highlight
                    ? 'bg-primary/[0.06] border-primary/40 shadow-sm'
                    : 'bg-background border-border'
            } ${className}`}
        >
            {children}
        </div>
    );
}

export function Chip({
    children,
    tone = 'muted',
}: {
    children: ReactNode;
    tone?: 'primary' | 'success' | 'warning' | 'destructive' | 'muted';
}) {
    const styles = {
        primary: 'bg-primary/15 text-primary border-primary/30',
        success: 'bg-success/15 text-success border-success/30',
        warning: 'bg-warning/15 text-warning border-warning/30',
        destructive: 'bg-destructive/15 text-destructive border-destructive/30',
        muted: 'bg-muted text-muted-foreground border-border',
    }[tone];

    return (
        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold transition-all duration-300 ${styles}`}>
            {children}
        </span>
    );
}

/**
 * FingerCursor — Theme-aware pointer icon cursor driven by declarative (x%, y%) coordinates.
 * Adapts automatically to Light/Dark modes and tenant brand `--primary` / `--card` tokens.
 */
export function FingerCursor({
    x,
    y,
    tapping = false,
    visible = true,
}: {
    x: number;
    y: number;
    tapping?: boolean;
    visible?: boolean;
}) {
    return (
        <div
            aria-hidden="true"
            className="absolute z-30 pointer-events-none"
            style={{
                left: `${x}%`,
                top: `${y}%`,
                opacity: visible ? 1 : 0,
                transform: 'translate(-4px, -3px)',
                transition: 'left 480ms cubic-bezier(0.22, 1, 0.36, 1), top 480ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease',
            }}
        >
            {/* Theme-aware click ripple at pointer tip */}
            <span
                className={`absolute -left-2 -top-2 w-6 h-6 rounded-full bg-primary/35 ring-2 ring-primary/50 transition-all duration-300 ${
                    tapping ? 'scale-150 opacity-0' : 'scale-50 opacity-0'
                }`}
            />
            {/* Theme-aware pointer icon */}
            <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                className={`drop-shadow-[0_4px_10px_hsl(var(--primary)/0.45)] transition-transform duration-150 origin-top-left ${
                    tapping ? 'scale-90 -rotate-6' : 'scale-100 rotate-0'
                }`}
            >
                <path
                    d="M4.5 3.5L19.5 11.2L12.6 13.4L9.8 20.2L4.5 3.5Z"
                    fill="hsl(var(--primary))"
                    stroke="hsl(var(--card))"
                    strokeWidth="2"
                    strokeLinejoin="round"
                />
            </svg>
        </div>
    );
}
