import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import {
    MiniAdmissionExamPeek,
    MiniGradingPeek,
    MiniPaystackPeek,
    MiniRbacPeek,
    MiniReportCardPeek,
    MiniRollCallPeek,
} from './mini/MiniPeeks';

interface CarouselSlide {
    id: string;
    tag: string;
    title: string;
    caption: string;
    render: () => ReactNode;
}

const SLIDES: CarouselSlide[] = [
    {
        id: 'rollcall',
        tag: 'Attendance',
        title: '90-Second Daily Roll Call',
        caption: 'Tap Present, Late, or Absent and lock the morning register in seconds.',
        render: () => <MiniRollCallPeek />,
    },
    {
        id: 'grading',
        tag: 'Academics',
        title: 'Unified CA & Exam Grading',
        caption: 'Backend UNIFIED_GRADING_SCALE keeps teachers, parents, and reports 100% consistent.',
        render: () => <MiniGradingPeek />,
    },
    {
        id: 'paystack',
        tag: 'Finance',
        title: 'Resilient Paystack Webhooks',
        caption: 'HMAC-SHA512 server verification guarantees zero dropped tuition payments.',
        render: () => <MiniPaystackPeek />,
    },
    {
        id: 'exam',
        tag: 'Admissions',
        title: '1-Week Auto Exam Scheduling',
        caption: 'New applicants get an automatic +7 day exam date, hall assignment, and email pass.',
        render: () => <MiniAdmissionExamPeek />,
    },
    {
        id: 'report',
        tag: 'Reporting',
        title: 'A4 Print-Ready Report Cards',
        caption: 'Dedicated print stylesheets deliver crisp A4 sheets free of dark-mode or glass artifacts.',
        render: () => <MiniReportCardPeek />,
    },
    {
        id: 'rbac',
        tag: 'Security',
        title: 'Tenant-Scoped Dynamic RBAC',
        caption: 'Strict school_id isolation and role permissions across Admin, Teacher, Parent, and Pupil.',
        render: () => <MiniRbacPeek />,
    },
];

const AUTO_ADVANCE_MS = 6000;

/**
 * Interactive Feature Carousel (Layer 1)
 * - Auto-advances every 6000ms
 * - Pauses on hover/focus and when prefers-reduced-motion: reduce is active
 * - Supports touch swipe, prev/next arrows, and pill dot navigation
 */
export default function FeatureCarouselSection() {
    const [activeIndex, setActiveIndex] = useState(0);
    const [paused, setPaused] = useState(false);
    const [reducedMotion, setReducedMotion] = useState(() => {
        if (typeof window === 'undefined' || !window.matchMedia) return false;
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    });
    const touchStartX = useRef<number | null>(null);

    useEffect(() => {
        if (typeof window === 'undefined' || !window.matchMedia) return;
        const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
        const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
        mq.addEventListener('change', onChange);
        return () => mq.removeEventListener('change', onChange);
    }, []);

    const next = useCallback(() => {
        setActiveIndex((prev) => (prev + 1) % SLIDES.length);
    }, []);

    const prev = useCallback(() => {
        setActiveIndex((prev) => (prev - 1 + SLIDES.length) % SLIDES.length);
    }, []);

    useEffect(() => {
        if (paused || reducedMotion) return;
        const timer = window.setInterval(next, AUTO_ADVANCE_MS);
        return () => window.clearInterval(timer);
    }, [paused, reducedMotion, next]);

    // Show 3 slides at a time on lg+, 1 active slide on mobile
    const visibleIndices = [
        activeIndex,
        (activeIndex + 1) % SLIDES.length,
        (activeIndex + 2) % SLIDES.length,
    ];

    return (
        <div
            className="space-y-6"
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            onFocusCapture={() => setPaused(true)}
            onBlurCapture={() => setPaused(false)}
            onTouchStart={(e) => {
                touchStartX.current = e.touches[0]?.clientX ?? null;
            }}
            onTouchEnd={(e) => {
                if (touchStartX.current === null) return;
                const delta = (e.changedTouches[0]?.clientX ?? 0) - touchStartX.current;
                if (delta < -40) next();
                if (delta > 40) prev();
                touchStartX.current = null;
            }}
        >
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="space-y-2">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-bold uppercase tracking-wider animate-pulse-glow">
                        <Sparkles className="w-3.5 h-3.5" />
                        Live Feature Reels
                    </span>
                    <h3 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
                        Every daily workflow, animated in real time
                    </h3>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                    <button
                        type="button"
                        onClick={prev}
                        aria-label="Previous feature reel"
                        className="p-2.5 rounded-xl bg-card border border-border text-foreground hover:border-primary/50 hover:text-primary transition-colors cursor-pointer"
                    >
                        <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                        type="button"
                        onClick={next}
                        aria-label="Next feature reel"
                        className="p-2.5 rounded-xl bg-card border border-border text-foreground hover:border-primary/50 hover:text-primary transition-colors cursor-pointer"
                    >
                        <ChevronRight className="w-4 h-4" />
                    </button>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                {visibleIndices.map((idx, slot) => {
                    const slide = SLIDES[idx];
                    return (
                        <div
                            key={`${slide.id}-${slot}`}
                            className={`rounded-2xl bg-card/60 border border-border p-4 flex flex-col justify-between gap-4 transition-all duration-300 hover:border-primary/35 ${
                                slot > 0 ? 'hidden lg:flex' : 'flex'
                            }`}
                        >
                            <div>{slide.render()}</div>
                            <div className="space-y-1 px-1">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-primary">
                                    {slide.tag}
                                </span>
                                <h4 className="text-sm font-bold text-foreground">{slide.title}</h4>
                                <p className="text-xs text-muted-foreground leading-relaxed">
                                    {slide.caption}
                                </p>
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* Slide Indicator Dots */}
            <div className="flex items-center justify-center gap-2 pt-1">
                {SLIDES.map((s, idx) => {
                    const isCurrent = idx === activeIndex;
                    return (
                        <button
                            key={s.id}
                            type="button"
                            onClick={() => setActiveIndex(idx)}
                            aria-label={`Show ${s.title}`}
                            aria-current={isCurrent ? 'true' : undefined}
                            className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                                isCurrent
                                    ? 'w-7 bg-primary'
                                    : 'w-2 bg-muted-foreground/30 hover:bg-muted-foreground/60'
                            }`}
                        />
                    );
                })}
            </div>
        </div>
    );
}
