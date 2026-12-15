import { useEffect, useState } from 'react';
import {
    AlertCircle,
    Calendar,
    Check,
    CheckCircle,
    Eye,
    EyeOff,
    Lock,
    Monitor,
    Moon,
    Palette,
    RefreshCw,
    Save,
    Sun,
    User,
} from 'lucide-react';
import { useTheme, type DensityMode, type ThemeMode } from '../../context/ThemeContext';
import { api, endpoints } from '../../utils/api';
import { useAuth } from '../../context/AuthContext';
import type { Term } from '../../types';
import { getList } from '../../utils/helpers';

type Tab = 'profile' | 'password' | 'appearance' | 'academic';

const INPUT_CLASS =
    'w-full bg-background border border-input rounded-xl px-4 py-2.5 text-base sm:text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary transition-colors';

const LABEL_CLASS =
    'block text-[11px] uppercase tracking-wider text-muted-foreground font-semibold mb-1.5';

export default function Settings() {
    const { user } = useAuth();
    const { theme, density, setTheme, setDensity } = useTheme();
    const [activeTab, setActiveTab] = useState<Tab>('profile');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');

    const [profileForm, setProfileForm] = useState({
        first_name: user?.first_name || '',
        middle_name: user?.middle_name || '',
        last_name: user?.last_name || '',
        phone: user?.phone || '',
        date_of_birth: user?.date_of_birth || '',
        address: user?.address || '',
    });

    const [pwdForm, setPwdForm] = useState({
        old_password: '',
        new_password: '',
        confirm_password: '',
    });
    const [showOldPwd, setShowOldPwd] = useState(false);
    const [showNewPwd, setShowNewPwd] = useState(false);

    const [terms, setTerms] = useState<Term[]>([]);
    const [refreshingTerms, setRefreshingTerms] = useState(false);

    const isAdmin = user?.role === 'admin';

    const fetchTerms = async () => {
        setRefreshingTerms(true);
        try {
            const res = await api.get<unknown>(endpoints.academics.terms);
            setTerms(getList<Term>(res));
        } catch (err) {
            console.error(err);
        } finally {
            setRefreshingTerms(false);
        }
    };

    useEffect(() => {
        if (isAdmin && activeTab === 'academic') {
            void fetchTerms();
        }
    }, [activeTab, isAdmin]);

    const handleProfileSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setSuccess('');
        setLoading(true);
        try {
            await api.patch(endpoints.auth.profile, profileForm);
            setSuccess('Profile updated successfully.');
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Failed to update profile.');
        } finally {
            setLoading(false);
        }
    };

    const handlePasswordSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setSuccess('');
        if (pwdForm.new_password !== pwdForm.confirm_password) {
            setError('New passwords do not match.');
            return;
        }
        setLoading(true);
        try {
            await api.post(endpoints.auth.changepassword, {
                old_password: pwdForm.old_password,
                new_password: pwdForm.new_password,
            });
            setSuccess('Password changed successfully.');
            setPwdForm({ old_password: '', new_password: '', confirm_password: '' });
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Failed to change password.');
        } finally {
            setLoading(false);
        }
    };

    const handleSetActiveTerm = async (termId: string) => {
        setError('');
        setSuccess('');
        try {
            await api.post(endpoints.academics.setTermCurrent(termId), {});
            setSuccess('Active term updated. Fees auto-billed and notifications dispatched.');
            await fetchTerms();
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Failed to set active term.');
        }
    };

    const themeOptions: { id: ThemeMode; label: string; desc: string; icon: typeof Sun }[] = [
        { id: 'light', label: 'Light', desc: 'Bright, crisp daylight surface', icon: Sun },
        { id: 'dark', label: 'Dark', desc: 'Low-glare deep slate canvas', icon: Moon },
        { id: 'system', label: 'System', desc: 'Follows device preference live', icon: Monitor },
    ];

    return (
        <div className="space-y-6 max-w-screen-md mx-auto">
            <div>
                <h1 className="text-2xl font-extrabold text-foreground tracking-tight">Account Settings</h1>
                <p className="text-muted-foreground text-sm mt-0.5">
                    Configure profile details, password security, theme preferences, and active academic terms.
                </p>
            </div>

            {/* Tabs */}
            <div className="flex gap-1.5 p-1.5 bg-card rounded-2xl border border-border overflow-x-auto shadow-sm">
                {[
                    { key: 'profile' as Tab, label: 'Profile', icon: <User size={15} /> },
                    { key: 'password' as Tab, label: 'Security', icon: <Lock size={15} /> },
                    { key: 'appearance' as Tab, label: 'Appearance', icon: <Palette size={15} /> },
                    ...(isAdmin ? [{ key: 'academic' as Tab, label: 'Academic Term', icon: <Calendar size={15} /> }] : []),
                ].map((t) => (
                    <button
                        key={t.key}
                        type="button"
                        onClick={() => {
                            setActiveTab(t.key);
                            setError('');
                            setSuccess('');
                        }}
                        className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                            activeTab === t.key
                                ? 'bg-primary text-primary-foreground shadow-sm shadow-primary/25'
                                : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                        }`}
                    >
                        {t.icon}
                        <span>{t.label}</span>
                    </button>
                ))}
            </div>

            {error && (
                <div className="flex items-center gap-2.5 p-4 bg-destructive/10 border border-destructive/25 rounded-2xl text-destructive text-xs font-medium">
                    <AlertCircle size={15} className="shrink-0" />
                    <span>{error}</span>
                </div>
            )}
            {success && (
                <div className="flex items-center gap-2.5 p-4 bg-success/10 border border-success/25 rounded-2xl text-success text-xs font-medium animate-fade-in">
                    <CheckCircle size={15} className="shrink-0" />
                    <span>{success}</span>
                </div>
            )}

            {/* Profile Tab */}
            {activeTab === 'profile' && (
                <form onSubmit={handleProfileSubmit} className="bg-card border border-border rounded-2xl p-5 sm:p-6 space-y-4 shadow-sm">
                    <h3 className="text-foreground font-bold text-sm border-b border-border pb-3">Personal Details</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label htmlFor="settings-first-name" className={LABEL_CLASS}>First Name</label>
                            <input
                                id="settings-first-name"
                                type="text"
                                required
                                value={profileForm.first_name}
                                onChange={(e) => setProfileForm({ ...profileForm, first_name: e.target.value })}
                                className={INPUT_CLASS}
                            />
                        </div>
                        <div>
                            <label htmlFor="settings-last-name" className={LABEL_CLASS}>Last Name</label>
                            <input
                                id="settings-last-name"
                                type="text"
                                required
                                value={profileForm.last_name}
                                onChange={(e) => setProfileForm({ ...profileForm, last_name: e.target.value })}
                                className={INPUT_CLASS}
                            />
                        </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label htmlFor="settings-middle-name" className={LABEL_CLASS}>Middle Name (Optional)</label>
                            <input
                                id="settings-middle-name"
                                type="text"
                                value={profileForm.middle_name}
                                onChange={(e) => setProfileForm({ ...profileForm, middle_name: e.target.value })}
                                className={INPUT_CLASS}
                            />
                        </div>
                        <div>
                            <label htmlFor="settings-phone" className={LABEL_CLASS}>Phone Number</label>
                            <input
                                id="settings-phone"
                                type="tel"
                                value={profileForm.phone}
                                onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                                className={INPUT_CLASS}
                            />
                        </div>
                    </div>
                    <div>
                        <label htmlFor="settings-dob" className={LABEL_CLASS}>Date of Birth</label>
                        <input
                            id="settings-dob"
                            type="date"
                            value={profileForm.date_of_birth}
                            onChange={(e) => setProfileForm({ ...profileForm, date_of_birth: e.target.value })}
                            className={INPUT_CLASS}
                        />
                    </div>
                    <div>
                        <label htmlFor="settings-address" className={LABEL_CLASS}>Address</label>
                        <textarea
                            id="settings-address"
                            value={profileForm.address}
                            onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })}
                            rows={3}
                            className={`${INPUT_CLASS} resize-none`}
                        />
                    </div>
                    <button
                        type="submit"
                        disabled={loading}
                        className="btn-press w-full py-3 bg-primary hover:bg-primary/90 disabled:opacity-50 text-primary-foreground font-bold text-sm rounded-xl transition-all shadow-sm flex items-center justify-center gap-2"
                    >
                        <Save size={15} />
                        {loading ? 'Saving...' : 'Save Profile Details'}
                    </button>
                </form>
            )}

            {/* Security Tab */}
            {activeTab === 'password' && (
                <form onSubmit={handlePasswordSubmit} className="bg-card border border-border rounded-2xl p-5 sm:p-6 space-y-4 shadow-sm">
                    <h3 className="text-foreground font-bold text-sm border-b border-border pb-3">Update Password</h3>
                    <div>
                        <label htmlFor="settings-old-pwd" className={LABEL_CLASS}>Current Password</label>
                        <div className="relative">
                            <input
                                id="settings-old-pwd"
                                type={showOldPwd ? 'text' : 'password'}
                                required
                                value={pwdForm.old_password}
                                onChange={(e) => setPwdForm({ ...pwdForm, old_password: e.target.value })}
                                className={`${INPUT_CLASS} pe-10`}
                            />
                            <button
                                type="button"
                                onClick={() => setShowOldPwd((v) => !v)}
                                aria-label={showOldPwd ? 'Hide current password' : 'Show current password'}
                                className="absolute end-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                            >
                                {showOldPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                            </button>
                        </div>
                    </div>
                    <div>
                        <label htmlFor="settings-new-pwd" className={LABEL_CLASS}>New Password</label>
                        <div className="relative">
                            <input
                                id="settings-new-pwd"
                                type={showNewPwd ? 'text' : 'password'}
                                required
                                value={pwdForm.new_password}
                                onChange={(e) => setPwdForm({ ...pwdForm, new_password: e.target.value })}
                                className={`${INPUT_CLASS} pe-10`}
                            />
                            <button
                                type="button"
                                onClick={() => setShowNewPwd((v) => !v)}
                                aria-label={showNewPwd ? 'Hide new password' : 'Show new password'}
                                className="absolute end-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                            >
                                {showNewPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                            </button>
                        </div>
                    </div>
                    <div>
                        <label htmlFor="settings-confirm-pwd" className={LABEL_CLASS}>Confirm New Password</label>
                        <input
                            id="settings-confirm-pwd"
                            type="password"
                            required
                            value={pwdForm.confirm_password}
                            onChange={(e) => setPwdForm({ ...pwdForm, confirm_password: e.target.value })}
                            className={INPUT_CLASS}
                        />
                    </div>
                    <button
                        type="submit"
                        disabled={loading}
                        className="btn-press w-full py-3 bg-primary hover:bg-primary/90 disabled:opacity-50 text-primary-foreground font-bold text-sm rounded-xl transition-all shadow-sm flex items-center justify-center gap-2"
                    >
                        <Lock size={15} />
                        {loading ? 'Updating...' : 'Update Password'}
                    </button>
                </form>
            )}

            {/* Appearance Tab */}
            {activeTab === 'appearance' && (
                <div className="bg-card border border-border rounded-2xl p-5 sm:p-6 space-y-5 shadow-sm">
                    <div className="border-b border-border pb-3">
                        <h3 className="text-foreground font-bold text-sm">Appearance &amp; Theme</h3>
                        <p className="text-muted-foreground text-xs mt-0.5">
                            Changes apply instantly and stay synchronized across all open browser tabs.
                        </p>
                    </div>

                    <div className="space-y-4">
                        <div>
                            <span className={LABEL_CLASS}>Theme Mode</span>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                {themeOptions.map((opt) => {
                                    const Icon = opt.icon;
                                    const active = theme === opt.id;
                                    return (
                                        <button
                                            key={opt.id}
                                            type="button"
                                            onClick={() => setTheme(opt.id)}
                                            className={`p-3.5 text-start border rounded-2xl transition-all ${
                                                active
                                                    ? 'bg-primary/10 border-primary text-foreground shadow-sm'
                                                    : 'bg-background border-border text-muted-foreground hover:text-foreground hover:border-primary/40'
                                            }`}
                                        >
                                            <div className="flex items-center justify-between">
                                                <Icon size={16} className={active ? 'text-primary' : 'text-muted-foreground'} />
                                                {active && <Check size={14} className="text-primary" />}
                                            </div>
                                            <p className="font-bold text-xs text-foreground mt-2">{opt.label}</p>
                                            <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">{opt.desc}</p>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        <div>
                            <label htmlFor="settings-density" className={LABEL_CLASS}>Layout Density</label>
                            <select
                                id="settings-density"
                                value={density}
                                onChange={(e) => setDensity(e.target.value as DensityMode)}
                                className={INPUT_CLASS}
                            >
                                <option value="default">Default Spacing</option>
                                <option value="compact">Compact (Dense tables)</option>
                                <option value="relaxed">Relaxed (Spacious cards)</option>
                            </select>
                        </div>
                    </div>
                </div>
            )}

            {/* Academic Term Configuration (Admin only) */}
            {activeTab === 'academic' && isAdmin && (
                <div className="bg-card border border-border rounded-2xl p-5 sm:p-6 space-y-4 shadow-sm">
                    <div className="flex items-center justify-between border-b border-border pb-3">
                        <h3 className="text-foreground font-bold text-base">Academic Terms</h3>
                        <button
                            type="button"
                            onClick={() => void fetchTerms()}
                            disabled={refreshingTerms}
                            className="p-2 text-muted-foreground hover:text-foreground rounded-xl hover:bg-muted transition-colors"
                            aria-label="Refresh terms"
                        >
                            <RefreshCw size={14} className={refreshingTerms ? 'animate-spin' : ''} />
                        </button>
                    </div>

                    <div className="space-y-3">
                        {terms.map((term) => (
                            <div
                                key={term.id}
                                className={`flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border transition-all ${
                                    term.is_current
                                        ? 'bg-primary/10 border-primary/30'
                                        : 'bg-background border-border hover:border-primary/30'
                                }`}
                            >
                                <div>
                                    <div className="flex items-center gap-2">
                                        <p className="text-foreground font-bold text-sm">{term.name}</p>
                                        {term.is_current && (
                                            <span className="px-2 py-0.5 rounded-full bg-success/15 text-success border border-success/25 text-[10px] font-bold uppercase tracking-wide">
                                                Active
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-muted-foreground text-xs mt-1">Session: {term.academic_year_name}</p>
                                </div>

                                {!term.is_current && (
                                    <button
                                        type="button"
                                        onClick={() => void handleSetActiveTerm(term.id)}
                                        className="flex items-center gap-1.5 px-4 py-2 bg-muted hover:bg-primary hover:text-primary-foreground text-foreground text-xs font-semibold rounded-xl transition-all border border-border"
                                    >
                                        <Check size={12} /> Set Active Term
                                    </button>
                                )}
                            </div>
                        ))}

                        {terms.length === 0 && !refreshingTerms && (
                            <p className="text-muted-foreground text-center py-6 text-sm">No academic terms configured.</p>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
