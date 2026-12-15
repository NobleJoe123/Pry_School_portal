import { useEffect, useState } from 'react';
import { ShieldCheck, Plus, Save, Trash2, CheckCircle, AlertCircle, X } from 'lucide-react';
import { api } from '../../utils/api';
import { getList } from '../../utils/helpers';
import SkulifyLoader from '../../components/ui/SkulifyLoader';

interface PermissionItem {
    id: string;
    code: string;
    name: string;
    module: string;
    module_display: string;
    description: string;
}

interface SchoolRole {
    id: string;
    name: string;
    slug: string;
    base_role: 'admin' | 'teacher' | 'parent' | 'student';
    description: string;
    is_system: boolean;
    permissions: string[];
    users_count: number;
}

export default function RolesPage() {
    const [roles, setRoles] = useState<SchoolRole[]>([]);
    const [permissions, setPermissions] = useState<PermissionItem[]>([]);
    const [selectedId, setSelectedId] = useState('');
    const [draftPerms, setDraftPerms] = useState<string[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
    const [showCreate, setShowCreate] = useState(false);
    const [newRole, setNewRole] = useState({ name: '', base_role: 'admin' as SchoolRole['base_role'], description: '' });

    const loadData = async () => {
        setLoading(true);
        try {
            const [rolesRes, permsRes] = await Promise.all([
                api.get<any>('/tenant/roles/'),
                api.get<PermissionItem[]>('/tenant/permissions/'),
            ]);
            const list = getList<SchoolRole>(rolesRes);
            setRoles(list);
            setPermissions(Array.isArray(permsRes) ? permsRes : []);
            const current = list.find((r) => r.id === selectedId) || list[0];
            if (current) {
                setSelectedId(current.id);
                setDraftPerms(current.permissions || []);
            }
        } catch (err: any) {
            setFeedback({ type: 'error', text: err.message || 'Failed to load roles & permissions.' });
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadData();
    }, []);

    const activeRole = roles.find((r) => r.id === selectedId);

    const handleSelect = (role: SchoolRole) => {
        setSelectedId(role.id);
        setDraftPerms(role.permissions || []);
        setFeedback(null);
    };

    const togglePerm = (code: string) => {
        setDraftPerms((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]));
    };

    const handleSave = async () => {
        if (!activeRole) return;
        setSaving(true);
        setFeedback(null);
        try {
            await api.patch(`/tenant/roles/${activeRole.id}/`, { permissions: draftPerms });
            setFeedback({ type: 'success', text: `Updated permissions for "${activeRole.name}".` });
            await loadData();
        } catch (err: any) {
            setFeedback({ type: 'error', text: err.message || 'Failed to save role permissions.' });
        } finally {
            setSaving(false);
        }
    };

    const handleCreate = async (e: React.FormEvent) => {
        e.preventDefault();
        try {
            const created = await api.post<SchoolRole>('/tenant/roles/', {
                name: newRole.name,
                slug: newRole.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
                base_role: newRole.base_role,
                description: newRole.description,
                permissions: ['students.view'],
            });
            setShowCreate(false);
            setNewRole({ name: '', base_role: 'admin', description: '' });
            setSelectedId(created.id);
            setFeedback({ type: 'success', text: `Created custom role "${created.name}".` });
            await loadData();
        } catch (err: any) {
            setFeedback({ type: 'error', text: err.message || 'Failed to create role.' });
        }
    };

    const handleDelete = async (role: SchoolRole) => {
        if (role.is_system) return;
        try {
            await api.delete(`/tenant/roles/${role.id}/`);
            setFeedback({ type: 'success', text: `Deleted role "${role.name}".` });
            await loadData();
        } catch (err: any) {
            setFeedback({ type: 'error', text: err.message || 'Failed to delete role.' });
        }
    };

    const grouped = permissions.reduce<Record<string, PermissionItem[]>>((acc, p) => {
        const key = p.module_display || p.module;
        if (!acc[key]) acc[key] = [];
        acc[key].push(p);
        return acc;
    }, {});

    if (loading) return <SkulifyLoader variant="section" size="md" label="Loading school RBAC matrix..." />;

    return (
        <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-extrabold text-foreground tracking-tight">Roles & Permissions (RBAC)</h1>
                    <p className="text-muted-foreground text-sm mt-0.5">
                        Fine-tune access for Headmaster, School Manager, Bursar, Exam Officer, Teachers, Parents, and Students.
                    </p>
                </div>
                <button
                    onClick={() => setShowCreate(true)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold shadow-sm self-start"
                >
                    <Plus size={14} /> Create Custom Role
                </button>
            </div>

            {feedback && (
                <div
                    className={`flex items-center gap-2.5 p-4 rounded-2xl border text-xs font-medium ${
                        feedback.type === 'success'
                            ? 'bg-success/10 border-success/25 text-success'
                            : 'bg-destructive/10 border-destructive/25 text-destructive'
                    }`}
                >
                    {feedback.type === 'success' ? <CheckCircle size={15} /> : <AlertCircle size={15} />}
                    <span>{feedback.text}</span>
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-4 space-y-2">
                    {roles.map((role) => (
                        <button
                            key={role.id}
                            onClick={() => handleSelect(role)}
                            className={`w-full text-left p-4 rounded-2xl border transition-all ${
                                selectedId === role.id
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
                                <span>{role.users_count} assigned</span>
                            </div>
                        </button>
                    ))}
                </div>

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
                                            onClick={() => handleDelete(activeRole)}
                                            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-destructive/10 text-destructive hover:bg-destructive/20 text-xs font-semibold"
                                        >
                                            <Trash2 size={13} /> Delete
                                        </button>
                                    )}
                                    <button
                                        onClick={handleSave}
                                        disabled={saving}
                                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold shadow-sm"
                                    >
                                        <Save size={13} /> {saving ? 'Saving...' : 'Save Permissions'}
                                    </button>
                                </div>
                            </div>

                            <div className="space-y-5">
                                {Object.entries(grouped).map(([moduleLabel, items]) => (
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
                                                        </div>
                                                    </label>
                                                );
                                            })}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    ) : null}
                </div>
            </div>

            {showCreate && (
                <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-backdrop-in">
                    <div className="w-full sm:max-w-md bg-card border border-border rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl animate-sheet-up sm:animate-modal-in">
                        <div className="flex items-center justify-between mb-4">
                            <h2 className="text-lg font-extrabold text-foreground">Create Custom School Role</h2>
                            <button onClick={() => setShowCreate(false)} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground">
                                <X size={18} />
                            </button>
                        </div>
                        <form onSubmit={handleCreate} className="space-y-3.5">
                            <div>
                                <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">Role Name *</label>
                                <input
                                    type="text"
                                    required
                                    value={newRole.name}
                                    onChange={(e) => setNewRole({ ...newRole, name: e.target.value })}
                                    placeholder="e.g. Admissions Officer"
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
                                    <option value="parent">Parent</option>
                                    <option value="student">Pupil</option>
                                </select>
                            </div>
                            <div>
                                <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">Description</label>
                                <textarea
                                    rows={2}
                                    value={newRole.description}
                                    onChange={(e) => setNewRole({ ...newRole, description: e.target.value })}
                                    className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-input text-base sm:text-sm text-foreground"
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
