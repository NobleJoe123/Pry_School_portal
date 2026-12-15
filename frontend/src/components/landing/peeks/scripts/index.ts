import type { PeekKeyframe } from '../usePeekTimeline';

/* -------------------------------------------------------------------------- */
/* 1. Admin Enrolment Approval & Temporary Credentials                        */
/* -------------------------------------------------------------------------- */
export interface AdminEnrolmentState extends Record<string, unknown> {
    stage: 'review' | 'exam_passed' | 'approving' | 'approved' | 'emailed';
    cursorX: number;
    cursorY: number;
    tapping: boolean;
    showCursor: boolean;
    tempUser: string;
    toast: string | null;
}

export const ADMIN_ENROLMENT_INITIAL: AdminEnrolmentState = {
    stage: 'review',
    cursorX: 28,
    cursorY: 36,
    tapping: false,
    showCursor: true,
    tempUser: '',
    toast: null,
};

export const ADMIN_ENROLMENT_STATIC: AdminEnrolmentState = {
    stage: 'emailed',
    cursorX: 78,
    cursorY: 82,
    tapping: false,
    showCursor: false,
    tempUser: 'adaeze.okafor26',
    toast: 'Temp credentials emailed to parent@example.com',
};

export const ADMIN_ENROLMENT_SCRIPT: { loopMs: number; keyframes: PeekKeyframe<AdminEnrolmentState>[] } = {
    loopMs: 7200,
    keyframes: [
        { at: 650, state: { cursorX: 72, cursorY: 44 } },
        { at: 1200, state: { tapping: true } },
        { at: 1450, state: { tapping: false, stage: 'exam_passed' } },
        { at: 2300, state: { cursorX: 76, cursorY: 82 } },
        { at: 2850, state: { tapping: true } },
        { at: 3100, state: { tapping: false, stage: 'approving' } },
        { at: 4000, state: { stage: 'approved', tempUser: 'adaeze.okafor26', showCursor: false } },
        { at: 5000, state: { stage: 'emailed', toast: 'Temp credentials emailed to parent@example.com' } },
    ],
};

/* -------------------------------------------------------------------------- */
/* 2. Teacher Daily Roll Call & Lock                                          */
/* -------------------------------------------------------------------------- */
export type RollStatus = 'pending' | 'present' | 'late';

export interface TeacherRollCallState extends Record<string, unknown> {
    p1: RollStatus;
    p2: RollStatus;
    p3: RollStatus;
    p4: RollStatus;
    locked: boolean;
    cursorX: number;
    cursorY: number;
    tapping: boolean;
    showCursor: boolean;
}

export const TEACHER_ROLLCALL_INITIAL: TeacherRollCallState = {
    p1: 'present',
    p2: 'pending',
    p3: 'pending',
    p4: 'pending',
    locked: false,
    cursorX: 78,
    cursorY: 42,
    tapping: false,
    showCursor: true,
};

export const TEACHER_ROLLCALL_STATIC: TeacherRollCallState = {
    p1: 'present',
    p2: 'present',
    p3: 'late',
    p4: 'present',
    locked: true,
    cursorX: 76,
    cursorY: 86,
    tapping: false,
    showCursor: false,
};

export const TEACHER_ROLLCALL_SCRIPT: { loopMs: number; keyframes: PeekKeyframe<TeacherRollCallState>[] } = {
    loopMs: 7000,
    keyframes: [
        { at: 550, state: { cursorX: 78, cursorY: 42, tapping: true } },
        { at: 800, state: { tapping: false, p2: 'present' } },
        { at: 1500, state: { cursorX: 86, cursorY: 57 } },
        { at: 1950, state: { tapping: true } },
        { at: 2200, state: { tapping: false, p3: 'late' } },
        { at: 2900, state: { cursorX: 78, cursorY: 71 } },
        { at: 3350, state: { tapping: true } },
        { at: 3600, state: { tapping: false, p4: 'present' } },
        { at: 4400, state: { cursorX: 76, cursorY: 87 } },
        { at: 4850, state: { tapping: true } },
        { at: 5150, state: { tapping: false, locked: true, showCursor: false } },
    ],
};

/* -------------------------------------------------------------------------- */
/* 3. Teacher CA / Exam Score Entry Grid (UNIFIED_GRADING_SCALE)              */
/* -------------------------------------------------------------------------- */
export interface TeacherScoresState extends Record<string, unknown> {
    mathCa: string;
    mathExam: string;
    engCa: string;
    engExam: string;
    activeField: 'none' | 'mathCa' | 'mathExam' | 'publish';
    published: boolean;
    cursorX: number;
    cursorY: number;
    tapping: boolean;
    showCursor: boolean;
}

