import { useState } from 'react';
import {
    Award,
    BookOpen,
    CheckCircle2,
    ClipboardCheck,
    CreditCard,
    FileCheck2,
    GraduationCap,
    Lock,
    Mail,
    Printer,
    ShieldCheck,
    UserCheck,
    type LucideIcon,
} from 'lucide-react';
import PeekFrame from './PeekFrame';
import { usePeekTimeline } from './usePeekTimeline';
import { Chip, FingerCursor, PeekCard, PeekChrome } from './_shared';
import {
    ADMIN_ENROLMENT_INITIAL,
    ADMIN_ENROLMENT_SCRIPT,
    ADMIN_ENROLMENT_STATIC,
    PARENT_PAYSTACK_INITIAL,
    PARENT_PAYSTACK_SCRIPT,
    PARENT_PAYSTACK_STATIC,
    PUPIL_REPORT_INITIAL,
    PUPIL_REPORT_SCRIPT,
    PUPIL_REPORT_STATIC,
    TEACHER_ROLLCALL_INITIAL,
    TEACHER_ROLLCALL_SCRIPT,
    TEACHER_ROLLCALL_STATIC,
    TEACHER_SCORES_INITIAL,
    TEACHER_SCORES_SCRIPT,
    TEACHER_SCORES_STATIC,
    type AdminEnrolmentState,
    type ParentPaystackState,
    type PupilReportState,
    type RollStatus,
    type TeacherRollCallState,
    type TeacherScoresState,
} from './scripts';
import SkulifyLoader from '../../ui/SkulifyLoader';

/* -------------------------------------------------------------------------- */
/* Helper: UNIFIED_GRADING_SCALE calculation (matches backend)                */
/* -------------------------------------------------------------------------- */
function computeUnifiedGrade(total: number): { grade: string; tone: 'success' | 'primary' | 'warning' | 'destructive' } {
    if (total >= 80) return { grade: 'A', tone: 'success' };
    if (total >= 70) return { grade: 'B', tone: 'success' };
    if (total >= 60) return { grade: 'C', tone: 'primary' };
    if (total >= 50) return { grade: 'D', tone: 'warning' };
    return { grade: 'F', tone: 'destructive' };
}

