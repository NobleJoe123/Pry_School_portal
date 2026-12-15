import { useState, type FormEvent } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { Eye, EyeOff, ArrowLeft, Sun, Moon } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useTenant } from '../context/TenantContext';
import type { User, UserRole, EnrollmentStatus } from '../types';
import hero from '../assets/Hero1.jpg';
import SkulifyLogo from '../components/ui/SkulifyLogo';
import SkulifyLoader from '../components/ui/SkulifyLoader';
import EnrollmentPendingModal from '../components/EnrollmentPendingModal';
import EnrollmentAdmissionModal from '../components/EnrollmentAdmissionModal';
import TeacherFirstLoginModal from '../components/TeacherFirstLoginModal';
import ParentAccountSetupModal from '../components/ParentAccountSetupModal';

const ROLE_ROUTES: Record<UserRole, string> = {
  admin: '/dashboard',
  teacher: '/teacher',
  parent: '/parent',
  student: '/student',
};

function LeftPanel() {
  const { tenant } = useTenant();
  const roles: { label: string; color: string }[] = [
    { label: 'Admin', color: 'bg-blue-500/20 text-blue-200 border-blue-400/40' },
    { label: 'Teacher', color: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40' },
    { label: 'Parent', color: 'bg-sky-500/20 text-sky-200 border-sky-400/40' },
    { label: 'Pupil', color: 'bg-white/10 text-slate-200 border-white/25' },
  ];

  return (
    <div className="hidden lg:flex lg:w-1/2 relative flex-col justify-between p-12 overflow-hidden bg-panel-dark">
      <img src={hero} alt="Campus backdrop" className="absolute inset-0 w-full h-full object-cover opacity-40" />
      <div className="absolute inset-0 bg-gradient-to-br from-[#07111f]/90 via-[#0d2142]/80 to-[#06201a]/80" />

      <div className="relative z-10 flex items-center justify-between">
        <SkulifyLogo size={40} subtitle={tenant.name} />
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300 hover:text-white transition-colors"
        >
          <ArrowLeft size={14} /> Home
        </Link>
      </div>

      <div className="relative z-10 space-y-6">
        <h1 className="font-display text-5xl font-black text-white leading-tight">
          Empowering <br />
          <span className="text-gradient-brand italic">Tomorrow&apos;s</span> <br />
          Leaders.
        </h1>
        <p className="text-slate-300 text-sm leading-relaxed max-w-sm">
          Sign in to {tenant.name} on {tenant.platformName} for attendance, scores, fee payments, and term reports.
        </p>
        <div className="flex flex-wrap gap-2 pt-2">
          {roles.map((r) => (
            <span key={r.label} className={`text-xs px-3 py-1.5 rounded-full border font-semibold ${r.color}`}>
              {r.label}
            </span>
          ))}
        </div>
      </div>

      <div className="relative z-10 text-xs text-slate-400">
        {tenant.platformName} · Secure Role-Based Access
      </div>
    </div>
  );
}

export default function Login() {
  const { login, user, refreshUser } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const { tenant } = useTenant();
  const navigate = useNavigate();
  const location = useLocation();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [showPendingModal, setShowPendingModal] = useState(false);
  const [showAdmissionModal, setShowAdmissionModal] = useState(false);
  const [enrollmentStatus, setEnrollmentStatus] = useState<EnrollmentStatus | null>(null);

  const [showTeacherFirstLogin, setShowTeacherFirstLogin] = useState(false);
  const [showParentAccountSetup, setShowParentAccountSetup] = useState(false);
  const [firstLoginUser, setFirstLoginUser] = useState<User | null>(null);

  const from = (location.state as { from?: { pathname: string } })?.from?.pathname;

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const result = await login({ identifier, password });
      const loggedInUser = result.user;
      const status = result.enrollmentStatus;

      if (loggedInUser.role === 'parent' && status) {
        setEnrollmentStatus(status);
        if (status.status === 'pending') {
          setShowPendingModal(true);
          return;
        } else if (status.status === 'denied') {
          setError('Your enrollment request has been denied. Please contact the school administrator.');
          return;
        }
      }

      if (loggedInUser.role === 'parent' && !loggedInUser.first_login_completed) {
        setFirstLoginUser(loggedInUser);
        setShowParentAccountSetup(true);
        return;
      }

      if (loggedInUser.role === 'parent' && status && status.status === 'approved' && status.linked_students_count === 0) {
        setShowAdmissionModal(true);
        return;
      }

      if (loggedInUser.role === 'teacher' && !loggedInUser.first_login_completed) {
        setFirstLoginUser(loggedInUser);
        setShowTeacherFirstLogin(true);
        return;
      }

      let destination = from || ROLE_ROUTES[loggedInUser.role];
      const isAdminRoute = ['/dashboard', '/students', '/teachers', '/parents', '/classes', '/academics', '/finance', '/attendance', '/reports'].some((p) => destination.startsWith(p));
      const isTeacherRoute = destination.startsWith('/teacher');
      const isParentRoute = destination.startsWith('/parent');
      const isStudentRoute = destination.startsWith('/student');

      if (loggedInUser.role === 'admin' && (isTeacherRoute || isParentRoute || isStudentRoute)) {
        destination = ROLE_ROUTES.admin;
      } else if (loggedInUser.role === 'teacher' && (isAdminRoute || isParentRoute || isStudentRoute)) {
        destination = ROLE_ROUTES.teacher;
      } else if (loggedInUser.role === 'parent' && (isAdminRoute || isTeacherRoute || isStudentRoute)) {
        destination = ROLE_ROUTES.parent;
      } else if (loggedInUser.role === 'student' && (isAdminRoute || isTeacherRoute || isParentRoute)) {
        destination = ROLE_ROUTES.student;
      }

      navigate(destination, { replace: true });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Login failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-background text-foreground">
      <LeftPanel />

      <div className="flex-1 flex items-center justify-center p-5 sm:p-8 relative">
        <div className="absolute top-4 right-4 flex items-center gap-2">
          <Link
            to="/"
            className="lg:hidden px-3 py-2 rounded-xl bg-card border border-border text-xs font-semibold text-muted-foreground hover:text-foreground"
          >
            Home
          </Link>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="p-2 rounded-xl bg-card border border-border text-muted-foreground hover:text-foreground"
          >
            {isDark ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </div>

        <div className="w-full max-w-md auth-glass rounded-3xl p-6 sm:p-8 animate-modal-in">
          <div className="lg:hidden mb-6">
            <SkulifyLogo size={36} subtitle={tenant.name} />
          </div>

          <div className="mb-7">
            <h2 className="font-display text-3xl font-bold text-foreground mb-1.5">Sign in</h2>
            <p className="text-muted-foreground text-sm">
              Pupils use Admission Number; Parents &amp; Staff use Email or Username.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-identifier" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">
                Admission No / Email / Username
              </label>
              <input
                id="login-identifier"
                name="username"
                type="text"
                autoComplete="username"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="e.g. ADM2026001 or parent@example.com"
                className="w-full px-4 py-3 rounded-xl border border-input bg-card text-foreground text-base sm:text-sm placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors"
              />
            </div>

            <div>
              <div className="flex justify-between items-center mb-1.5">
                <label htmlFor="login-password" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Password
                </label>
                <Link to="/forgot-password" className="text-xs text-primary hover:underline font-medium">
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <input
                  id="login-password"
                  name="password"
                  type={showPw ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-4 py-3 pr-12 rounded-xl border border-input bg-card text-foreground text-base sm:text-sm placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPw(!showPw)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                >
                  {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            {error && (
              <div className="px-4 py-3 rounded-xl bg-destructive/10 border border-destructive/25 text-destructive text-xs font-medium">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 rounded-xl font-semibold text-sm text-primary-foreground bg-primary hover:bg-primary/90 disabled:opacity-60 transition-all shadow-sm flex items-center justify-center gap-2"
            >
              {loading ? <SkulifyLoader size="xs" variant="inline" label="Signing in..." /> : 'Sign In'}
            </button>
          </form>

          <div className="flex items-center gap-3 my-6">
            <div className="flex-1 h-px bg-border" />
            <span className="text-xs text-muted-foreground font-medium">OR</span>
            <div className="flex-1 h-px bg-border" />
          </div>

          <div className="text-center space-y-2 text-sm text-muted-foreground">
            <p>
              Applying for admission?{' '}
              <Link to="/enrol" className="text-primary hover:underline font-semibold">
                Enrol Now
              </Link>
            </p>
            <p className="text-xs">
              School Administrator?{' '}
              <Link to="/admin/login" className="text-success hover:underline font-semibold">
                Admin Login
              </Link>
            </p>
          </div>
        </div>
      </div>

      <EnrollmentPendingModal isOpen={showPendingModal} onClose={() => setShowPendingModal(false)} />
      {user && (
        <EnrollmentAdmissionModal
          isOpen={showAdmissionModal}
          parentId={user.id}
          onSuccess={() => {
            setShowAdmissionModal(false);
            navigate('/parent', { replace: true });
          }}
        />
      )}

      {firstLoginUser && showTeacherFirstLogin && (
        <TeacherFirstLoginModal
          isOpen={showTeacherFirstLogin}
          teacherName={firstLoginUser.full_name}
          teacherEmail={firstLoginUser.email}
          onSuccess={() => {
            setShowTeacherFirstLogin(false);
            navigate(ROLE_ROUTES.teacher, { replace: true });
          }}
        />
      )}

      {firstLoginUser && showParentAccountSetup && (
        <ParentAccountSetupModal
          isOpen={showParentAccountSetup}
          parentName={firstLoginUser.full_name}
          parentEmail={firstLoginUser.email}
          currentUsername={firstLoginUser.username}
          onSuccess={async () => {
            await refreshUser();
            setShowParentAccountSetup(false);
            if (enrollmentStatus && enrollmentStatus.linked_students_count === 0) {
              setShowAdmissionModal(true);
            } else {
              navigate(ROLE_ROUTES.parent, { replace: true });
            }
          }}
        />
      )}
    </div>
  );
}