export const TEACHER_SCORES_INITIAL: TeacherScoresState = {
    mathCa: '28',
    mathExam: '',
    engCa: '32',
    engExam: '46',
    activeField: 'none',
    published: false,
    cursorX: 46,
    cursorY: 40,
    tapping: false,
    showCursor: true,
};

export const TEACHER_SCORES_STATIC: TeacherScoresState = {
    mathCa: '36',
    mathExam: '52',
    engCa: '32',
    engExam: '46',
    activeField: 'none',
    published: true,
    cursorX: 76,
    cursorY: 86,
    tapping: false,
    showCursor: false,
};

export const TEACHER_SCORES_SCRIPT: { loopMs: number; keyframes: PeekKeyframe<TeacherScoresState>[] } = {
    loopMs: 7200,
    keyframes: [
        { at: 500, state: { cursorX: 46, cursorY: 40, tapping: true } },
        { at: 750, state: { tapping: false, activeField: 'mathCa', mathCa: '3' } },
        { at: 1100, state: { mathCa: '36' } },
        { at: 1800, state: { cursorX: 64, cursorY: 40 } },
        { at: 2200, state: { tapping: true } },
        { at: 2450, state: { tapping: false, activeField: 'mathExam', mathExam: '5' } },
        { at: 2850, state: { mathExam: '52' } },
        { at: 3800, state: { activeField: 'publish', cursorX: 77, cursorY: 86 } },
        { at: 4350, state: { tapping: true } },
        { at: 4650, state: { tapping: false, published: true, activeField: 'none', showCursor: false } },
    ],
};

/* -------------------------------------------------------------------------- */
/* 4. Parent Paystack Checkout & Webhook Receipt                              */
/* -------------------------------------------------------------------------- */
export interface ParentPaystackState extends Record<string, unknown> {
    stage: 'invoice' | 'modal' | 'verifying' | 'verified';
    cursorX: number;
    cursorY: number;
    tapping: boolean;
    showCursor: boolean;
}

export const PARENT_PAYSTACK_INITIAL: ParentPaystackState = {
    stage: 'invoice',
    cursorX: 74,
    cursorY: 82,
    tapping: false,
    showCursor: true,
};

export const PARENT_PAYSTACK_STATIC: ParentPaystackState = {
    stage: 'verified',
    cursorX: 74,
    cursorY: 82,
    tapping: false,
    showCursor: false,
};

export const PARENT_PAYSTACK_SCRIPT: { loopMs: number; keyframes: PeekKeyframe<ParentPaystackState>[] } = {
    loopMs: 7200,
    keyframes: [
        { at: 750, state: { tapping: true } },
        { at: 1050, state: { tapping: false, stage: 'modal', cursorX: 52, cursorY: 74 } },
        { at: 2300, state: { tapping: true } },
        { at: 2600, state: { tapping: false, stage: 'verifying', showCursor: false } },
        { at: 4200, state: { stage: 'verified' } },
    ],
};

/* -------------------------------------------------------------------------- */
/* 5. Pupil Unified A4 Report Card Sheet                                      */
/* -------------------------------------------------------------------------- */
export interface PupilReportState extends Record<string, unknown> {
    revealedRows: number;
    showSummary: boolean;
    signed: boolean;
    cursorX: number;
    cursorY: number;
    tapping: boolean;
    showCursor: boolean;
}

export const PUPIL_REPORT_INITIAL: PupilReportState = {
    revealedRows: 1,
    showSummary: false,
    signed: false,
    cursorX: 78,
    cursorY: 85,
    tapping: false,
    showCursor: false,
};

export const PUPIL_REPORT_STATIC: PupilReportState = {
    revealedRows: 4,
    showSummary: true,
    signed: true,
    cursorX: 78,
    cursorY: 85,
    tapping: false,
    showCursor: false,
};

export const PUPIL_REPORT_SCRIPT: { loopMs: number; keyframes: PeekKeyframe<PupilReportState>[] } = {
    loopMs: 6800,
    keyframes: [
        { at: 650, state: { revealedRows: 2 } },
        { at: 1300, state: { revealedRows: 3 } },
        { at: 1950, state: { revealedRows: 4 } },
        { at: 2800, state: { showSummary: true, showCursor: true, cursorX: 78, cursorY: 85 } },
        { at: 3650, state: { tapping: true } },
        { at: 3950, state: { tapping: false, signed: true, showCursor: false } },
    ],
};
