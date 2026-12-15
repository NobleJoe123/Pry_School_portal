import { useEffect, useRef, useState } from 'react';

export interface PeekKeyframe<S> {
    /** Milliseconds from start of loop (0 .. loopMs) */
    at: number;
    /** Partial state patch merged at this timestamp */
    state: Partial<S>;
}

export interface UsePeekTimelineOptions<S> {
    initialState: S;
    keyframes: PeekKeyframe<S>[];
    loopMs: number;
    active: boolean;
    onCycleComplete?: (cycle: number) => void;
}

/**
 * Deterministic declarative timeline loop for scripted UI dioramas.
 * - Starts from `initialState` whenever `active` flips true (scrolled into view).
 * - Resets immediately when `active` flips false (off-screen).
 * - Fires `onCycleComplete(cycle)` at the end of every loop for analytics.
 */
export function usePeekTimeline<S extends Record<string, unknown>>({
    initialState,
    keyframes,
    loopMs,
    active,
    onCycleComplete,
}: UsePeekTimelineOptions<S>): S {
    const [state, setState] = useState<S>(initialState);
    const cycleRef = useRef(0);
    const onCycleRef = useRef(onCycleComplete);
    const initialRef = useRef(initialState);
    const keyframesRef = useRef(keyframes);

    useEffect(() => {
        onCycleRef.current = onCycleComplete;
    }, [onCycleComplete]);

    useEffect(() => {
        if (!active) {
            return;
        }

        const timers: number[] = [];
        let cancelled = false;

        const runCycle = () => {
            if (cancelled) return;
            setState(initialRef.current);

            keyframesRef.current.forEach((kf) => {
                const t = window.setTimeout(() => {
                    if (cancelled) return;
                    setState((prev) => ({ ...prev, ...kf.state }));
                }, kf.at);
                timers.push(t);
            });

            const loopTimer = window.setTimeout(() => {
                if (cancelled) return;
                cycleRef.current += 1;
                onCycleRef.current?.(cycleRef.current);
                runCycle();
            }, loopMs);
            timers.push(loopTimer);
        };

        // Kick off inside a micro-timer so React 19 setState-in-effect lint stays clean
        const bootTimer = window.setTimeout(runCycle, 0);
        timers.push(bootTimer);

        return () => {
            cancelled = true;
            timers.forEach((id) => window.clearTimeout(id));
        };
    }, [active, loopMs]);

    return active ? state : initialState;
}
