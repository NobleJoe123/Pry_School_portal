import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Plus, Search, Palette, UserPlus, ExternalLink,
  CheckCircle2, Clock, Ban, X, ShieldCheck, AlertCircle
} from 'lucide-react';
import { platformApi, type School } from '../api';
import { SkulifyLoader, SkulifyMark } from '../components/SkulifyBrand';

export default function SchoolsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [schools, setSchools] = useState<School[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'trial' | 'suspended'>('all');
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Onboard School Modal
  const [showNewModal, setShowNewModal] = useState(searchParams.get('new') === '1');
  const [submittingSchool, setSubmittingSchool] = useState(false);
  const [newSchool, setNewSchool] = useState({
    name: '',
    short_name: '',
    slug: '',
    custom_domain: '',
    motto: 'Excellence, Discipline & Discovery',
    contact_email: '',
    contact_phone: '',
    address: '',
    plan: 'growth' as 'starter' | 'growth' | 'enterprise',
    status: 'active' as 'active' | 'trial' | 'suspended',
  });

  // Onboard Admin Modal
  const [adminTargetSchool, setAdminTargetSchool] = useState<School | null>(null);
  const [submittingAdmin, setSubmittingAdmin] = useState(false);
  const [newAdmin, setNewAdmin] = useState({
    first_name: '',
    last_name: '',
    email: '',
    username: '',
    password: '',
    phone: '',
    role_slug: 'headmaster',
  });

  const loadSchools = async () => {
    setLoading(true);
    try {
      setSchools(await platformApi.listSchools());
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to load schools.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSchools();
  }, []);

  const handleCreateSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingSchool(true);
    setMessage(null);
    try {
      const created = await platformApi.createSchool({
        ...newSchool,
        slug:
          newSchool.slug.trim() ||
          newSchool.name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, ''),
        custom_domain: newSchool.custom_domain.trim() || null,
      });
      setMessage({ type: 'success', text: `Onboarded ${created.name} (${created.slug}) with default RBAC roles.` });
      setShowNewModal(false);
      setSearchParams({});
      setNewSchool({
        name: '', short_name: '', slug: '', custom_domain: '',
        motto: 'Excellence, Discipline & Discovery', contact_email: '',
        contact_phone: '', address: '', plan: 'growth', status: 'active',
      });
      await loadSchools();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to create school.' });
    } finally {
      setSubmittingSchool(false);
    }
  };

  const handleStatusChange = async (school: School, nextStatus: 'active' | 'trial' | 'suspended') => {
    try {
      await platformApi.updateSchoolStatus(school.id, nextStatus);
      setMessage({ type: 'success', text: `Updated ${school.name} status to ${nextStatus}.` });
      await loadSchools();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to update status.' });
    }
  };

  const handleOnboardAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminTargetSchool) return;
    setSubmittingAdmin(true);
    setMessage(null);
    try {
      const res = await platformApi.onboardSchoolAdmin(adminTargetSchool.id, newAdmin);
      setMessage({ type: 'success', text: res.message });
      setAdminTargetSchool(null);
      setNewAdmin({
        first_name: '', last_name: '', email: '', username: '',
        password: '', phone: '', role_slug: 'headmaster',
      });
      await loadSchools();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to onboard administrator.' });
    } finally {
      setSubmittingAdmin(false);
    }
  };

  const filtered = schools.filter((s) => {
    if (statusFilter !== 'all' && s.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        s.name.toLowerCase().includes(q) ||
        s.slug.toLowerCase().includes(q) ||
        (s.custom_domain || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-foreground tracking-tight">Schools Directory</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Onboard schools, assign initial Headmasters/Managers, and control tenant access.
          </p>
        </div>
        <button
          onClick={() => setShowNewModal(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold shadow-sm shadow-primary/20 transition-all self-start"
        >
          <Plus size={14} /> Onboard New School
        </button>
      </div>

      {message && (
        <div
          className={`flex items-center justify-between p-4 rounded-2xl border text-xs font-medium ${
            message.type === 'success'
              ? 'bg-success/10 border-success/25 text-success'
              : 'bg-destructive/10 border-destructive/25 text-destructive'
          }`}
        >
          <div className="flex items-center gap-2">
            {message.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
            <span>{message.text}</span>
          </div>
          <button onClick={() => setMessage(null)} className="opacity-70 hover:opacity-100">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between bg-card border border-border rounded-2xl p-3.5 shadow-sm">
        <div className="relative flex-1 max-w-md">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by school name, slug, or custom domain..."
            className="w-full pl-9 pr-4 py-2 rounded-xl bg-background border border-input text-base sm:text-sm text-foreground focus:outline-none focus:border-primary"
          />
        </div>
        <div className="flex gap-1.5 flex-wrap">
          {(['all', 'active', 'trial', 'suspended'] as const).map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold capitalize transition-colors ${
                statusFilter === st
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-background border border-border text-muted-foreground hover:text-foreground'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Schools Grid */}
      {loading ? (
        <SkulifyLoader label="Loading schools..." />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((school, idx) => (
            <div key={school.id} className={`rounded-2xl bg-card border border-border p-5 shadow-sm flex flex-col gap-4 hover-lift animate-fade-up stagger-${(idx % 4) + 1}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <SkulifyMark
                    size={42}
                    primaryColor={school.branding?.primary_color || '#2563eb'}
                    accentColor={school.branding?.accent_color || '#10b981'}
                    logoUrl={school.branding?.resolved_logo_url}
                  />
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-foreground truncate">{school.name}</h3>
                    <p className="text-xs text-muted-foreground font-mono truncate">
                      slug: {school.slug} {school.custom_domain ? `· ${school.custom_domain}` : ''}
                    </p>
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold capitalize shrink-0 ${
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
              </div>

              <p className="text-xs text-muted-foreground line-clamp-2">{school.motto} · {school.address}</p>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl bg-background border border-border p-2.5 text-center">
                  <p className="text-lg font-extrabold text-foreground tabular-nums">{school.students_count}</p>
                  <p className="text-[11px] text-muted-foreground">Pupils</p>
                </div>
                <div className="rounded-xl bg-background border border-border p-2.5 text-center">
                  <p className="text-lg font-extrabold text-foreground tabular-nums">{school.teachers_count}</p>
                  <p className="text-[11px] text-muted-foreground">Teachers</p>
                </div>
                <div className="rounded-xl bg-background border border-border p-2.5 text-center">
                  <p className="text-sm font-extrabold text-primary uppercase mt-1">{school.plan}</p>
                  <p className="text-[11px] text-muted-foreground">Plan</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border">
                <Link
                  to={`/branding?school=${school.id}`}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors"
                >
                  <Palette size={13} /> Customize UI/UX
                </Link>
                <button
                  onClick={() => setAdminTargetSchool(school)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-background border border-border text-foreground hover:bg-muted text-xs font-semibold transition-colors"
                >
                  <UserPlus size={13} /> Add Headmaster
                </button>
                <Link
                  to={`/rbac?school=${school.id}`}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-background border border-border text-foreground hover:bg-muted text-xs font-semibold transition-colors"
                >
                  <ShieldCheck size={13} /> RBAC
                </Link>
                <a
                  href={`http://localhost:5173/?school=${school.slug}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-semibold text-primary hover:underline ml-auto"
                >
                  Preview <ExternalLink size={11} />
                </a>
                {school.status !== 'suspended' ? (
                  <button
                    onClick={() => handleStatusChange(school, 'suspended')}
                    className="px-2.5 py-1.5 rounded-lg bg-destructive/10 text-destructive hover:bg-destructive/20 text-[11px] font-semibold"
                  >
                    Suspend
                  </button>
                ) : (
                  <button
                    onClick={() => handleStatusChange(school, 'active')}
                    className="px-2.5 py-1.5 rounded-lg bg-success/15 text-success hover:bg-success/25 text-[11px] font-semibold"
                  >
                    Reactivate
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal: Onboard New School */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-lg bg-card border border-border rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl max-h-[90dvh] overflow-y-auto animate-modal-in">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-extrabold text-foreground">Onboard New School</h2>
              <button onClick={() => setShowNewModal(false)} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreateSchool} className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">School Name *</label>
                <input
                  type="text"
                  required
                  value={newSchool.name}
                  onChange={(e) => setNewSchool({ ...newSchool, name: e.target.value })}
                  placeholder="e.g. Greenfield Model Academy"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-input text-base sm:text-sm text-foreground"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">Subdomain Slug *</label>
                  <input
                    type="text"
                    required
                    value={newSchool.slug}
                    onChange={(e) => setNewSchool({ ...newSchool, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })}
                    placeholder="greenfield"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-input text-base sm:text-sm text-foreground font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">Custom Domain (Optional)</label>
                  <input
                    type="text"
                    value={newSchool.custom_domain}
                    onChange={(e) => setNewSchool({ ...newSchool, custom_domain: e.target.value })}
                    placeholder="portal.greenfield.edu.ng"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-input text-base sm:text-sm text-foreground"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">Motto</label>
                <input
                  type="text"
                  value={newSchool.motto}
                  onChange={(e) => setNewSchool({ ...newSchool, motto: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-input text-base sm:text-sm text-foreground"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">Contact Email</label>
                  <input
                    type="email"
                    value={newSchool.contact_email}
                    onChange={(e) => setNewSchool({ ...newSchool, contact_email: e.target.value })}
                    placeholder="admissions@greenfield.edu"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-input text-base sm:text-sm text-foreground"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">Contact Phone</label>
                  <input
                    type="text"
                    value={newSchool.contact_phone}
                    onChange={(e) => setNewSchool({ ...newSchool, contact_phone: e.target.value })}
                    placeholder="+234 800 123 4567"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-input text-base sm:text-sm text-foreground"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">Plan</label>
                  <select
                    value={newSchool.plan}
                    onChange={(e) => setNewSchool({ ...newSchool, plan: e.target.value as any })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-input text-base sm:text-sm text-foreground"
                  >
                    <option value="starter">Starter</option>
                    <option value="growth">Growth</option>
                    <option value="enterprise">Enterprise</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">Initial Status</label>
                  <select
                    value={newSchool.status}
                    onChange={(e) => setNewSchool({ ...newSchool, status: e.target.value as any })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-input text-base sm:text-sm text-foreground"
                  >
                    <option value="active">Active</option>
                    <option value="trial">Trial</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button type="button" onClick={() => setShowNewModal(false)} className="px-4 py-2.5 rounded-xl bg-muted text-foreground text-xs font-semibold">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingSchool}
                  className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold"
                >
                  {submittingSchool ? 'Onboarding...' : 'Create School Tenant'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Provision School Admin */}
      {adminTargetSchool && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-card border border-border rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl animate-modal-in">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-extrabold text-foreground">Onboard School Administrator</h2>
                <p className="text-xs text-muted-foreground">{adminTargetSchool.name}</p>
              </div>
              <button onClick={() => setAdminTargetSchool(null)} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleOnboardAdmin} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  placeholder="First Name"
                  value={newAdmin.first_name}
                  onChange={(e) => setNewAdmin({ ...newAdmin, first_name: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-input text-base sm:text-sm text-foreground"
                />
                <input
                  type="text"
                  required
                  placeholder="Last Name"
                  value={newAdmin.last_name}
                  onChange={(e) => setNewAdmin({ ...newAdmin, last_name: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-input text-base sm:text-sm text-foreground"
                />
              </div>
              <input
                type="email"
                required
                placeholder="Headmaster Email"
                value={newAdmin.email}
                onChange={(e) => setNewAdmin({ ...newAdmin, email: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-input text-base sm:text-sm text-foreground"
              />
              <input
                type="password"
                required
                minLength={8}
                placeholder="Initial Password (min 8 chars)"
                value={newAdmin.password}
                onChange={(e) => setNewAdmin({ ...newAdmin, password: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-input text-base sm:text-sm text-foreground"
              />
              <select
                value={newAdmin.role_slug}
                onChange={(e) => setNewAdmin({ ...newAdmin, role_slug: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-input text-base sm:text-sm text-foreground"
              >
                <option value="headmaster">Headmaster / Principal</option>
                <option value="school-manager">School Manager</option>
                <option value="bursar">Bursar / Accounts Officer</option>
              </select>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setAdminTargetSchool(null)} className="px-4 py-2.5 rounded-xl bg-muted text-foreground text-xs font-semibold">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingAdmin}
                  className="px-5 py-2.5 rounded-xl bg-success hover:bg-success/90 text-success-foreground text-xs font-bold"
                >
                  {submittingAdmin ? 'Provisioning...' : 'Provision Admin'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