/* -------------------------------------------------------------------------- */
/* 1. Admin Enrolment Approval & Temporary Credentials Diorama                */
/* -------------------------------------------------------------------------- */
function AdminEnrolmentScene({ state, schoolName }: { state: AdminEnrolmentState; schoolName: string }) {
    const examPassed = state.stage !== 'review';
    const isApproved = state.stage === 'approved' || state.stage === 'emailed';

    return (
        <PeekChrome title={`${schoolName} · Admissions Queue`} badge="Admin Live">
            <div className="space-y-3 min-h-[268px]">
                <div className="flex items-center justify-between">
                    <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                            Applicant #EN-2026-041
                        </p>
                        <p className="text-sm font-bold text-foreground">Adaeze Okafor · Primary 4</p>
                    </div>
                    <Chip tone={isApproved ? 'success' : examPassed ? 'primary' : 'warning'}>
                        {isApproved ? 'Enrolled' : examPassed ? 'Exam Passed' : 'Exam Scheduled'}
                    </Chip>
                </div>

                <PeekCard highlight={state.stage === 'exam_passed'}>
                    <div className="flex items-center justify-between gap-2">
                        <div>
                            <p className="text-xs font-semibold text-foreground">Entrance Exam · Main Hall B</p>
                            <p className="text-[11px] text-muted-foreground tabular-nums">
                                Scheduled +7 days · Score: 86 / 100
                            </p>
                        </div>
                        <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all duration-300 ${
                                examPassed
                                    ? 'bg-success/15 text-success border border-success/30'
                                    : 'bg-muted text-muted-foreground border border-border'
                            }`}
                        >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {examPassed ? 'Verified' : 'Mark Pass'}
                        </span>
                    </div>
                </PeekCard>

                <PeekCard highlight={isApproved}>
                    <div className="flex items-center justify-between mb-1.5">
                        <span className="text-[11px] font-semibold text-muted-foreground">
                            Generated Portal Credentials
                        </span>
                        {state.stage === 'emailed' && (
                            <Chip tone="success">
                                <Mail className="w-3 h-3" /> Sent
                            </Chip>
                        )}
                    </div>
                    {isApproved ? (
                        <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                            <div className="rounded-lg bg-muted/60 px-2.5 py-1.5 border border-border">
                                <span className="block text-[9px] uppercase text-muted-foreground font-sans">Username</span>
                                <span className="font-bold text-foreground">{state.tempUser}</span>
                            </div>
                            <div className="rounded-lg bg-muted/60 px-2.5 py-1.5 border border-border">
                                <span className="block text-[9px] uppercase text-muted-foreground font-sans">Temp Pass</span>
                                <span className="font-bold text-foreground">SK-94K2-P8</span>
                            </div>
                        </div>
                    ) : (
                        <p className="text-[11px] text-muted-foreground">
                            One-time username &amp; password generated automatically on approval.
                        </p>
                    )}
                </PeekCard>

                <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-muted-foreground truncate">
                        {state.toast ?? 'Parent must set new password on first login'}
                    </span>
                    <div
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-300 shrink-0 ${
                            isApproved
                                ? 'bg-success text-success-foreground'
                                : 'bg-primary text-primary-foreground shadow-sm'
                        }`}
                    >
                        {state.stage === 'approving' ? (
                            <>
                                <SkulifyLoader size="xs" variant="inline" />
                                <span>Provisioning...</span>
                            </>
                        ) : isApproved ? (
                            <>
                                <UserCheck className="w-3.5 h-3.5" />
                                <span>Approved</span>
                            </>
                        ) : (
                            <span>Approve Enrolment</span>
                        )}
                    </div>
                </div>
            </div>

            <FingerCursor x={state.cursorX} y={state.cursorY} tapping={state.tapping} visible={state.showCursor} />
        </PeekChrome>
    );
}

function AdminEnrolmentDiorama({ schoolName }: { schoolName: string }) {
    return (
        <PeekFrame
            peekId="admin_enrolment"
            ariaLabel="Animated preview of approving a pupil enrolment, generating temporary credentials, and emailing the parent"
            staticAlt={<AdminEnrolmentScene state={ADMIN_ENROLMENT_STATIC} schoolName={schoolName} />}
        >
            {({ active, onCycleComplete }) => (
                <AdminEnrolmentRunner active={active} onCycleComplete={onCycleComplete} schoolName={schoolName} />
            )}
        </PeekFrame>
    );
}

function AdminEnrolmentRunner({
    active,
    onCycleComplete,
    schoolName,
}: {
    active: boolean;
    onCycleComplete: (c: number) => void;
    schoolName: string;
}) {
    const state = usePeekTimeline({
        initialState: ADMIN_ENROLMENT_INITIAL,
        keyframes: ADMIN_ENROLMENT_SCRIPT.keyframes,
        loopMs: ADMIN_ENROLMENT_SCRIPT.loopMs,
        active,
        onCycleComplete,
    });
    return <AdminEnrolmentScene state={state} schoolName={schoolName} />;
}

/* -------------------------------------------------------------------------- */
/* 2. Teacher Daily Roll Call & Lock Diorama                                  */
/* -------------------------------------------------------------------------- */
const ROLL_PUPILS: { key: 'p1' | 'p2' | 'p3' | 'p4'; name: string; adm: string }[] = [
    { key: 'p1', name: 'Chinedu Eze', adm: 'SK/26/001' },
    { key: 'p2', name: 'Amina Bello', adm: 'SK/26/002' },
    { key: 'p3', name: 'Tunde Adeyemi', adm: 'SK/26/003' },
    { key: 'p4', name: 'Zainab Musa', adm: 'SK/26/004' },
];

