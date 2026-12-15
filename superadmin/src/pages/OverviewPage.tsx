import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2, Users, GraduationCap, ShieldCheck, Palette,
  Plus, ExternalLink, CheckCircle2, Clock, Ban, RefreshCw
} from 'lucide-react';
import { platformApi, type PlatformOverview } from '../api';
import { SkulifyLoader, SkulifyMark } from '../components/SkulifyBrand';

export default function OverviewPage() {
  const [data, setData] = useState<PlatformOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      setData(await platformApi.getOverview());
    } catch (err: any) {
      setError(err.message || 'Failed to load platform metrics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading) {
    return <SkulifyLoader label="Loading Skulify multi-tenant telemetry..." />;
  }

  const kpis = [
    { label: 'Onboarded Schools', value: data?.total_schools ?? 0, sub: `${data?.active_schools ?? 0} active · ${data?.trial_schools ?? 0} trial`, icon: Building2, tone: 'text-primary bg-primary/15' },
    { label: 'Total Pupils', value: data?.total_students ?? 0, sub: 'Across all active tenants', icon: GraduationCap, tone: 'text-success bg-success/15' },
    { label: 'Staff & Parents', value: (data?.total_teachers ?? 0) + (data?.total_parents ?? 0), sub: `${data?.total_teachers ?? 0} teachers · ${data?.total_parents ?? 0} parents`, icon: Users, tone: 'text-primary bg-primary/15' },
    { label: 'RBAC Roles Defined', value: data?.total_roles ?? 0, sub: `${data?.suspended_schools ?? 0} suspended school(s)`, icon: ShieldCheck, tone: 'text-warning bg-warning/15' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-foreground tracking-tight">Platform Overview</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Monitor onboarded schools, tenant branding, and RBAC templates across Skulify.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={load}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-card border border-border text-xs font-semibold text-foreground hover:bg-muted transition-colors"
          >
            <RefreshCw size={14} /> Refresh
          </button>
          <Link
            to="/schools?new=1"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold shadow-sm shadow-primary/20 transition-all"
          >
            <Plus size={14} /> Onboard School
          </Link>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-destructive/10 border border-destructive/25 text-destructive text-xs font-medium">
          {error}
        </div>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((kpi, idx) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className={`rounded-2xl bg-card border border-border p-5 shadow-sm hover-lift animate-fade-up stagger-${idx + 1}`}>
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold text-muted-foreground">{kpi.label}</span>
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${kpi.tone}`}>
                  <Icon size={17} />
                </div>
              </div>
              <p className="text-3xl font-extrabold text-foreground tabular-nums">{kpi.value.toLocaleString()}</p>
              <p className="text-xs text-muted-foreground mt-1.5 tabular-nums">{kpi.sub}</p>
            </div>
          );
        })}
      </div>

      {/* Recent Onboarded Schools */}
      <div className="rounded-2xl bg-card border border-border shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-border flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-foreground">Onboarded Schools</h2>
            <p className="text-xs text-muted-foreground">Jump directly to UI/UX customization or open any school portal</p>
          </div>
          <Link to="/schools" className="text-xs font-semibold text-primary hover:underline">
            Manage All Schools →
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="text-left px-6 py-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">School</th>
                <th className="text-left px-6 py-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Status</th>
                <th className="text-left px-6 py-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Plan</th>
                <th className="text-right px-6 py-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Pupils / Users</th>
                <th className="text-right px-6 py-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {(data?.recent_schools || []).map((school) => (
                <tr key={school.id} className="hover:bg-muted/35 transition-colors">
                  <td className="px-6 py-3.5">
                    <div className="flex items-center gap-3">
                      <SkulifyMark
                        size={34}
                        primaryColor={school.branding?.primary_color || '#2563eb'}
                        accentColor={school.branding?.accent_color || '#10b981'}
                        logoUrl={school.branding?.resolved_logo_url}
                      />
                      <div>
                        <p className="font-semibold text-foreground">{school.name}</p>
                        <p className="text-xs text-muted-foreground font-mono">
                          {school.custom_domain || `${school.slug}.skulify.app`}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-3.5">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold capitalize ${
                        school.status === 'active'
                          ? 'bg-success/15 text-success'
                          : school.status === 'trial'
                          ? 'bg-warning/15 text-warning'
                          : 'bg-destructive/15 text-destructive'
                      }`}
                    >
                      {school.status === 'active' && <CheckCircle2 size={11} />}
                      {school.status === 'trial' && <Clock size={11} />}
                      {school.status === 'suspended' && <Ban size={11} />}
                      {school.status}
                    </span>
                  </td>
                  <td className="px-6 py-3.5 text-xs font-semibold uppercase text-muted-foreground">{school.plan}</td>
                  <td className="px-6 py-3.5 text-right tabular-nums text-xs">
                    <span className="font-bold text-foreground">{school.students_count}</span>
                    <span className="text-muted-foreground"> / {school.users_count}</span>
                  </td>
                  <td className="px-6 py-3.5 text-right">
                    <div className="inline-flex items-center gap-2">
                      <Link
                        to={`/branding?school=${school.id}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground text-xs font-semibold transition-colors"
                      >
                        <Palette size={12} /> Customize UI
                      </Link>
                      <a
                        href={`http://localhost:5173/?school=${school.slug}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-background border border-border text-muted-foreground hover:text-foreground text-xs font-semibold transition-colors"
                      >
                        Portal <ExternalLink size={11} />
                      </a>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
