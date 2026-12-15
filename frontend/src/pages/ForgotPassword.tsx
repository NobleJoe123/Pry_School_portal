import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
    Mail, KeyRound, Lock, Eye, EyeOff,
    ArrowLeft, CheckCircle, ArrowRight, ShieldCheck, RefreshCw, Sun, Moon
} from 'lucide-react';
import { api, endpoints } from '../utils/api';
import { useTheme } from '../context/ThemeContext';
import { useTenant } from '../context/TenantContext';
import SkulifyLogo from '../components/ui/SkulifyLogo';
import SkulifyLoader from '../components/ui/SkulifyLoader';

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

function StepIndicator({ current }: { current: 1 | 2 | 3 }) {
    const steps = [
        { n: 1, label: 'Email' },
        { n: 2, label: 'Verify' },
        { n: 3, label: 'Reset' },
    ];
    return (
        <div className="flex items-center justify-center mb-8">
            {steps.map((s, i) => (
                <div key={s.n} className="flex items-center">
                    <div className="flex flex-col items-center gap-1">
                        <div
                            className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold tabular-nums transition-all ${
                                current > s.n
                                    ? 'bg-success text-success-foreground'
                                    : current === s.n
                                        ? 'bg-primary text-primary-foreground shadow-sm'
                                        : 'bg-muted text-muted-foreground border border-border'
                            }`}
                        >
                            {current > s.n ? <CheckCircle size={14} /> : s.n}
                        </div>
                        <span
                            className={`text-[10px] font-semibold uppercase tracking-wider ${
                                current === s.n ? 'text-primary' : current > s.n ? 'text-success' : 'text-muted-foreground'
                            }`}
                        >
                            {s.label}
                        </span>
                    </div>
                    {i < steps.length - 1 && (
                        <div className={`w-14 sm:w-16 h-0.5 mx-2 mb-4 transition-all ${current > s.n ? 'bg-success' : 'bg-border'}`} />
                    )}
                </div>
            ))}
        </div>
    );
}

export default function ForgotPassword() {
    const navigate = useNavigate();
    const { isDark, toggleTheme } = useTheme();
    const { tenant } = useTenant();

    const [step, setStep] = useState<1 | 2 | 3>(1);
    const [email, setEmail] = useState('');
    const [otp, setOtp] = useState(['', '', '', '', '', '']);
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showNew, setShowNew] = useState(false);
    const [showConfirm, setShowConfirm] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [debugOtp, setDebugOtp] = useState('');
    const [resendCooldown, setResendCooldown] = useState(0);
    const [success, setSuccess] = useState(false);

    const strength = passwordStrength(newPassword);
    const otpString = otp.join('');

    const handleOtpChange = (index: number, value: string) => {
        if (!/^\d*$/.test(value)) return;
        const next = [...otp];
        next[index] = value.slice(-1);
        setOtp(next);
        if (value && index < 5) {
            document.getElementById(`otp-${index + 1}`)?.focus();
        }
    };

    const handleOtpKeyDown = (index: number, e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Backspace' && !otp[index] && index > 0) {
            document.getElementById(`otp-${index - 1}`)?.focus();
        }
    };

    const startCooldown = () => {
        setResendCooldown(60);
        const timer = setInterval(() => {
            setResendCooldown((prev) => {
                if (prev <= 1) {
                    clearInterval(timer);
                    return 0;
                }
                return prev - 1;
            });
        }, 1000);
    };

    const handleRequestOtp = async (e: FormEvent) => {
        e.preventDefault();
        setError('');
        setLoading(true);
        try {
            const data = await api.post<{ message: string; debug_otp?: string }>(
                endpoints.auth.forgotPassword,
                { email },
                { skipAuth: true }
            );
            if (data.debug_otp) {
                setDebugOtp(data.debug_otp);
                setOtp(String(data.debug_otp).split(''));
            }
            setStep(2);
            startCooldown();
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    const handleVerifyOtp = (e: FormEvent) => {
        e.preventDefault();
        setError('');
        if (otpString.length < 6) {
            setError('Please enter the complete 6-digit code.');
            return;
        }
        setStep(3);
    };

    const handleResetPassword = async (e: FormEvent) => {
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
            await api.post(
                endpoints.auth.resetPassword,
                {
                    email,
                    token: otpString,
                    new_password: newPassword,
                    confirm_password: confirmPassword,
                },
                { skipAuth: true }
            );
            setSuccess(true);
            setTimeout(() => navigate('/login'), 2500);
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Invalid or expired code. Please start over.');
        } finally {
            setLoading(false);
        }
    };

    const handleResend = async () => {
        if (resendCooldown > 0) return;
        setError('');
        setLoading(true);
        try {
            const data = await api.post<{ message: string; debug_otp?: string }>(
                endpoints.auth.forgotPassword,
                { email },
                { skipAuth: true }
            );
            if (data.debug_otp) {
                setDebugOtp(data.debug_otp);
                setOtp(String(data.debug_otp).split(''));
            } else {
                setOtp(['', '', '', '', '', '']);
            }
            startCooldown();
        } catch {
            // silent
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen bg-background text-foreground flex items-center justify-center p-4 sm:p-6 relative overflow-hidden">
            <div className="ambient-orb animate-orb-drift pointer-events-none fixed top-0 left-1/2 -translate-x-1/2 w-[560px] h-[280px] rounded-full bg-primary/15 blur-3xl" />

            <button
                type="button"
                onClick={toggleTheme}
                aria-label="Toggle theme"
                className="fixed top-4 right-4 z-20 p-2 rounded-xl bg-card border border-border text-muted-foreground hover:text-foreground"
            >
                {isDark ? <Sun size={16} /> : <Moon size={16} />}
            </button>

            <div className="w-full max-w-md relative z-10">
                <Link
                    to="/login"
                    className="inline-flex items-center gap-2 text-muted-foreground hover:text-foreground text-xs font-semibold mb-6 transition-colors group"
                >
                    <ArrowLeft size={14} className="group-hover:-translate-x-0.5 transition-transform" />
                    Back to Sign In
                </Link>

                <div className="auth-glass rounded-3xl overflow-hidden animate-modal-in">
                    <div className="h-1 bg-gradient-to-r from-primary via-sky-500 to-success" />

                    <div className="px-6 sm:px-8 pt-7 pb-8">
                        <div className="mb-6">
                            <SkulifyLogo size={36} subtitle={`${tenant.name} · Password Recovery`} />
                        </div>

                        {!success ? (
                            <>
                                <StepIndicator current={step} />

                                {step === 1 && (
                                    <div>
                                        <h1 className="font-display text-foreground text-2xl font-bold mb-1.5">
                                            Forgot Password?
                                        </h1>
                                        <p className="text-muted-foreground text-sm mb-6 leading-relaxed">
                                            Enter your registered email and we&apos;ll send a 6-digit recovery code.
                                        </p>

                                        <form onSubmit={handleRequestOtp} className="space-y-4">
                                            <div>
                                                <label htmlFor="recovery-email" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">
                                                    Email Address
                                                </label>
                                                <div className="relative">
                                                    <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                                                    <input
                                                        id="recovery-email"
                                                        name="email"
                                                        type="email"
                                                        autoComplete="email"
                                                        required
                                                        value={email}
                                                        onChange={(e) => setEmail(e.target.value)}
                                                        placeholder="parent@example.com"
                                                        className="w-full pl-10 pr-4 py-3 rounded-xl bg-card border border-input text-foreground text-base sm:text-sm placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors"
                                                    />
                                                </div>
                                            </div>

                                            {error && <ErrorBox message={error} />}

                                            <button
                                                type="submit"
                                                disabled={loading}
                                                className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-sm transition-all disabled:opacity-60"
                                            >
                                                {loading ? (
                                                    <SkulifyLoader size="xs" variant="inline" label="Sending code..." />
                                                ) : (
                                                    <>
                                                        Send Reset Code <ArrowRight size={15} />
                                                    </>
                                                )}
                                            </button>
                                        </form>
                                    </div>
                                )}

                                {step === 2 && (
                                    <div>
                                        <h1 className="font-display text-foreground text-2xl font-bold mb-1.5">
                                            Check Your Email
                                        </h1>
                                        <p className="text-muted-foreground text-sm mb-1">A 6-digit code was sent to</p>
                                        <p className="text-primary text-sm font-semibold font-mono mb-6">{email}</p>

                                        {debugOtp && (
                                            <div className="mb-5 flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-primary/10 border border-primary/20">
                                                <KeyRound size={14} className="text-primary shrink-0" />
                                                <p className="text-primary text-xs">
                                                    <strong>Dev OTP:</strong> <span className="font-mono tracking-widest">{debugOtp}</span>
                                                </p>
                                            </div>
                                        )}

                                        <form onSubmit={handleVerifyOtp} className="space-y-5">
                                            <div>
                                                <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
                                                    Enter 6-digit Code
                                                </label>
                                                <div className="flex gap-2 justify-between">
                                                    {otp.map((digit, i) => (
                                                        <input
                                                            key={i}
                                                            id={`otp-${i}`}
                                                            type="text"
                                                            inputMode="numeric"
                                                            maxLength={1}
                                                            value={digit}
                                                            onChange={(e) => handleOtpChange(i, e.target.value)}
                                                            onKeyDown={(e) => handleOtpKeyDown(i, e)}
                                                            className={`w-11 sm:w-12 h-13 sm:h-14 rounded-xl text-center text-lg sm:text-xl font-bold tabular-nums border transition-colors focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary ${
                                                                digit
                                                                    ? 'bg-primary/10 border-primary/40 text-primary'
                                                                    : 'bg-card border-input text-foreground'
                                                            }`}
                                                        />
                                                    ))}
                                                </div>
                                            </div>

                                            {error && <ErrorBox message={error} />}

                                            <button
                                                type="submit"
                                                className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-sm transition-colors"
                                            >
                                                Verify Code <ArrowRight size={15} />
                                            </button>
                                        </form>

                                        <div className="flex items-center justify-between mt-5 pt-4 border-t border-border">
                                            <p className="text-muted-foreground text-xs">Didn&apos;t receive it?</p>
                                            <button
                                                type="button"
                                                onClick={handleResend}
                                                disabled={resendCooldown > 0 || loading}
                                                className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline disabled:text-muted-foreground disabled:no-underline font-semibold"
                                            >
                                                <RefreshCw size={12} />
                                                {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend Code'}
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {step === 3 && (
                                    <div>
                                        <h1 className="font-display text-foreground text-2xl font-bold mb-1.5">
                                            Create New Password
                                        </h1>
                                        <p className="text-muted-foreground text-sm mb-6 leading-relaxed">
                                            Choose a strong password you haven&apos;t used before.
                                        </p>

                                        <form onSubmit={handleResetPassword} className="space-y-4">
                                            <div>
                                                <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">
                                                    New Password
                                                </label>
                                                <div className="relative">
                                                    <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                                                    <input
                                                        type={showNew ? 'text' : 'password'}
                                                        required
                                                        value={newPassword}
                                                        onChange={(e) => setNewPassword(e.target.value)}
                                                        placeholder="Min. 8 characters"
                                                        className="w-full pl-10 pr-12 py-3 rounded-xl bg-card border border-input text-foreground text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() => setShowNew((v) => !v)}
                                                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                                    >
                                                        {showNew ? <EyeOff size={15} /> : <Eye size={15} />}
                                                    </button>
                                                </div>
                                                {newPassword.length > 0 && (
                                                    <div className="mt-2">
                                                        <div className="h-1 bg-muted rounded-full overflow-hidden">
                                                            <div
                                                                className={`h-full ${strength.color} rounded-full transition-all duration-300`}
                                                                style={{ width: `${strength.pct}%` }}
                                                            />
                                                        </div>
                                                        <p className="text-[11px] mt-1 text-muted-foreground">
                                                            Strength: <span className="text-foreground font-semibold">{strength.label}</span>
                                                        </p>
                                                    </div>
                                                )}
                                            </div>

                                            <div>
                                                <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">
                                                    Confirm Password
                                                </label>
                                                <div className="relative">
                                                    <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                                                    <input
                                                        type={showConfirm ? 'text' : 'password'}
                                                        required
                                                        value={confirmPassword}
                                                        onChange={(e) => setConfirmPassword(e.target.value)}
                                                        placeholder="Repeat your password"
                                                        className="w-full pl-10 pr-12 py-3 rounded-xl bg-card border border-input text-foreground text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() => setShowConfirm((v) => !v)}
                                                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                                    >
                                                        {showConfirm ? <EyeOff size={15} /> : <Eye size={15} />}
                                                    </button>
                                                </div>
                                                {confirmPassword.length > 0 && (
                                                    <p className={`text-[11px] mt-1 font-medium ${newPassword === confirmPassword ? 'text-success' : 'text-destructive'}`}>
                                                        {newPassword === confirmPassword ? 'Passwords match' : 'Passwords do not match'}
                                                    </p>
                                                )}
                                            </div>

                                            {error && <ErrorBox message={error} />}

                                            <div className="flex gap-3 pt-1">
                                                <button
                                                    type="button"
                                                    onClick={() => { setStep(2); setError(''); }}
                                                    className="flex-1 py-3 rounded-xl border border-border text-foreground hover:bg-muted text-sm font-semibold transition-colors"
                                                >
                                                    Back
                                                </button>
                                                <button
                                                    type="submit"
                                                    disabled={loading}
                                                    className="flex-[2] flex items-center justify-center gap-2 py-3 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-sm transition-colors disabled:opacity-60"
                                                >
                                                    {loading ? (
                                                        <SkulifyLoader size="xs" variant="inline" label="Updating..." />
                                                    ) : (
                                                        <>
                                                            <ShieldCheck size={14} /> Reset Password
                                                        </>
                                                    )}
                                                </button>
                                            </div>
                                        </form>
                                    </div>
                                )}
                            </>
                        ) : (
                            <div className="text-center py-6">
                                <div className="w-16 h-16 rounded-full bg-success/10 border border-success/25 flex items-center justify-center mx-auto mb-5">
                                    <CheckCircle size={32} className="text-success" />
                                </div>
                                <h2 className="font-display text-foreground text-2xl font-bold mb-2">Password Reset!</h2>
                                <p className="text-muted-foreground text-sm leading-relaxed mb-6">
                                    Your password has been updated. Redirecting you to sign in...
                                </p>
                                <SkulifyLoader size="sm" variant="inline" />
                            </div>
                        )}
                    </div>
                </div>

                <p className="text-center text-xs text-muted-foreground mt-6">
                    &copy; {new Date().getFullYear()} {tenant.platformName}.
                </p>
            </div>
        </div>
    );
}

function ErrorBox({ message }: { message: string }) {
    return (
        <div className="px-4 py-3 rounded-xl bg-destructive/10 border border-destructive/25 text-destructive text-xs font-medium leading-relaxed">
            {message}
        </div>
    );
}