function TeacherRollCallScene({ state, schoolName }: { state: TeacherRollCallState; schoolName: string }) {
    const statuses: RollStatus[] = [state.p1, state.p2, state.p3, state.p4];
    const markedCount = statuses.filter((s) => s !== 'pending').length;

    return (
        <PeekChrome title={`${schoolName} · Primary 5A Roll Call`} badge="90s Register">
            <div className="space-y-2.5 min-h-[268px]">
                <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-foreground tabular-nums">
                        Marked: {markedCount} / 4 Pupils
                    </span>
                    <Chip tone={state.locked ? 'success' : 'primary'}>
                        {state.locked ? (
                            <>
                                <Lock className="w-3 h-3" /> Register Locked
                            </>
                        ) : (
                            'Morning Session'
                        )}
                    </Chip>
                </div>

                <div className="space-y-1.5">
                    {ROLL_PUPILS.map((pupil) => {
                        const val = state[pupil.key];
                        return (
                            <div
                                key={pupil.key}
                                className={`flex items-center justify-between rounded-xl border px-3 py-2 transition-colors duration-300 ${
                                    val !== 'pending'
                                        ? 'bg-background border-border'
                                        : 'bg-muted/35 border-dashed border-border'
                                }`}
                            >
                                <div>
                                    <p className="text-xs font-semibold text-foreground">{pupil.name}</p>
                                    <p className="text-[10px] text-muted-foreground tabular-nums">{pupil.adm}</p>
                                </div>
                                <div className="flex items-center gap-1.5">
                                    <span
                                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-all duration-300 ${
                                            val === 'present'
                                                ? 'bg-success text-success-foreground shadow-sm'
                                                : 'bg-muted text-muted-foreground'
                                        }`}
                                    >
                                        Present
                                    </span>
                                    <span
                                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-all duration-300 ${
                                            val === 'late'
                                                ? 'bg-warning text-warning-foreground shadow-sm'
                                                : 'bg-muted text-muted-foreground'
                                        }`}
                                    >
                                        Late
                                    </span>
                                </div>
                            </div>
                        );
                    })}
                </div>

                <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] text-muted-foreground">
                        {state.locked ? 'Synced to Admin & Parent dashboards' : 'Tap status then lock register'}
                    </span>
                    <span
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-300 ${
                            state.locked
                                ? 'bg-success text-success-foreground'
                                : 'bg-primary text-primary-foreground'
                        }`}
                    >
                        <ClipboardCheck className="w-3.5 h-3.5" />
                        {state.locked ? 'Locked' : 'Lock Attendance'}
                    </span>
                </div>
            </div>

            <FingerCursor x={state.cursorX} y={state.cursorY} tapping={state.tapping} visible={state.showCursor} />
        </PeekChrome>
    );
}

function TeacherRollCallDiorama({ schoolName }: { schoolName: string }) {
    return (
        <PeekFrame
            peekId="teacher_rollcall"
            ariaLabel="Animated preview of a teacher taking daily classroom attendance and locking the register"
            staticAlt={<TeacherRollCallScene state={TEACHER_ROLLCALL_STATIC} schoolName={schoolName} />}
        >
            {({ active, onCycleComplete }) => (
                <TeacherRollCallRunner active={active} onCycleComplete={onCycleComplete} schoolName={schoolName} />
            )}
        </PeekFrame>
    );
}

function TeacherRollCallRunner({
    active,
    onCycleComplete,
    schoolName,
}: {
    active: boolean;
    onCycleComplete: (c: number) => void;
    schoolName: string;
}) {
    const state = usePeekTimeline({
        initialState: TEACHER_ROLLCALL_INITIAL,
        keyframes: TEACHER_ROLLCALL_SCRIPT.keyframes,
        loopMs: TEACHER_ROLLCALL_SCRIPT.loopMs,
        active,
        onCycleComplete,
    });
    return <TeacherRollCallScene state={state} schoolName={schoolName} />;
}

/* -------------------------------------------------------------------------- */
/* 3. Teacher CA / Exam Score Entry Grid Diorama                              */
/* -------------------------------------------------------------------------- */
function TeacherScoresScene({ state, schoolName }: { state: TeacherScoresState; schoolName: string }) {
    const mathTotal = (parseInt(state.mathCa, 10) || 0) + (parseInt(state.mathExam, 10) || 0);
    const engTotal = (parseInt(state.engCa, 10) || 0) + (parseInt(state.engExam, 10) || 0);
    const mathG = computeUnifiedGrade(mathTotal);
    const engG = computeUnifiedGrade(engTotal);

    return (
        <PeekChrome title={`${schoolName} · Score Sheet (40 CA / 60 Exam)`} badge="Unified Scale">
            <div className="space-y-3 min-h-[268px]">
                <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-foreground">Adaeze Okafor · Primary 4</span>
                    <Chip tone={state.published ? 'success' : 'muted'}>
                        {state.published ? 'Published to Reports' : 'Draft Auto-Saved'}
                    </Chip>
                </div>

                <div className="rounded-xl border border-border overflow-hidden bg-background">
                    <div className="grid grid-cols-12 gap-2 px-3 py-2 bg-muted/50 text-[10px] font-bold uppercase tracking-wider text-muted-foreground border-b border-border">
                        <span className="col-span-4">Subject</span>
                        <span className="col-span-2 text-center">CA (40)</span>
                        <span className="col-span-2 text-center">Exam (60)</span>
                        <span className="col-span-2 text-right">Total</span>
                        <span className="col-span-2 text-right">Grade</span>
                    </div>

                    <div className="divide-y divide-border text-xs tabular-nums">
                        <div className="grid grid-cols-12 gap-2 items-center px-3 py-2.5">
                            <span className="col-span-4 font-semibold text-foreground">Mathematics</span>
                            <div className="col-span-2">
                                <div
                                    className={`text-center font-bold rounded-md py-1 border transition-all ${
                                        state.activeField === 'mathCa'
                                            ? 'border-primary bg-primary/10 text-primary ring-2 ring-primary/20'
                                            : 'border-border bg-card text-foreground'
                                    }`}
                                >
                                    {state.mathCa || '—'}
                                </div>
                            </div>
                            <div className="col-span-2">
                                <div
                                    className={`text-center font-bold rounded-md py-1 border transition-all ${
                                        state.activeField === 'mathExam'
                                            ? 'border-primary bg-primary/10 text-primary ring-2 ring-primary/20'
                                            : 'border-border bg-card text-foreground'
                                    }`}
                                >
                                    {state.mathExam || '—'}
                                </div>
                            </div>
                            <span className="col-span-2 text-right font-bold text-foreground">{mathTotal}</span>
                            <div className="col-span-2 flex justify-end">
                                <Chip tone={mathG.tone}>{mathG.grade}</Chip>
                            </div>
                        </div>

                        <div className="grid grid-cols-12 gap-2 items-center px-3 py-2.5">
                            <span className="col-span-4 font-semibold text-foreground">English Lang.</span>
                            <span className="col-span-2 text-center text-muted-foreground">{state.engCa}</span>
                            <span className="col-span-2 text-center text-muted-foreground">{state.engExam}</span>
                            <span className="col-span-2 text-right font-bold text-foreground">{engTotal}</span>
                            <div className="col-span-2 flex justify-end">
                                <Chip tone={engG.tone}>{engG.grade}</Chip>
                            </div>
                        </div>
                    </div>
                </div>

                <PeekCard highlight={state.published}>
                    <div className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">Live Term Average</span>
                        <span className="font-bold text-foreground tabular-nums">
                            {((mathTotal + engTotal) / 2).toFixed(1)}%
                        </span>
                    </div>
                </PeekCard>

                <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] text-muted-foreground">
                        Synced with backend <code className="font-mono text-[10px]">UNIFIED_GRADING_SCALE</code>
                    </span>
                    <span
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-300 ${
                            state.published
                                ? 'bg-success text-success-foreground'
                                : 'bg-primary text-primary-foreground'
                        }`}
                    >
                        <BookOpen className="w-3.5 h-3.5" />
                        {state.published ? 'Published' : 'Publish Results'}
                    </span>
                </div>
            </div>

            <FingerCursor x={state.cursorX} y={state.cursorY} tapping={state.tapping} visible={state.showCursor} />
        </PeekChrome>
    );
}

