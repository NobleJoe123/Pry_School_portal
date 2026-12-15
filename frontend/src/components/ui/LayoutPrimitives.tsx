import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUp, ChevronDown, SlidersHorizontal, ArrowRight, Sparkles } from 'lucide-react';

/**
 * Smooth animated counter with tabular-nums alignment.
 */
export function AnimatedNumber({
    value,
    prefix = '',
    suffix = '',
    duration = 700,
    className = '',
}: {
    value: number;
    prefix?: string;
    suffix?: string;
    duration?: number;
    className?: string;
}) {
    const [display, setDisplay] = useState(0);

    useEffect(() => {
        const target = Number.isFinite(value) ? value : 0;
        const start = performance.now();
        let raf = 0;
        const step = (now: number) => {
            const elapsed = Math.min(1, (now - start) / duration);
            const eased = 1 - Math.pow(1 - elapsed, 3);
            setDisplay(Math.round(target * eased));
            if (elapsed < 1) {
                raf = requestAnimationFrame(step);
            }
        };
        raf = requestAnimationFrame(step);
        return () => cancelAnimationFrame(raf);
    }, [value, duration]);

    return (
        <span className={`tabular-nums ${className}`}>
            {prefix}
            {display.toLocaleString()}
            {suffix}
        </span>
    );
}

/**
 * CollapsibleFilterBar – keeps dense tables & ledgers clean on mobile and desktop.
 */
export function CollapsibleFilterBar({
    title = 'Filters',
    activeCount = 0,
    defaultOpen = false,
    children,
    actions,
}: {
    title?: string;
    activeCount?: number;
    defaultOpen?: boolean;
    children: ReactNode;
    actions?: ReactNode;
}) {
    const [open, setOpen] = useState(defaultOpen);

    return (
        <div className="rounded-2xl bg-card border border-border p-3.5 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                    type="button"
                    onClick={() => setOpen(v => !v)}
                    className="inline-flex items-center gap-2 text-xs font-semibold text-foreground hover:text-primary transition-colors"
                >
                    <SlidersHorizontal size={14} className="text-primary" />
                    <span>{title}</span>
                    {activeCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-bold tabular-nums">
                            {activeCount}
                        </span>
                    )}
                    <ChevronDown size={14} className={`text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} />
                </button>
                {actions && <div className="flex items-center gap-2 flex-wrap">{actions}</div>}
            </div>
            {open && (
                <div className="mt-3 pt-3 border-t border-border flex flex-wrap items-center gap-3 animate-fade-down origin-top">
                    {children}
                </div>
            )}
        </div>
    );
}

export interface NeedsNowItem {
    id: string;
    title: string;
    meta: string;
    count?: number | string;
    severity: 'warning' | 'destructive' | 'primary' | 'success';
    to?: string;
    onClick?: () => void;
    actionLabel?: string;
}

/**
 * NeedsNowLane – priority operational attention queue for Admin & Teacher hubs.
 */
export function NeedsNowLane({
    heading = 'Needs Attention Now',
    items,
}: {
    heading?: string;
    items: NeedsNowItem[];
}) {
    if (!items.length) return null;

    const pillClass: Record<NeedsNowItem['severity'], string> = {
        warning: 'bg-warning/15 text-warning border-warning/30',
        destructive: 'bg-destructive/10 text-destructive border-destructive/30',
        primary: 'bg-primary/10 text-primary border-primary/30',
        success: 'bg-success/10 text-success border-success/30',
    };

    return (
        <div className="rounded-2xl bg-card border border-border p-4 sm:p-5">
            <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                    <Sparkles size={14} className="text-primary" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{heading}</h3>
                </div>
                <span className="text-[11px] font-semibold text-muted-foreground tabular-nums">
                    {items.length} item{items.length === 1 ? '' : 's'}
                </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
                {items.map((item) => {
                    const inner = (
                        <div className="group flex items-center justify-between gap-3 p-3.5 rounded-xl bg-background/60 border border-border hover:border-primary/40 hover-lift h-full">
                            <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                    <p className="text-sm font-semibold text-foreground truncate">{item.title}</p>
                                    {item.count !== undefined && (
                                        <span className={`px-1.5 py-0.5 rounded-md border text-[10px] font-bold tabular-nums shrink-0 ${pillClass[item.severity]}`}>
                                            {item.count}
                                        </span>
                                    )}
                                </div>
                                <p className="text-xs text-muted-foreground mt-0.5 truncate">{item.meta}</p>
                            </div>
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary shrink-0">
                                {item.actionLabel || 'Review'}
                                <ArrowRight size={13} className="transition-transform duration-200 group-hover:translate-x-1" />
                            </span>
                        </div>
                    );

                    if (item.to) {
                        return (
                            <Link key={item.id} to={item.to} className="block">
                                {inner}
                            </Link>
                        );
                    }
                    return (
                        <button key={item.id} type="button" onClick={item.onClick} className="text-left w-full">
                            {inner}
                        </button>
                    );
                })}
            </div>
        </div>
    );
}

/**
 * CollapsibleBand – Persisted collapsible dashboard section to prevent mobile scroll fatigue.
 */
export function CollapsibleBand({
    title,
    subtitle,
    badge,
    collapsed,
    onToggle,
    children,
}: {
    title: string;
    subtitle?: string;
    badge?: ReactNode;
    collapsed: boolean;
    onToggle: () => void;
    children: ReactNode;
}) {
    return (
        <section className="space-y-3">
            <button
                type="button"
                onClick={onToggle}
                aria-expanded={!collapsed}
                className="w-full flex items-center justify-between gap-3 px-1 py-1 text-start group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 rounded-lg"
            >
                <div className="flex items-center gap-2 min-w-0">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground group-hover:text-foreground transition-colors truncate">
                        {title}
                    </h3>
                    {subtitle && (
                        <span className="hidden sm:inline text-xs text-muted-foreground/80 truncate">
                            · {subtitle}
                        </span>
                    )}
                    {badge}
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground group-hover:text-primary shrink-0">
                    <span className="hidden sm:inline">{collapsed ? 'Expand' : 'Collapse'}</span>
                    <ChevronDown
                        size={14}
                        className={`transition-transform duration-200 ${collapsed ? '-rotate-90' : 'rotate-0'}`}
                    />
                </span>
            </button>
            {!collapsed && <div className="animate-fade-in">{children}</div>}
        </section>
    );
}

/**
 * ScrollToTopFab – respects sticky mobile bottom bars and bottom-end menu FAB.
 */
export function ScrollToTopFab({ containerSelector = 'main' }: { containerSelector?: string }) {
    const [visible, setVisible] = useState(false);

    useEffect(() => {
        const el = document.querySelector(containerSelector);
        if (!el) return;
        const onScroll = () => setVisible(el.scrollTop > 320);
        el.addEventListener('scroll', onScroll, { passive: true });
        return () => el.removeEventListener('scroll', onScroll);
    }, [containerSelector]);

    if (!visible) return null;

    return (
        <button
            type="button"
            aria-label="Scroll to top"
            onClick={() => document.querySelector(containerSelector)?.scrollTo({ top: 0, behavior: 'smooth' })}
            className="fixed bottom-32 lg:bottom-6 end-4 lg:end-6 z-30 w-10 h-10 rounded-full bg-card border border-border text-foreground hover:text-primary hover:border-primary/40 shadow-lg flex items-center justify-center btn-press animate-fade-up hover:-translate-y-0.5 transition-all print:hidden"
        >
            <ArrowUp size={16} />
        </button>
    );
}
