import {
    CalendarClock,
    CheckCircle2,
    ClipboardCheck,
    FileCheck2,
    Lock,
    Printer,
    ShieldCheck,
    Sparkles,
} from 'lucide-react';
import PeekFrame from '../PeekFrame';
import { usePeekTimeline } from '../usePeekTimeline';
import { Chip, PeekChrome } from '../_shared';

/* 1. Mini 90s Roll Call */
function MiniRollCallBody({ step }: { step: number }) {
    const presentCount = step === 0 ? 28 : step === 1 ? 30 : 31;
    return (
        <PeekChrome title="Daily Roll Call" badge="90s Sync" compact>
            <div className="space-y-2.5 min-h-[150px] flex flex-col justify-between">
                <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-foreground">Primary 3B</span>
                    <Chip tone={step >= 2 ? 'success' : 'primary'}>
                        {step >= 2 ? 'Locked' : `${presentCount}/32 Marked`}
                    </Chip>
                </div>
                <div className="space-y-1.5">
                    {['Chidi N.', 'Fatima S.', 'Emeka O.'].map((name, i) => {
                        const marked = step > i || i === 0;
                        return (
                            <div key={name} className="flex items-center justify-between rounded-lg bg-background border border-border px-2.5 py-1.5 text-[11px]">
                                <span className="font-semibold text-foreground">{name}</span>
                                <span className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${marked ? 'bg-success/15 text-success' : 'bg-muted text-muted-foreground'}`}>
                                    {marked ? 'Present' : 'Pending'}
                                </span>
                            </div>
                        );
                    })}
                </div>
            </div>
        </PeekChrome>
    );
}

export function MiniRollCallPeek() {
    return (
        <PeekFrame
            peekId="mini_rollcall"
            ariaLabel="Compact preview of fast daily roll call marking"
            staticAlt={<MiniRollCallBody step={2} />}
        >
            {({ active, onCycleComplete }) => (
                <MiniStepper active={active} onCycleComplete={onCycleComplete} render={(s) => <MiniRollCallBody step={s} />} />
            )}
        </PeekFrame>
    );
}

/* 2. Mini Unified Grading */
function MiniGradingBody({ step }: { step: number }) {
    const exam = step === 0 ? 44 : step === 1 ? 52 : 55;
    const total = 34 + exam;
    const grade = total >= 80 ? 'A' : 'B';
    return (
        <PeekChrome title="Unified Grading Scale" badge="40 / 60" compact>
            <div className="space-y-3 min-h-[150px] flex flex-col justify-between tabular-nums">
                <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-lg bg-background border border-border p-2">
                        <span className="block text-[9px] uppercase text-muted-foreground">CA</span>
                        <span className="text-sm font-bold text-foreground">34</span>
                    </div>
                    <div className="rounded-lg bg-primary/10 border border-primary/30 p-2">
                        <span className="block text-[9px] uppercase text-primary">Exam</span>
                        <span className="text-sm font-bold text-primary">{exam}</span>
                    </div>
                    <div className="rounded-lg bg-success/10 border border-success/30 p-2">
                        <span className="block text-[9px] uppercase text-success">Grade</span>
                        <span className="text-sm font-extrabold text-success">{grade}</span>
                    </div>
                </div>
                <div className="flex items-center justify-between text-[11px] bg-muted/50 rounded-lg px-2.5 py-2 border border-border">
                    <span className="text-muted-foreground">Total Score</span>
                    <span className="font-bold text-foreground">{total} / 100</span>
                </div>
            </div>
        </PeekChrome>
    );
}

export function MiniGradingPeek() {
    return (
        <PeekFrame
            peekId="mini_grading"
            ariaLabel="Compact preview of live CA and Exam score computation"
            staticAlt={<MiniGradingBody step={2} />}
        >
            {({ active, onCycleComplete }) => (
                <MiniStepper active={active} onCycleComplete={onCycleComplete} render={(s) => <MiniGradingBody step={s} />} />
            )}
        </PeekFrame>
    );
}

/* 3. Mini Paystack Webhook */
function MiniPaystackBody({ step }: { step: number }) {
    return (
        <PeekChrome title="Paystack Webhook" badge="HMAC-SHA512" compact>
            <div className="space-y-2.5 min-h-[150px] flex flex-col justify-between">
                <div className="flex items-center justify-between">
                    <span className="text-sm font-extrabold text-foreground tabular-nums">₦65,000</span>
                    <Chip tone={step >= 2 ? 'success' : step === 1 ? 'primary' : 'warning'}>
                        {step >= 2 ? 'Receipt Issued' : step === 1 ? 'Webhook Sync' : 'Charge Sent'}
                    </Chip>
                </div>
                <div className="space-y-1.5 text-[11px]">
                    <div className="flex items-center gap-2 text-foreground">
                        <CheckCircle2 className="w-3.5 h-3.5 text-success shrink-0" />
                        <span>Signature verified on server</span>
                    </div>
                    <div className={`flex items-center gap-2 transition-opacity ${step >= 1 ? 'opacity-100 text-foreground' : 'opacity-35 text-muted-foreground'}`}>
                        <ShieldCheck className="w-3.5 h-3.5 text-primary shrink-0" />
                        <span>Fee ledger reconciled automatically</span>
                    </div>
                    <div className={`flex items-center gap-2 transition-opacity ${step >= 2 ? 'opacity-100 text-foreground' : 'opacity-35 text-muted-foreground'}`}>
                        <FileCheck2 className="w-3.5 h-3.5 text-success shrink-0" />
                        <span>PDF receipt unlocked for parent</span>
                    </div>
                </div>
            </div>
        </PeekChrome>
    );
}

export function MiniPaystackPeek() {
    return (
        <PeekFrame
            peekId="mini_paystack"
            ariaLabel="Compact preview of Paystack webhook signature verification and receipt generation"
            staticAlt={<MiniPaystackBody step={2} />}
        >
            {({ active, onCycleComplete }) => (
                <MiniStepper active={active} onCycleComplete={onCycleComplete} render={(s) => <MiniPaystackBody step={s} />} />
            )}
        </PeekFrame>
    );
}

/* 4. Mini 1-Week Admission Exam */
function MiniAdmissionExamBody({ step }: { step: number }) {
    return (
        <PeekChrome title="Admission Exam" badge="+7 Days Auto" compact>
            <div className="space-y-2.5 min-h-[150px] flex flex-col justify-between">
                <div className="flex items-center gap-2">
                    <CalendarClock className="w-4 h-4 text-primary shrink-0" />
                    <span className="text-xs font-bold text-foreground">Exam Hall B · 09:00 AM</span>
                </div>
                <div className="rounded-lg bg-background border border-border p-2.5 space-y-1 text-[11px]">
                    <p className="font-semibold text-foreground">Auto-Scheduled 1 Week Out</p>
                    <p className="text-muted-foreground">Email invite &amp; hall pass dispatched to guardian.</p>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                    <span className="text-muted-foreground">Status</span>
                    <Chip tone={step >= 2 ? 'success' : 'primary'}>
                        {step >= 2 ? 'Invite Delivered' : step === 1 ? 'Assigning Hall' : 'Registered'}
                    </Chip>
                </div>
            </div>
        </PeekChrome>
    );
}

export function MiniAdmissionExamPeek() {
    return (
        <PeekFrame
            peekId="mini_admission_exam"
            ariaLabel="Compact preview of automatic 1-week entrance exam scheduling"
            staticAlt={<MiniAdmissionExamBody step={2} />}
        >
            {({ active, onCycleComplete }) => (
                <MiniStepper active={active} onCycleComplete={onCycleComplete} render={(s) => <MiniAdmissionExamBody step={s} />} />
            )}
        </PeekFrame>
    );
}

/* 5. Mini A4 Report Card */
function MiniReportCardBody({ step }: { step: number }) {
    return (
        <PeekChrome title="A4 Report Sheet" badge="Print CSS" compact>
            <div className="space-y-2.5 min-h-[150px] flex flex-col justify-between">
                <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-foreground">3rd Term Summary</span>
                    <span className="font-extrabold text-success tabular-nums">84.5% (A)</span>
                </div>
                <div className="space-y-1.5">
                    <div className="h-2 rounded-full bg-muted overflow-hidden">
                        <div
                            className="h-full bg-primary transition-all duration-500"
                            style={{ width: step === 0 ? '45%' : step === 1 ? '75%' : '100%' }}
                        />
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                        {step >= 2 ? 'A4 portrait margins & signature blocks locked.' : 'Formatting print stylesheet...'}
                    </p>
                </div>
                <div className="flex items-center justify-end">
                    <Chip tone={step >= 2 ? 'success' : 'muted'}>
                        <Printer className="w-3 h-3" /> {step >= 2 ? 'Ready to Print' : 'Preparing'}
                    </Chip>
                </div>
            </div>
        </PeekChrome>
    );
}

export function MiniReportCardPeek() {
    return (
        <PeekFrame
            peekId="mini_report_card"
            ariaLabel="Compact preview of A4 report card print preparation"
            staticAlt={<MiniReportCardBody step={2} />}
        >
            {({ active, onCycleComplete }) => (
                <MiniStepper active={active} onCycleComplete={onCycleComplete} render={(s) => <MiniReportCardBody step={s} />} />
            )}
        </PeekFrame>
    );
}

/* 6. Mini Dynamic RBAC */
function MiniRbacBody({ step }: { step: number }) {
    const roles = [
        { name: 'Admin', scope: 'Full School', active: step >= 0 },
        { name: 'Teacher', scope: 'Assigned Classes', active: step >= 1 },
        { name: 'Parent', scope: 'Linked Children', active: step >= 2 },
    ];
    return (
        <PeekChrome title="Tenant-Scoped RBAC" badge="Zero Leakage" compact>
            <div className="space-y-1.5 min-h-[150px] flex flex-col justify-between">
                {roles.map((r) => (
                    <div
                        key={r.name}
                        className={`flex items-center justify-between rounded-lg border px-2.5 py-2 text-[11px] transition-all duration-300 ${
                            r.active ? 'bg-background border-primary/35' : 'bg-muted/35 border-border opacity-55'
                        }`}
                    >
                        <span className="font-bold text-foreground flex items-center gap-1.5">
                            <Lock className="w-3 h-3 text-primary" /> {r.name}
                        </span>
                        <span className="text-muted-foreground font-medium">{r.scope}</span>
                    </div>
                ))}
                <div className="flex items-center gap-1.5 text-[10px] text-success font-semibold pt-0.5">
                    <Sparkles className="w-3 h-3" />
                    <span>Enforced on every API ViewSet &amp; school_id query</span>
                </div>
            </div>
        </PeekChrome>
    );
}

export function MiniRbacPeek() {
    return (
        <PeekFrame
            peekId="mini_rbac"
            ariaLabel="Compact preview of tenant-scoped role-based access control"
            staticAlt={<MiniRbacBody step={2} />}
        >
            {({ active, onCycleComplete }) => (
                <MiniStepper active={active} onCycleComplete={onCycleComplete} render={(s) => <MiniRbacBody step={s} />} />
            )}
        </PeekFrame>
    );
}

/* Shared lightweight 3-step timeline runner for compact mini peeks */
function MiniStepper({
    active,
    onCycleComplete,
    render,
}: {
    active: boolean;
    onCycleComplete: (cycle: number) => void;
    render: (step: number) => React.ReactNode;
}) {
    const { step } = usePeekTimeline<{ step: number }>({
        initialState: { step: 0 },
        keyframes: [
            { at: 1300, state: { step: 1 } },
            { at: 2600, state: { step: 2 } },
        ],
        loopMs: 4200,
        active,
        onCycleComplete,
    });
    return <>{render(step)}</>;
}

export { ClipboardCheck };