function TeacherScoreGridDiorama({ schoolName }: { schoolName: string }) {
    return (
        <PeekFrame
            peekId="teacher_scores"
            ariaLabel="Animated preview of entering CA and Exam scores with automatic unified grade calculation"
            staticAlt={<TeacherScoresScene state={TEACHER_SCORES_STATIC} schoolName={schoolName} />}
        >
            {({ active, onCycleComplete }) => (
                <TeacherScoresRunner active={active} onCycleComplete={onCycleComplete} schoolName={schoolName} />
            )}
        </PeekFrame>
    );
}

function TeacherScoresRunner({
    active,
    onCycleComplete,
    schoolName,
}: {
    active: boolean;
    onCycleComplete: (c: number) => void;
    schoolName: string;
}) {
    const state = usePeekTimeline({
        initialState: TEACHER_SCORES_INITIAL,
        keyframes: TEACHER_SCORES_SCRIPT.keyframes,
        loopMs: TEACHER_SCORES_SCRIPT.loopMs,
        active,
        onCycleComplete,
    });
    return <TeacherScoresScene state={state} schoolName={schoolName} />;
}

/* -------------------------------------------------------------------------- */
/* 4. Parent Paystack Checkout & Webhook Receipt Diorama                      */
/* -------------------------------------------------------------------------- */
function ParentPaystackScene({ state, schoolName }: { state: ParentPaystackState; schoolName: string }) {
    return (
        <PeekChrome title={`${schoolName} · Parent Fee Ledger`} badge="HMAC Webhook">
            <div className="space-y-3 min-h-[268px]">
                <div className="flex items-center justify-between">
                    <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                            3rd Term Tuition Invoice
                        </p>
                        <p className="text-lg font-extrabold text-foreground tabular-nums">₦65,000.00</p>
                    </div>
                    <Chip tone={state.stage === 'verified' ? 'success' : 'warning'}>
                        {state.stage === 'verified' ? 'Cleared & Receipted' : 'Pending Payment'}
                    </Chip>
                </div>

                {state.stage === 'modal' ? (
                    <PeekCard highlight className="space-y-2.5">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-primary flex items-center gap-1.5">
                                <CreditCard className="w-3.5 h-3.5" /> Paystack Checkout
                            </span>
                            <span className="text-[10px] font-mono text-muted-foreground">REF-PSK-8942</span>
                        </div>
                        <div className="rounded-lg bg-muted/60 border border-border px-3 py-2 text-xs font-mono text-foreground flex items-center justify-between">
                            <span>•••• •••• •••• 4081</span>
                            <span className="text-[10px] text-muted-foreground">09/28</span>
                        </div>
                        <div className="w-full py-1.5 rounded-lg bg-success text-success-foreground text-center text-xs font-bold">
                            Authorize ₦65,000.00
                        </div>
                    </PeekCard>
                ) : state.stage === 'verifying' ? (
                    <PeekCard highlight className="py-6 flex flex-col items-center justify-center gap-2 text-center">
                        <SkulifyLoader size="sm" variant="inline" />
                        <p className="text-xs font-semibold text-foreground">Verifying HMAC-SHA512 Webhook...</p>
                        <p className="text-[11px] text-muted-foreground">
                            Safe even if mobile network drops right after payment
                        </p>
                    </PeekCard>
                ) : state.stage === 'verified' ? (
                    <PeekCard highlight className="space-y-2">
                        <div className="flex items-center gap-2 text-success">
                            <ShieldCheck className="w-4 h-4 shrink-0" />
                            <span className="text-xs font-bold">Payment Confirmed by Paystack Webhook</span>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-[11px] tabular-nums pt-1">
                            <div>
                                <span className="text-muted-foreground block">Receipt No.</span>
                                <span className="font-bold text-foreground">RCT-2026-8942</span>
                            </div>
                            <div>
                                <span className="text-muted-foreground block">Balance Remaining</span>
                                <span className="font-bold text-success">₦0.00</span>
                            </div>
                        </div>
                    </PeekCard>
                ) : (
                    <PeekCard>
                        <div className="space-y-1.5 text-xs tabular-nums">
                            <div className="flex justify-between">
                                <span className="text-muted-foreground">Tuition Fee (Primary 4)</span>
                                <span className="font-semibold text-foreground">₦55,000</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-muted-foreground">ICT &amp; Lab Levy</span>
                                <span className="font-semibold text-foreground">₦10,000</span>
                            </div>
                        </div>
                    </PeekCard>
                )}

                <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] text-muted-foreground">
                        {state.stage === 'verified' ? 'PDF receipt unlocked in Parent Portal' : 'Instant Paystack card & bank transfer'}
                    </span>
                    <span
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-300 ${
                            state.stage === 'verified'
                                ? 'bg-success text-success-foreground'
                                : 'bg-primary text-primary-foreground'
                        }`}
                    >
                        {state.stage === 'verified' ? (
                            <>
                                <FileCheck2 className="w-3.5 h-3.5" /> Receipt Ready
                            </>
                        ) : (
                            <>
                                <CreditCard className="w-3.5 h-3.5" /> Pay Now
                            </>
                        )}
                    </span>
                </div>
            </div>

            <FingerCursor x={state.cursorX} y={state.cursorY} tapping={state.tapping} visible={state.showCursor} />
        </PeekChrome>
    );
}

function ParentPaystackDiorama({ schoolName }: { schoolName: string }) {
    return (
        <PeekFrame
            peekId="parent_paystack"
            ariaLabel="Animated preview of a parent paying school fees with Paystack and receiving an HMAC-verified receipt"
            staticAlt={<ParentPaystackScene state={PARENT_PAYSTACK_STATIC} schoolName={schoolName} />}
        >
            {({ active, onCycleComplete }) => (
                <ParentPaystackRunner active={active} onCycleComplete={onCycleComplete} schoolName={schoolName} />
            )}
        </PeekFrame>
    );
}

function ParentPaystackRunner({
    active,
    onCycleComplete,
    schoolName,
}: {
    active: boolean;
    onCycleComplete: (c: number) => void;
    schoolName: string;
}) {
    const state = usePeekTimeline({
        initialState: PARENT_PAYSTACK_INITIAL,
        keyframes: PARENT_PAYSTACK_SCRIPT.keyframes,
        loopMs: PARENT_PAYSTACK_SCRIPT.loopMs,
        active,
        onCycleComplete,
    });
    return <ParentPaystackScene state={state} schoolName={schoolName} />;
}

/* -------------------------------------------------------------------------- */
/* 5. Pupil Unified A4 Report Card Sheet Diorama                              */
/* -------------------------------------------------------------------------- */
const REPORT_ROWS = [
    { subject: 'Mathematics', total: 88, grade: 'A', remark: 'Excellent' },
    { subject: 'English Language', total: 78, grade: 'B', remark: 'Very Good' },
    { subject: 'Basic Science', total: 84, grade: 'A', remark: 'Excellent' },
    { subject: 'Civic Education', total: 81, grade: 'A', remark: 'Excellent' },
];

function PupilReportScene({ state, schoolName }: { state: PupilReportState; schoolName: string }) {
    return (
        <PeekChrome title={`${schoolName} · A4 Terminal Report Sheet`} badge="Print Ready">
            <div className="space-y-2.5 min-h-[268px]">
                <div className="flex items-center justify-between border-b border-border pb-2">
                    <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                            <GraduationCap className="w-4 h-4" />
                        </div>
                        <div>
                            <p className="text-xs font-bold text-foreground">Adaeze Okafor · Primary 4</p>
                            <p className="text-[10px] text-muted-foreground">Term Average: 82.8% · Position: 2nd</p>
                        </div>
                    </div>
                    <Chip tone={state.signed ? 'success' : 'primary'}>
                        {state.signed ? 'Signed A4 PDF' : 'Compiling'}
                    </Chip>
                </div>

                <div className="space-y-1.5 tabular-nums">
                    {REPORT_ROWS.map((row, idx) => {
                        const visible = idx < state.revealedRows;
                        return (
                            <div
                                key={row.subject}
                                className={`flex items-center justify-between rounded-lg border border-border px-2.5 py-1.5 text-xs transition-all duration-300 ${
                                    visible ? 'opacity-100 translate-y-0 bg-background' : 'opacity-20 translate-y-1 bg-muted/30'
                                }`}
                            >
                                <span className="font-semibold text-foreground">{row.subject}</span>
                                <div className="flex items-center gap-2.5">
                                    <span className="font-bold text-foreground">{visible ? `${row.total}%` : '—'}</span>
                                    <Chip tone="success">{visible ? row.grade : '·'}</Chip>
                                </div>
                            </div>
                        );
                    })}
                </div>

                <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                        <Award className="w-3.5 h-3.5 text-success" />
                        {state.showSummary ? 'Headteacher Remark: Outstanding focus.' : 'Calculating class rankings...'}
                    </span>
                    <span
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-300 ${
                            state.signed
                                ? 'bg-success text-success-foreground'
                                : 'bg-primary text-primary-foreground'
                        }`}
                    >
                        <Printer className="w-3.5 h-3.5" />
                        {state.signed ? 'A4 Ready' : 'Print Report'}
                    </span>
                </div>
            </div>

            <FingerCursor x={state.cursorX} y={state.cursorY} tapping={state.tapping} visible={state.showCursor} />
        </PeekChrome>
    );
}

