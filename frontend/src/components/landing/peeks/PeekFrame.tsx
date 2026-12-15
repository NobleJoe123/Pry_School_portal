import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

export interface PeekFrameProps {
    /** Unique identifier emitted in `landing:peek_cycle` analytics events */
    peekId: string;
    /** Accessible description for screen readers (`role="img"`) */
    ariaLabel: string;
    /** Render prop receiving whether the frame is actively playing in viewport */
    children: (ctx: { active: boolean; onCycleComplete: (cycle: number) => void }) => ReactNode;
    /** Curated static snapshot rendered when `prefers-reduced-motion: reduce` is enabled */
    staticAlt: ReactNode;
    className?: string;
}

/**
 * PeekFrame — Viewport, Reduced-Motion & Telemetry Gate for scripted live demos.
 *
 * - Uses `IntersectionObserver` (`threshold: 0.25`) so a demo only plays while
 *   scrolled into view and resets when off-screen.
 * - Swaps to `staticAlt` when `prefers-reduced-motion: reduce` is enabled.
 * - Dispatches `landing:peek_cycle` CustomEvent on each completed loop for GA4 tracking.
 * - Wraps scenes in `pointer-events-none select-none` with `role="img"` + `aria-label`.
 */
export default function PeekFrame({
    peekId,
    ariaLabel,
    children,
    staticAlt,
    className = '',
}: PeekFrameProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const [inView, setInView] = useState(false);
    const [reducedMotion, setReducedMotion] = useState(() => {
        if (typeof window === 'undefined' || !window.matchMedia) return false;
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    });

    useEffect(() => {
        if (typeof window === 'undefined' || !window.matchMedia) return;
        const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
        const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
        mq.addEventListener('change', onChange);
        return () => mq.removeEventListener('change', onChange);
    }, []);

    useEffect(() => {
        if (reducedMotion) return;
        const el = containerRef.current;
        if (!el || typeof IntersectionObserver === 'undefined') return;

        const observer = new IntersectionObserver(
            (entries) => {
                const entry = entries[0];
                setInView(Boolean(entry?.isIntersecting && entry.intersectionRatio >= 0.25));
            },
            { threshold: [0, 0.25, 0.5] }
        );

        observer.observe(el);
        return () => observer.disconnect();
    }, [reducedMotion]);

    const handleCycleComplete = useCallback(
        (cycle: number) => {
            if (typeof window === 'undefined') return;
            window.dispatchEvent(
                new CustomEvent('landing:peek_cycle', {
                    detail: { peekId, cycle, timestamp: Date.now() },
                })
            );
        },
        [peekId]
    );

    return (
        <div
            ref={containerRef}
            role="img"
            aria-label={ariaLabel}
            className={`relative pointer-events-none select-none ${className}`}
        >
            {reducedMotion
                ? staticAlt
                : children({ active: inView, onCycleComplete: handleCycleComplete })}
        </div>
    );
}
