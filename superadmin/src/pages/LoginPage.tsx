import { useState } from 'react';
import { ShieldCheck, Lock, Mail, AlertCircle, ArrowRight } from 'lucide-react';
import { platformApi, setAccessToken, type PlatformUser } from '../api';
import { SkulifyMark } from '../components/SkulifyBrand';

export default function LoginPage({ onSuccess }: { onSuccess: (user: PlatformUser) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await platformApi.login(email.trim(), password);
      setAccessToken(res.access);
      localStorage.setItem('skulify_platform_has_session', '1');
      onSuccess(res.user);
    } catch (err: any) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] flex items-center justify-center p-4 bg-background relative overflow-hidden">
      <div className="pointer-events-none absolute -top-28 -left-24 w-96 h-96 rounded-full bg-primary/15 blur-3xl animate-orb-drift" />
      <div className="pointer-events-none absolute -bottom-28 -right-24 w-96 h-96 rounded-full bg-success/15 blur-3xl animate-orb-drift" />

      <div className="w-full max-w-md auth-glass border border-border rounded-3xl p-7 sm:p-8 shadow-2xl relative z-10 animate-modal-in">
        <div className="flex flex-col items-center text-center mb-6">
          <SkulifyMark size={48} />
          {/* <div className="inline-flex items-center gap-1.5 mt-4 px-3 py-1 rounded-full bg-primary/10 border border-primary/25 text-primary text-[11px] font-bold uppercase tracking-wider">
            <ShieldCheck size={13} />
            Isolated Control Plane · Port 5174
          </div> */}
          <h1 className="text-2xl font-extrabold text-foreground mt-3 tracking-tight">
            Skulify Super Admin
          </h1>

        </div>

        {error && (
          <div className="mb-4 flex items-center gap-2.5 p-3.5 rounded-xl bg-destructive/10 border border-destructive/25 text-destructive text-xs font-medium">
            <AlertCircle size={16} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="platform-email" className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">
              Email or Username
            </label>
            <div className="relative">
              <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                id="platform-email"
                name="username"
                type="text"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@skulify.app"
                className="w-full pl-10 pr-4 py-3 rounded-xl bg-background border border-input text-base sm:text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring/30 focus:border-primary"
              />
            </div>
          </div>

          <div>
            <label htmlFor="platform-password" className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">
              Password
            </label>
            <div className="relative">
              <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                id="platform-password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full pl-10 pr-4 py-3 rounded-xl bg-background border border-input text-base sm:text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring/30 focus:border-primary"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn-press w-full py-3 px-4 rounded-xl bg-primary hover:bg-primary/90 disabled:opacity-60 text-primary-foreground font-bold text-sm shadow-md shadow-primary/25 transition-all flex items-center justify-center gap-2"
          >
            {loading ? 'Verifying Platform Access...' : 'Sign In to Control Plane'}
            {!loading && <ArrowRight size={15} />}
          </button>
        </form>


      </div>
    </div>
  );
}
