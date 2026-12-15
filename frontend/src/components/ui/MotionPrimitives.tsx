import { useEffect, useRef, useState, type ReactNode } from 'react';

interface RevealOnScrollProps {
    children: ReactNode;
    delay?: number;
    direction?: 'up' | 'left' | 'right' | 'scale';
    className?: string;
}

/**
 * Scroll-triggered GPU reveal wrapper using IntersectionObserver.
 * Respects `prefers-reduced-motion` and reveals immediately if already visible.
 */
export function RevealOnScroll({
    children,
    delay = 0,
    direction = 'up',
    className = '',
}: RevealOnScrollProps) {
    const ref = useRef<HTMLDivElement>(null);
    const [visible, setVisible] = useState(() => {
        if (typeof window === 'undefined' || !('IntersectionObserver' in window)) return true;
        return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
    });

    useEffect(() => {
        if (visible) return;
        const node = ref.current;
        if (!node) return;

        const observer = new IntersectionObserver(
            (entries) => {
                if (entries.some((e) => e.isIntersecting)) {
                    setVisible(true);
                    observer.disconnect();
                }
            },
            { threshold: 0.08, rootMargin: '0px 0px -32px 0px' }
        );
        observer.observe(node);
        return () => observer.disconnect();
    }, [visible]);

    const hiddenTransform = {
        up: 'translate3d(0, 18px, 0)',
        left: 'translate3d(-18px, 0, 0)',
        right: 'translate3d(18px, 0, 0)',
        scale: 'scale(0.96)',
    }[direction];

    return (
        <div
            ref={ref}
            className={className}
            style={{
                opacity: visible ? 1 : 0,
                transform: visible ? 'translate3d(0, 0, 0) scale(1)' : hiddenTransform,
                transition: `opacity 520ms cubic-bezier(0.16, 1, 0.3, 1) ${delay}ms, transform 560ms cubic-bezier(0.16, 1, 0.3, 1) ${delay}ms`,
            }}
        >
            {children}
        </div>
    );
}

/**
 * Smoothly animates a bar width from 0% to `value`% after mount.
 */
export function AnimatedProgressBar({
    value,
    barClassName = 'bg-success',
    trackClassName = 'bg-muted',
    heightClass = 'h-2',
}: {
    value: number;
    barClassName?: string;
    trackClassName?: string;
    heightClass?: string;
}) {
    const [width, setWidth] = useState(0);
    const clamped = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));

    useEffect(() => {
        const id = requestAnimationFrame(() => setWidth(clamped));
        return () => cancelAnimationFrame(id);
    }, [clamped]);

    return (
        <div className={`${heightClass} ${trackClassName} rounded-full overflow-hidden`}>
            <div
                className={`h-full ${barClassName} rounded-full transition-all duration-700 ease-out`}
                style={{ width: `${width}%` }}
            />
        </div>
    );
}