function PupilReportCardDiorama({ schoolName }: { schoolName: string }) {
    return (
        <PeekFrame
            peekId="pupil_report_card"
            ariaLabel="Animated preview of a pupil's unified A4 report card sheet compiling grades and print readiness"
            staticAlt={<PupilReportScene state={PUPIL_REPORT_STATIC} schoolName={schoolName} />}
        >
            {({ active, onCycleComplete }) => (
                <PupilReportRunner active={active} onCycleComplete={onCycleComplete} schoolName={schoolName} />
            )}
        </PeekFrame>
    );
}

function PupilReportRunner({
    active,
    onCycleComplete,
    schoolName,
}: {
    active: boolean;
    onCycleComplete: (c: number) => void;
    schoolName: string;
}) {
    const state = usePeekTimeline({
        initialState: PUPIL_REPORT_INITIAL,
        keyframes: PUPIL_REPORT_SCRIPT.keyframes,
        loopMs: PUPIL_REPORT_SCRIPT.loopMs,
        active,
        onCycleComplete,
    });
    return <PupilReportScene state={state} schoolName={schoolName} />;
}

/* -------------------------------------------------------------------------- */
/* Tabbed Showcase Wrapper (5 Core Workflows — No Super Admin Customizer)     */
/* -------------------------------------------------------------------------- */
type CoreTabId = 'admin' | 'rollcall' | 'scores' | 'paystack' | 'report';

