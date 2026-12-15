import { useState, type FormEvent } from 'react';
import {
    Lock, Eye, EyeOff, CheckCircle,
    AlertTriangle, ArrowRight, KeyRound, ShieldCheck
} from 'lucide-react';
import { api, endpoints } from '../utils/api';
import { useTenant } from '../context/TenantContext';
import SkulifyLogo from './ui/SkulifyLogo';
import SkulifyLoader from './ui/SkulifyLoader';

// ── Types ────────────────────────────────────────────────────────────────────

interface Props {
    /** Whether the modal is visible */
    isOpen: boolean;
    /** Teacher's full name for greeting */
    teacherName: string;
    /** Teacher's email shown as their login identifier */
    teacherEmail: string;
    /** Called after the password is successfully changed */
    onSuccess: () => void;
}

// ── Step indicator ────────────────────────────────────────────────────────────

function StepDot({ step, current }: { step: number; current: number }) {
    const done = current > step;
    const active = current === step;
    return (
        <div className="flex items-center gap-2">
            <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold tabular-nums transition-all
                ${done ? 'bg-success text-success-foreground' :
                    active ? 'bg-primary text-primary-foreground' :
                        'bg-muted text-muted-foreground'}`}>
                {done ? <CheckCircle size={14} /> : step}
            </div>
            {step < 2 && (
                <div className={`w-12 h-0.5 transition-all ${done ? 'bg-success' : 'bg-border'}`} />
            )}
        </div>
    );
}

// ── Password strength helper ──────────────────────────────────────────────────

function passwordStrength(pw: string): { label: string; color: string; pct: number } {
    if (pw.length === 0) return { label: '', color: 'bg-white/10', pct: 0 };
    let score = 0;
    if (pw.length >= 8) score++;
    if (/[A-Z]/.test(pw)) score++;
    if (/[0-9]/.test(pw)) score++;
    if (/[^A-Za-z0-9]/.test(pw)) score++;
    const map = [
        { label: 'Too short', color: 'bg-red-500', pct: 15 },
        { label: 'Weak', color: 'bg-red-400', pct: 30 },
        { label: 'Fair', color: 'bg-amber-400', pct: 60 },
        { label: 'Good', color: 'bg-sky-400', pct: 80 },
        { label: 'Strong', color: 'bg-emerald-500', pct: 100 },
    ];
    return map[score] ?? map[0];
}

// ── Main Modal ────────────────────────────────────────────────────────────────

export default function TeacherFirstLoginModal({
    isOpen, teacherName, teacherEmail, onSuccess,
}: Props) {
    const { tenant } = useTenant();
    const [step, setStep] = useState<1 | 2>(1);
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showNew, setShowNew] = useState(false);
    const [showConfirm, setShowConfirm] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState(false);

    const strength = passwordStrength(newPassword);
    const firstName = teacherName.split(' ')[0] || teacherName;

    const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        setError('');

        if (newPassword.length < 8) {
            setError('Password must be at least 8 characters.');
            return;
        }
        if (newPassword !== confirmPassword) {
            setError('Passwords do not match.');
            return;
        }

        setLoading(true);
        try {
            await api.post(endpoints.auth.completeFirstLogin, {
                new_password: newPassword,
                confirm_password: confirmPassword,
            });
            setSuccess(true);
            // Brief celebration then navigate
            setTimeout(() => {
                onSuccess();
            }, 1800);
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Failed to update password. Try again.');
        } finally {
            setLoading(false);
        }
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-[9999] flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/80 backdrop-blur-md">
            <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-card text-card-foreground border border-border overflow-hidden shadow-2xl">
                <div className="h-1 w-full bg-gradient-to-r from-primary via-sky-500 to-success" />

                <div className="px-6 sm:px-8 pt-7 pb-8">
                    <div className="mb-6">
                        <SkulifyLogo size={36} subtitle={`${tenant.name} · Staff Portal Onboarding`} />
                    </div>

                    {/* Step indicator */}
                    <div className="flex items-center mb-8">
                        <StepDot step={1} current={step} />
                        <StepDot step={2} current={step} />
                    </div>

                    {/* ── STEP 1: Welcome / Info ── */}
                    {step === 1 && (
                        <div>
                            <div className="mb-5">
                                <h2 className="font-display text-foreground text-2xl font-bold mb-1">
                                    Welcome, {firstName}
                                </h2>
                                <p className="text-muted-foreground text-sm leading-relaxed">
                                    Your staff account has been created. Before you access your dashboard,
                                    please review your temporary credentials.
                                </p>
                            </div>

                            <div className="rounded-2xl border border-primary/25 bg-primary/5 p-5 mb-5">
                                <div className="flex items-center gap-2 mb-3">
                                    <KeyRound size={14} className="text-primary" />
                                    <p className="text-primary text-xs font-bold uppercase tracking-wider">
                                        Your Login Credentials
                                    </p>
                                </div>
                                <div className="space-y-3">
                                    <div>
                                        <p className="text-muted-foreground text-[10px] uppercase tracking-wider mb-0.5">Email / Username</p>
                                        <p className="text-foreground text-sm font-semibold font-mono bg-card border border-border px-3 py-2 rounded-lg">
                                            {teacherEmail}
                                        </p>
                                    </div>
                                    <div>
                                        <p className="text-muted-foreground text-[10px] uppercase tracking-wider mb-0.5">Temporary Password</p>
                                        <p className="text-primary text-sm font-semibold font-mono bg-primary/10 px-3 py-2 rounded-lg border border-primary/20">
                                            Set by your administrator
                                        </p>
                                    </div>
                                </div>
                            </div>

                            <div className="flex items-start gap-3 rounded-xl border border-warning/30 bg-warning/10 p-4 mb-6">
                                <AlertTriangle size={16} className="text-warning mt-0.5 shrink-0" />
                                <p className="text-foreground text-xs leading-relaxed">
                                    <span className="font-bold">Security notice:</span> You must set a new personal password before accessing the portal.
                                </p>
                            </div>

                            <button
                                type="button"
                                onClick={() => setStep(2)}
                                className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-sm shadow-sm transition-colors"
                            >
                                Set New Password
                                <ArrowRight size={16} />
                            </button>
                        </div>
                    )}

                    {/* ── STEP 2: Change Password Form ── */}
                    {step === 2 && !success && (
                        <div>
                            <div className="mb-5">
                                <h2 className="font-display text-foreground text-2xl font-bold mb-1">
                                    Create Your Password
                                </h2>
                                <p className="text-muted-foreground text-sm">
                                    Choose a strong password you&apos;ll remember.
                                </p>
                            </div>

                            <form onSubmit={handleSubmit} className="space-y-4">
                                <div>
                                    <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">
                                        New Password
                                    </label>
                                    <div className="relative">
                                        <input
                                            type={showNew ? 'text' : 'password'}
                                            required
                                            value={newPassword}
                                            onChange={(e) => setNewPassword(e.target.value)}
                                            placeholder="Min. 8 characters"
                                            className="w-full px-4 py-3 pr-12 rounded-xl bg-background border border-input text-foreground text-base sm:text-sm placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                                        />
                                        <button type="button" onClick={() => setShowNew(v => !v)}
                                            className="absolute right-4 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                                            {showNew ? <EyeOff size={16} /> : <Eye size={16} />}
                                        </button>
                                    </div>

                                    {newPassword.length > 0 && (
                                        <div className="mt-2">
                                            <div className="h-1 bg-muted rounded-full overflow-hidden">
                                                <div className={`h-full ${strength.color} rounded-full transition-all duration-300`}
                                                    style={{ width: `${strength.pct}%` }} />
                                            </div>
                                            <p className="text-[11px] mt-1 text-muted-foreground">
                                                Strength: <span className="font-semibold text-foreground">{strength.label}</span>
                                            </p>
                                        </div>
                                    )}
                                </div>

                                <div>
                                    <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">
                                        Confirm Password
                                    </label>
                                    <div className="relative">
                                        <input
                                            type={showConfirm ? 'text' : 'password'}
                                            required
                                            value={confirmPassword}
                                            onChange={(e) => setConfirmPassword(e.target.value)}
                                            placeholder="Repeat your password"
                                            className="w-full px-4 py-3 pr-12 rounded-xl bg-background border border-input text-foreground text-base sm:text-sm placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                                        />
                                        <button type="button" onClick={() => setShowConfirm(v => !v)}
                                            className="absolute right-4 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                                            {showConfirm ? <EyeOff size={16} /> : <Eye size={16} />}
                                        </button>
                                    </div>
                                    {confirmPassword.length > 0 && (
                                        <p className={`text-[11px] mt-1 font-medium ${newPassword === confirmPassword ? 'text-success' : 'text-destructive'}`}>
                                            {newPassword === confirmPassword ? 'Passwords match' : 'Passwords do not match'}
                                        </p>
                                    )}
                                </div>

                                {error && (
                                    <div className="flex items-start gap-2.5 px-4 py-3 rounded-xl bg-destructive/10 border border-destructive/25">
                                        <AlertTriangle size={14} className="text-destructive mt-0.5 shrink-0" />
                                        <p className="text-destructive text-xs font-medium">{error}</p>
                                    </div>
                                )}

                                <div className="flex gap-3 pt-1">
                                    <button type="button" onClick={() => { setStep(1); setError(''); }}
                                        className="flex-1 py-3 rounded-xl border border-border text-foreground hover:bg-muted text-sm font-semibold transition-colors">
                                        Back
                                    </button>
                                    <button type="submit" disabled={loading}
                                        className="flex-[2] flex items-center justify-center gap-2 py-3 rounded-xl bg-success hover:bg-success/90 text-success-foreground font-semibold text-sm transition-colors disabled:opacity-60">
                                        {loading ? <SkulifyLoader size="xs" variant="inline" label="Saving..." /> : (
                                            <>
                                                <Lock size={14} /> Set Password
                                            </>
                                        )}
                                    </button>
                                </div>
                            </form>
                        </div>
                    )}

                    {success && (
                        <div className="text-center py-4 space-y-4">
                            <div className="w-16 h-16 rounded-full bg-success/10 border border-success/25 flex items-center justify-center mx-auto">
                                <ShieldCheck size={28} className="text-success" />
                            </div>
                            <h2 className="font-display text-foreground text-xl font-bold">Password Set!</h2>
                            <p className="text-muted-foreground text-sm">
                                Welcome to {tenant.name} on {tenant.platformName}, {firstName}.
                                <br />Redirecting to your dashboard...
                            </p>
                            <SkulifyLoader size="sm" variant="inline" />
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
