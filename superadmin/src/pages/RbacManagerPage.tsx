import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ShieldCheck, Plus, Save, Trash2, CheckCircle2, AlertCircle, X } from 'lucide-react';
import { platformApi, type PermissionItem, type School, type SchoolRole } from '../api';
import { SkulifyLoader } from '../components/SkulifyBrand';

export default function RbacManagerPage() {
  const [searchParams] = useSearchParams();
  const [schools, setSchools] = useState<School[]>([]);
  const [scope, setScope] = useState<string>(searchParams.get('school') || 'global');
  const [roles, setRoles] = useState<SchoolRole[]>([]);
  const [permissions, setPermissions] = useState<PermissionItem[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<string>('');
  const [draftPerms, setDraftPerms] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Create custom role modal
  const [showCreate, setShowCreate] = useState(false);
  const [newRole, setNewRole] = useState({
    name: '',
    base_role: 'admin' as 'admin' | 'teacher' | 'parent' | 'student',
    description: '',
  });

  const loadRoles = async (targetScope: string) => {
    setLoading(true);
    try {
      const [schoolList, permList, roleList] = await Promise.all([
        platformApi.listSchools(),
        platformApi.listPermissions(),
        platformApi.listRoles(targetScope),
      ]);
      setSchools(schoolList);
      setPermissions(permList);
      setRoles(roleList);
      const first = roleList.find((r) => r.id === selectedRoleId) || roleList[0];
      if (first) {
        setSelectedRoleId(first.id);
        setDraftPerms(first.permissions || []);
      } else {
        setSelectedRoleId('');
        setDraftPerms([]);
      }
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Failed to load RBAC matrix.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRoles(scope);
  }, [scope]);

  const activeRole = roles.find((r) => r.id === selectedRoleId);

  const handleSelectRole = (role: SchoolRole) => {
    setSelectedRoleId(role.id);
    setDraftPerms(role.permissions || []);
    setFeedback(null);
  };

  const togglePerm = (code: string) => {
    setDraftPerms((prev) => (prev.includes(code) ? prev.filter((p) => p !== code) : [...prev, code]));
  };

  const handleSaveRolePermissions = async () => {
    if (!activeRole) return;
    setSaving(true);
    setFeedback(null);
    try {
      await platformApi.updateRole(activeRole.id, { permissions: draftPerms });
      setFeedback({ type: 'success', text: `Updated permissions for "${activeRole.name}".` });
      await loadRoles(scope);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Failed to save permissions.' });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await platformApi.createRole({
        name: newRole.name,
        slug: newRole.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
        base_role: newRole.base_role,
        description: newRole.description,
        school: scope === 'global' ? null : scope,
        permissions: ['students.view'],
      });
      setShowCreate(false);
      setNewRole({ name: '', base_role: 'admin', description: '' });
      setSelectedRoleId(created.id);
      setFeedback({ type: 'success', text: `Created role "${created.name}".` });
      await loadRoles(scope);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Failed to create role.' });
    }
  };

  const handleDeleteRole = async (role: SchoolRole) => {
    if (role.is_system) return;
    try {
      await platformApi.deleteRole(role.id);
      setFeedback({ type: 'success', text: `Deleted custom role "${role.name}".` });
      await loadRoles(scope);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Failed to delete role.' });
    }
  };

  // Group permissions by module
  const groupedPerms = permissions.reduce<Record<string, PermissionItem[]>>((acc, p) => {
    const key = p.module_display || p.module;
    if (!acc[key]) acc[key] = [];
    acc[key].push(p);
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-foreground tracking-tight">RBAC Roles & Permissions</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Configure Headmaster, School Manager, Bursar, Exam Officer, Teacher, Parent, and Student capabilities.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={scope}
            onChange={(e) => setScope(e.target.value)}
            className="px-3.5 py-2.5 rounded-xl bg-card border border-border text-sm font-semibold text-foreground"
          >
            <option value="global">Global Default Templates</option>
            {schools.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.slug})
              </option>
            ))}
          </select>
          <button
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold shadow-sm"
          >
            <Plus size={14} /> New Role
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2.5 p-4 rounded-2xl border text-xs font-medium ${
            feedback.type === 'success'
              ? 'bg-success/10 border-success/25 text-success'
              : 'bg-destructive/10 border-destructive/25 text-destructive'
          }`}
        >
          {feedback.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
          <span>{feedback.text}</span>
        </div>
      )}

      {loading ? (
        <SkulifyLoader label="Loading RBAC matrix..." />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Role List */}
          <div className="lg:col-span-4 space-y-2">
            {roles.map((role) => (
              <button
                key={role.id}
                onClick={() => handleSelectRole(role)}
                className={`w-full text-left p-4 rounded-2xl border transition-all ${
                  selectedRoleId === role.id
                    ? 'bg-primary/10 border-primary/40 shadow-sm'
                    : 'bg-card border-border hover:border-primary/30'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sm text-foreground">{role.name}</span>
                  <span className="px-2 py-0.5 rounded-full bg-muted text-muted-foreground text-[10px] font-bold uppercase">
                    {role.base_role}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{role.description}</p>
                <div className="flex items-center justify-between mt-2 text-[11px] text-muted-foreground tabular-nums">
                  <span>{role.permissions.length} permissions</span>
                  <span>{role.users_count} user(s)</span>
                </div>
              </button>
            ))}
          </div>

          {/* Permission Matrix */}
          <div className="lg:col-span-8">
            {activeRole ? (
              <div className="rounded-2xl bg-card border border-border p-6 shadow-sm space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <ShieldCheck size={18} className="text-primary" />
                      <h2 className="text-lg font-extrabold text-foreground">{activeRole.name}</h2>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">{activeRole.description}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {!activeRole.is_system && (
                      <button
                        onClick={() => handleDeleteRole(activeRole)}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-destructive/10 text-destructive hover:bg-destructive/20 text-xs font-semibold"
                      >
                        <Trash2 size={13} /> Delete
                      </button>
                    )}
                    <button
                      onClick={handleSaveRolePermissions}
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold shadow-sm"
                    >
                      <Save size={13} /> {saving ? 'Saving...' : 'Save Permissions'}
                    </button>
                  </div>
                </div>

                <div className="space-y-5">
                  {Object.entries(groupedPerms).map(([moduleLabel, items]) => (
                    <div key={moduleLabel} className="space-y-2.5">
                      <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                        {moduleLabel}
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {items.map((perm) => {
                          const checked = draftPerms.includes(perm.code);
                          return (
                            <label
                              key={perm.code}
                              className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                                checked
                                  ? 'border-success/35 bg-success/5'
                                  : 'border-border bg-background hover:border-primary/30'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => togglePerm(perm.code)}
                                className="mt-0.5 rounded accent-emerald-500"
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-foreground">{perm.name}</p>
                                <p className="text-[11px] text-muted-foreground mt-0.5">{perm.description}</p>
                                <p className="text-[10px] font-mono text-muted-foreground/80 mt-0.5">{perm.code}</p>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl bg-card border border-border p-10 text-center text-muted-foreground text-sm">
                Select a role on the left to inspect or customize its permissions.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Create Custom Role */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-card border border-border rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl animate-modal-in">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-extrabold text-foreground">Create Custom Role</h2>
              <button onClick={() => setShowCreate(false)} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreateRole} className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">Role Name *</label>
                <input
                  type="text"
                  required
                  value={newRole.name}
                  onChange={(e) => setNewRole({ ...newRole, name: e.target.value })}
                  placeholder="e.g. Vice Principal (Academics)"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-input text-base sm:text-sm text-foreground"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">Base Portal Role</label>
                <select
                  value={newRole.base_role}
                  onChange={(e) => setNewRole({ ...newRole, base_role: e.target.value as any })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-input text-base sm:text-sm text-foreground"
                >
                  <option value="admin">Admin / Management</option>
                  <option value="teacher">Teacher</option>
                  <option value="parent">Parent / Guardian</option>
                  <option value="student">Pupil / Student</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">Description</label>
                <textarea
                  rows={2}
                  value={newRole.description}
                  onChange={(e) => setNewRole({ ...newRole, description: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-xl bg-background border border-input text-base sm:text-sm text-foreground"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2.5 rounded-xl bg-muted text-foreground text-xs font-semibold">
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold">
                  Create Role
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