const CORE_TABS: {
    id: CoreTabId;
    label: string;
    role: string;
    headline: string;
    description: string;
    bullets: string[];
    icon: LucideIcon;
}[] = [
    {
        id: 'admin',
        label: 'Admin Admissions',
        role: 'Headteacher & Admin',
        headline: 'Approve admissions & auto-email one-time credentials',
        description:
            'Track the +7 day entrance exam, approve qualified pupils in one click, and automatically dispatch temporary login credentials.',
        bullets: [
            'Automated +7 day entrance exam scheduling & hall assignment',
            'One-click provisioning generates secure temporary credentials',
            'Mandatory first-login password setup keeps accounts locked down',
        ],
        icon: UserCheck,
    },
    {
        id: 'rollcall',
        label: 'Teacher Roll Call',
        role: 'Classroom Teacher',
        headline: 'Complete morning roll call in under 90 seconds',
        description:
            'Mark Present, Late, or Absent with zero page reloads and lock the register so attendance flows straight to admin analytics.',
        bullets: [
            'One-tap status pills built for desktop and mobile browsers',
            'Immutable register lock prevents unauthorized backdating',
            'Live attendance totals feed directly into terminal report cards',
        ],
        icon: ClipboardCheck,
    },
    {
        id: 'scores',
        label: 'CA & Exam Grid',
        role: 'Subject Teacher',
        headline: 'Unified CA & Exam grading with zero formula drift',
        description:
            'Every score input, grade badge, and report sheet reads from a single backend UNIFIED_GRADING_SCALE.',
        bullets: [
            'Real-time 40% CA + 60% Exam summation with tabular alignment',
            'Automatic A–F grade pills synchronized across all four portals',
            'Draft auto-save before publishing final term scores',
        ],
        icon: BookOpen,
    },
    {
        id: 'paystack',
        label: 'Parent Paystack',
        role: 'Parent / Guardian',
        headline: 'Zero dropped payments with HMAC-SHA512 webhooks',
        description:
            'Parents pay tuition via Paystack card or bank transfer while server-side webhooks guarantee receipting even on flaky mobile data.',
        bullets: [
            'Itemized term fee breakdown in Naira (₦) with tabular figures',
            'Server-side Paystack webhook verification prevents lost transactions',
            'Instant downloadable PDF receipt unlocked once verified',
        ],
        icon: CreditCard,
    },
    {
        id: 'report',
        label: 'Pupil Report Card',
        role: 'Pupil & Parent View',
        headline: 'Clean A4 print-ready terminal report sheets',
        description:
            'Strict print media stylesheets ensure crisp A4 portrait report cards with signatures, remarks, and class rankings.',
        bullets: [
            'Dedicated @media print A4 layout overrides dark mode & glass blur',
            'Break-inside protection keeps rows and signature blocks intact',
            'Strictly read-only pupil portal protects academic records',
        ],
        icon: Award,
    },
];

