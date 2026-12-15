/**
 * Shared helper utilities for the school portal frontend.
 * Centralises common patterns to avoid duplication across pages.
 */

/**
 * Safely extracts a list from a DRF API response.
 * Handles paginated (`{ results: T[] }`) and plain array responses.
 */
export function getList<T>(res: any): T[] {
    if (!res) return [];
    if (Array.isArray(res)) return res as T[];
    if (res.results && Array.isArray(res.results)) return res.results as T[];
    return [];
}

import { api, endpoints } from './api';

export interface GradingScaleItem {
    grade: string;
    min_score: number;
    max_score: number;
    remark: string;
    color?: string;
}

const DEFAULT_GRADING_SCALE: GradingScaleItem[] = [
    { grade: 'A', min_score: 75, max_score: 100, remark: 'Excellent', color: '#16a34a' },
    { grade: 'B', min_score: 65, max_score: 74, remark: 'Good', color: '#2563eb' },
    { grade: 'C', min_score: 55, max_score: 64, remark: 'Credit', color: '#7c3aed' },
    { grade: 'D', min_score: 45, max_score: 54, remark: 'Pass', color: '#d97706' },
    { grade: 'F', min_score: 0, max_score: 44, remark: 'Fail', color: '#dc2626' },
];

let _activeGradingScale: GradingScaleItem[] = DEFAULT_GRADING_SCALE;

export function setGradingScale(scale: GradingScaleItem[]) {
    if (Array.isArray(scale) && scale.length > 0) {
        _activeGradingScale = [...scale].sort((a, b) => b.min_score - a.min_score);
    }
}

export function getGradingScale(): GradingScaleItem[] {
    return _activeGradingScale;
}

export async function fetchGradingScale(): Promise<GradingScaleItem[]> {
    try {
        const res = await api.get<{ scale?: GradingScaleItem[] }>(endpoints.academics.gradingScale, { skipAuth: true });
        if (res?.scale && Array.isArray(res.scale) && res.scale.length > 0) {
            setGradingScale(res.scale);
        }
    } catch {
        // Keep unified fallback scale if network is unavailable
    }
    return _activeGradingScale;
}

/**
 * Unified grade calculator used across all portal pages.
 * Synced with backend UNIFIED_GRADING_SCALE:
 *   A: 75–100 (Excellent)
 *   B: 65–74  (Good)
 *   C: 55–64  (Credit)
 *   D: 45–54  (Pass)
 *   F: < 45   (Fail)
 */
export function calculateGrade(total: number): string {
    for (const item of _activeGradingScale) {
        if (total >= item.min_score) return item.grade;
    }
    return _activeGradingScale[_activeGradingScale.length - 1]?.grade || 'F';
}

/**
 * Returns a textual remark corresponding to a numeric score.
 * Aligned with the unified portal grading scale.
 */
export function getGradeRemark(score: number): string {
    for (const item of _activeGradingScale) {
        if (score >= item.min_score) return item.remark;
    }
    return _activeGradingScale[_activeGradingScale.length - 1]?.remark || 'Fail';
}

/**
 * Returns Tailwind CSS classes for a given grade letter.
 */
export function getGradeColor(grade: string): string {
    switch (grade) {
        case 'A': return 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20';
        case 'B': return 'text-sky-400 bg-sky-500/10 border-sky-500/20';
        case 'C': return 'text-indigo-400 bg-indigo-500/10 border-indigo-500/20';
        case 'D': return 'text-amber-400 bg-amber-500/10 border-amber-500/20';
        default:  return 'text-rose-400 bg-rose-500/10 border-rose-500/20';
    }
}
