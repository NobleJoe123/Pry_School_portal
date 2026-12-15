import { useState, type FormEvent } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Eye, EyeOff, ShieldCheck, ArrowLeft, Sun, Moon } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useTenant } from '../context/TenantContext';
import SkulifyLogo from '../components/ui/SkulifyLogo';
import SkulifyLoader from '../components/ui/SkulifyLoader';

export default function AdminLogin() {
  const { login } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const { tenant } = useTenant();
  const navigate = useNavigate();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const result = await login({ identifier, password });
      if (result.user.role !== 'admin') {
        throw new Error('Access denied. This portal is for school administrators only.');
      }
      navigate('/dashboard', { replace: true });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex items-center justify-center p-5 relative overflow-hidden">
      <div className="ambient-orb animate-orb-drift pointer-events-none absolute -top-24 -left-24 w-80 h-80 rounded-full bg-primary/15 blur-3xl" />
      <div className="ambient-orb animate-glow-pulse pointer-events-none absolute -bottom-24 -right-24 w-80 h-80 rounded-full bg-success/15 blur-3xl" />

      <button
        type="button"
        onClick={toggleTheme}
        aria-label="Toggle theme"
        className="absolute top-4 right-4 p-2 rounded-xl bg-card border border-border text-muted-foreground hover:text-foreground z-20"
      >
        {isDark ? <Sun size={16} /> : <Moon size={16} />}
      </button>

      <div className="w-full max-w-md relative z-10">
        <div className="text-center mb-7">
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground text-xs font-medium transition-colors mb-5"
          >
            <ArrowLeft size={14} /> Back to User Login
          </Link>
          <div className="flex justify-center mb-3">
            <SkulifyLogo size={42} subtitle={`${tenant.name} · Admin Portal`} />
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/10 border border-primary/20 text-primary text-xs font-semibold mt-2">
            <ShieldCheck size={14} /> Authorized Administration Only
          </div>
        </div>

        <div className="auth-glass rounded-3xl p-6 sm:p-8 animate-modal-in">
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="admin-identifier" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">
                Username or Email
              </label>
              <input
                id="admin-identifier"
                name="username"
                type="text"
                autoComplete="username"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="admin@school.edu.ng"
                className="w-full px-4 py-3 rounded-xl bg-card border border-input text-foreground text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors"
              />
            </div>

            <div>
              <label htmlFor="admin-password" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  id="admin-password"
                  name="password"
                  type={showPw ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-4 py-3 pr-12 rounded-xl bg-card border border-input text-foreground text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPw(!showPw)}
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                >
                  {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            {error && (
              <div className="p-3.5 rounded-xl bg-destructive/10 border border-destructive/25 text-destructive text-xs font-medium">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-sm transition-all disabled:opacity-50 flex items-center justify-center gap-2 shadow-sm"
            >
              {loading ? <SkulifyLoader size="xs" variant="inline" label="Authenticating..." /> : 'Access Admin Dashboard'}
            </button>
          </form>
        </div>

        <p className="text-center text-muted-foreground text-[11px] mt-6">
          {tenant.platformName} · &copy; {new Date().getFullYear()}
        </p>
      </div>
    </div>
  );
}
