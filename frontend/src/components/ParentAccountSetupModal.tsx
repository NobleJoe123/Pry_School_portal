import { useState, type FormEvent } from 'react';
import {
    Lock, Eye, EyeOff, CheckCircle,
    AlertTriangle, ArrowRight, KeyRound, ShieldCheck, AtSign
} from 'lucide-react';
import { api, endpoints } from '../utils/api';
import { useTenant } from '../context/TenantContext';
import SkulifyLogo from './ui/SkulifyLogo';
import SkulifyLoader from './ui/SkulifyLoader';

interface Props {
    isOpen: boolean;
    parentName: string;
    parentEmail: string;
    currentUsername: string;
    onSuccess: () => void | Promise<void>;
}

function passwordStrength(pw: string): { label: string; color: string; pct: number } {
    if (pw.length === 0) return { label: '', color: 'bg-muted', pct: 0 };
    let score = 0;
    if (pw.length >= 8) score++;
    if (/[A-Z]/.test(pw)) score++;
    if (/[0-9]/.test(pw)) score++;
    if (/[^A-Za-z0-9]/.test(pw)) score++;
    const map = [
        { label: 'Too short', color: 'bg-destructive', pct: 15 },
        { label: 'Weak', color: 'bg-destructive', pct: 30 },
        { label: 'Fair', color: 'bg-warning', pct: 60 },
        { label: 'Good', color: 'bg-primary', pct: 80 },
        { label: 'Strong', color: 'bg-success', pct: 100 },
    ];
    return map[score] ?? map[0];
}