export default function CorePortalShowcase({ schoolName }: { schoolName: string }) {
    const [activeTab, setActiveTab] = useState<CoreTabId>('admin');
    const current = CORE_TABS.find((t) => t.id === activeTab) ?? CORE_TABS[0];

    return (
        <div className="space-y-8">
            {/* Role / Workflow Tab Strip */}
            <div className="flex flex-wrap justify-center gap-2">
                {CORE_TABS.map((tab) => {
                    const Icon = tab.icon;
                    const isActive = tab.id === activeTab;
                    return (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => setActiveTab(tab.id)}
                            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold border transition-all cursor-pointer ${
                                isActive
                                    ? 'bg-primary text-primary-foreground border-primary shadow-md'
                                    : 'bg-card text-muted-foreground border-border hover:text-foreground hover:border-primary/40'
                            }`}
                        >
                            <Icon className="w-4 h-4" />
                            <span>{tab.label}</span>
                        </button>
                    );
                })}
            </div>

            {/* Split Story + Scripted Live Diorama */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-5 space-y-4">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-bold uppercase tracking-wider">
                        {current.role}
                    </span>
                    <h3 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight leading-snug">
                        {current.headline}
                    </h3>
                    <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
                        {current.description}
                    </p>
                    <ul className="space-y-2.5 pt-1">
                        {current.bullets.map((item) => (
                            <li key={item} className="flex items-start gap-2.5 text-sm text-foreground">
                                <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" />
                                <span>{item}</span>
                            </li>
                        ))}
                    </ul>
                </div>

                <div className="lg:col-span-7">
                    {activeTab === 'admin' && <AdminEnrolmentDiorama schoolName={schoolName} />}
                    {activeTab === 'rollcall' && <TeacherRollCallDiorama schoolName={schoolName} />}
                    {activeTab === 'scores' && <TeacherScoreGridDiorama schoolName={schoolName} />}
                    {activeTab === 'paystack' && <ParentPaystackDiorama schoolName={schoolName} />}
                    {activeTab === 'report' && <PupilReportCardDiorama schoolName={schoolName} />}
                </div>
            </div>
        </div>
    );
}