export default function ParentAccountSetupModal({
    isOpen,
    parentName,
    parentEmail,
    currentUsername,
    onSuccess,
}: Props) {
    const { tenant } = useTenant();
    const [activeTab, setActiveTab] = useState<'overview' | 'credentials'>('credentials');
    const [username, setUsername] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showNew, setShowNew] = useState(false);
    const [showConfirm, setShowConfirm] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState(false);

    if (!isOpen) return null;

    const strength = passwordStrength(newPassword);
    const firstName = parentName?.split(' ')[0] || 'Parent';

    const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        setError('');

        const trimmedUsername = username.trim();
        if (trimmedUsername.length < 3) {
            setError('Username must be at least 3 characters.');
            return;
        }
        if (!/^[A-Za-z0-9._-]+$/.test(trimmedUsername)) {
            setError('Username may only contain letters, numbers, dots, underscores, and hyphens.');
            return;
        }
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
                username: trimmedUsername,
                new_password: newPassword,
                confirm_password: confirmPassword,
            });
            setSuccess(true);
            await onSuccess();
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Failed to complete account setup. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[9999] flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/80 backdrop-blur-md">
            <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-card text-card-foreground border border-border overflow-hidden shadow-2xl">
                <div className="h-1 w-full bg-gradient-to-r from-primary via-sky-500 to-success" />

                <div className="px-6 sm:px-8 pt-6 pb-8">
                    <div className="mb-5">
                        <SkulifyLogo size={36} subtitle={`${tenant.name} · Account Setup Required`} />
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-muted border border-border mb-5">
                        <button
                            type="button"
                            onClick={() => setActiveTab('credentials')}
                            className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 ${
                                activeTab === 'credentials'
                                    ? 'bg-primary text-primary-foreground shadow-sm'
                                    : 'text-muted-foreground hover:text-foreground'
                            }`}
                        >
                            <Lock size={13} /> Account Setup
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('overview')}
                            className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 ${
                                activeTab === 'overview'
                                    ? 'bg-primary text-primary-foreground shadow-sm'
                                    : 'text-muted-foreground hover:text-foreground'
                            }`}
                        >
                            <KeyRound size={13} /> Temp Info
                        </button>
                    </div>

                    {activeTab === 'overview' && (
                        <div className="space-y-4">
                            <div>
                                <h2 className="font-display text-foreground text-xl font-bold mb-1">Welcome, {firstName}</h2>
                                <p className="text-muted-foreground text-xs leading-relaxed">
                                    You signed in with temporary credentials issued after your child&apos;s Admission Enrolment Exam.
                                    Switch to <strong className="text-primary">Account Setup</strong> to set your permanent username and password before entering your dashboard.
                                </p>
                            </div>

                            <div className="rounded-2xl border border-border bg-background p-4 space-y-3">
                                <div>
                                    <p className="text-muted-foreground text-[10px] uppercase tracking-wider mb-0.5">Registered Email</p>
                                    <p className="text-foreground text-xs font-mono">{parentEmail}</p>
                                </div>
                                <div>
                                    <p className="text-muted-foreground text-[10px] uppercase tracking-wider mb-0.5">Current Temporary Username</p>
                                    <p className="text-primary text-xs font-mono font-semibold">{currentUsername}</p>
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={() => setActiveTab('credentials')}
                                className="w-full py-3 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-sm transition-colors flex items-center justify-center gap-2"
                            >
                                Proceed to Account Setup <ArrowRight size={15} />
                            </button>
                        </div>
                    )}

                    {activeTab === 'credentials' && !success && (
                        <form onSubmit={handleSubmit} className="space-y-4">
                            <div>
                                <h2 className="font-display text-foreground text-xl font-bold mb-1">
                                    Complete Your Account Setup
                                </h2>
                                <p className="text-muted-foreground text-xs leading-relaxed">
                                    Replace temporary username (<span className="text-primary font-mono">{currentUsername}</span>) and create a new password.
                                </p>
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">
                                    New Username
                                </label>
                                <div className="relative">
                                    <AtSign size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                                    <input
                                        type="text"
                                        required
                                        value={username}
                                        onChange={(e) => setUsername(e.target.value)}
                                        placeholder="e.g. jane.okafor"
                                        className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-background border border-input text-foreground text-base sm:text-sm placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                                    />
                                </div>
                            </div>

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
                                        placeholder="Minimum 8 characters"
                                        className="w-full px-4 py-2.5 pr-10 rounded-xl bg-background border border-input text-foreground text-base sm:text-sm placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowNew(!showNew)}
                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                    >
                                        {showNew ? <EyeOff size={16} /> : <Eye size={16} />}
                                    </button>
                                </div>
                                {newPassword && (
                                    <div className="mt-1.5 flex items-center gap-2">
                                        <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
                                            <div className={`h-full transition-all ${strength.color}`} style={{ width: `${strength.pct}%` }} />
                                        </div>
                                        <span className="text-[11px] text-muted-foreground font-semibold">{strength.label}</span>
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
                                        placeholder="Re-enter new password"
                                        className="w-full px-4 py-2.5 pr-10 rounded-xl bg-background border border-input text-foreground text-base sm:text-sm placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowConfirm(!showConfirm)}
                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                    >
                                        {showConfirm ? <EyeOff size={16} /> : <Eye size={16} />}
                                    </button>
                                </div>
                            </div>

                            {error && (
                                <div className="flex items-start gap-2 p-3 rounded-xl bg-destructive/10 border border-destructive/25 text-destructive text-xs font-medium">
                                    <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                                    <span>{error}</span>
                                </div>
                            )}

                            <button
                                type="submit"
                                disabled={loading}
                                className="w-full py-3 rounded-xl bg-success hover:bg-success/90 disabled:opacity-50 text-success-foreground font-semibold text-sm transition-colors flex items-center justify-center gap-2 shadow-sm"
                            >
                                {loading ? (
                                    <SkulifyLoader size="xs" variant="inline" label="Saving Setup..." />
                                ) : (
                                    <>
                                        <ShieldCheck size={16} /> Save &amp; Continue to Dashboard
                                    </>
                                )}
                            </button>
                        </form>
                    )}

                    {success && (
                        <div className="text-center py-6 space-y-3">
                            <div className="w-14 h-14 mx-auto rounded-full bg-success/10 text-success flex items-center justify-center">
                                <CheckCircle size={30} />
                            </div>
                            <h3 className="text-lg font-bold text-foreground">Account Setup Complete!</h3>
                            <p className="text-xs text-muted-foreground">Taking you to your parent dashboard...</p>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
