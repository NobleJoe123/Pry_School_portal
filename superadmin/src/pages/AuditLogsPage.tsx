import { useCallback, useEffect, useState } from 'react';
import { Activity, Clock, RefreshCw, Search, Shield, X } from 'lucide-react';
import { platformApi, type ActivityAuditLog, type School } from '../api';
import { SkulifyLoader } from '../components/SkulifyBrand';

const ROLES = [
  { value: '', label: 'All Roles' },
  { value: 'admin', label: 'School Admin' },
  { value: 'teacher', label: 'Teacher' },
  { value: 'parent', label: 'Parent' },
  { value: 'student', label: 'Pupil' },
  { value: 'platform_admin', label: 'Super Admin' },
];

const MODULES = [
  { value: '', label: 'All Modules' },
  { value: 'accounts', label: 'Accounts & Admissions' },
  { value: 'academics', label: 'Academics & Reports' },
  { value: 'attendance', label: 'Attendance' },
  { value: 'finance', label: 'Finance & Payroll' },
  { value: 'tenants', label: 'Tenants & RBAC' },
];

function statusTone(code: number) {
  if (code >= 200 && code < 300) return 'bg-success/15 text-success border-success/30';
  if (code >= 400 && code < 500) return 'bg-warning/15 text-warning border-warning/30';
  return 'bg-destructive/15 text-destructive border-destructive/30';
}

function actionTone(action: string) {
  if (action === 'DELETE' || action === 'DENY') return 'bg-destructive/15 text-destructive border-destructive/30';
  if (action === 'CREATE' || action === 'APPROVE' || action === 'ACTIVATE') return 'bg-success/15 text-success border-success/30';
  return 'bg-primary/15 text-primary border-primary/30';
}

export default function AuditLogsPage() {
  const [logs, setLogs] = useState<ActivityAuditLog[]>([]);
  const [total, setTotal] = useState(0);
  const [schools, setSchools] = useState<School[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [schoolFilter, setSchoolFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [moduleFilter, setModuleFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await platformApi.listAuditLogs({
        school: schoolFilter || undefined,
        role: roleFilter || undefined,
        module: moduleFilter || undefined,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        search: search.trim() || undefined,
        page,
      });
      setLogs(res.results);
      setTotal(res.count);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load audit logs.');
    } finally {
      setLoading(false);
    }
  }, [schoolFilter, roleFilter, moduleFilter, dateFrom, dateTo, search, page]);

  useEffect(() => {
    platformApi.listSchools().then(setSchools).catch(() => {});
  }, []);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const hasFilters = Boolean(schoolFilter || roleFilter || moduleFilter || dateFrom || dateTo || search);

  const clearFilters = () => {
    setSchoolFilter('');
    setRoleFilter('');
    setModuleFilter('');
    setDateFrom('');
    setDateTo('');
    setSearch('');
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-primary">
            <Shield size={13} /> Platform Security &amp; Telemetry
          </span>
          <h1 className="text-2xl font-extrabold text-foreground tracking-tight mt-1">
            Global Activity &amp; Audit Logs
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Real-time timestamped audit trail across Admin, Teacher, Parent, Pupil, and Super Admin dashboards.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadLogs()}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-card border border-border text-xs font-semibold text-foreground hover:border-primary/40 transition-colors"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          Refresh
        </button>
      </div>

      {/* Filter Bar */}
      <div className="rounded-2xl bg-card border border-border p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="relative lg:col-span-2">
            <Search size={14} className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search actor, email, path, IP..."
              className="w-full ps-9 pe-8 py-2 rounded-xl bg-background border border-border text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="absolute end-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <select
            aria-label="Filter by school"
            value={schoolFilter}
            onChange={(e) => { setSchoolFilter(e.target.value); setPage(1); }}
            className="px-3 py-2 rounded-xl bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
          >
            <option value="">All Schools</option>
            {schools.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>

          <select
            aria-label="Filter by role"
            value={roleFilter}
            onChange={(e) => { setRoleFilter(e.target.value); setPage(1); }}
            className="px-3 py-2 rounded-xl bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
          >
            {ROLES.map((r) => (
              <option key={r.value} value={r.value}>{r.label}</option>
            ))}
          </select>

          <select
            aria-label="Filter by module"
            value={moduleFilter}
            onChange={(e) => { setModuleFilter(e.target.value); setPage(1); }}
            className="px-3 py-2 rounded-xl bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
          >
            {MODULES.map((m) => (
              <option key={m.value} value={m.value}>{m.label}</option>
            ))}
          </select>

          <div className="flex items-center gap-2">
            <input
              type="date"
              aria-label="From date"
              value={dateFrom}
              onChange={(e) => { setDateFrom(e.target.value); setPage(1); }}
              className="w-full px-2.5 py-2 rounded-xl bg-background border border-border text-xs text-foreground"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="tabular-nums font-medium">
            Showing <strong className="text-foreground">{logs.length}</strong> of{' '}
            <strong className="text-foreground">{total}</strong> recorded events
          </span>
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="text-primary hover:underline font-semibold"
            >
              Reset all filters
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-destructive/10 border border-destructive/25 text-destructive text-xs font-semibold">
          {error}
        </div>
      )}

      {/* Table Container */}
      <div className="rounded-2xl bg-card border border-border overflow-hidden">
        {loading ? (
          <div className="py-12">
            <SkulifyLoader size="md" label="Loading platform audit trail..." />
          </div>
        ) : logs.length === 0 ? (
          <div className="py-14 text-center text-muted-foreground">
            <Activity size={28} className="mx-auto mb-2 opacity-40" />
            <p className="text-sm font-semibold text-foreground">No audit events matched</p>
            <p className="text-xs mt-1">Activity across dashboards will appear here automatically with timestamps.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start border-collapse text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  <th className="py-3 px-4 text-start">Timestamp</th>
                  <th className="py-3 px-4 text-start">Actor &amp; Role</th>
                  <th className="py-3 px-4 text-start">School</th>
                  <th className="py-3 px-4 text-start">Action &amp; Endpoint</th>
                  <th className="py-3 px-4 text-start">Status</th>
                  <th className="py-3 px-4 text-end">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-muted/35 transition-colors">
                    <td className="py-3 px-4 whitespace-nowrap tabular-nums">
                      <div className="flex items-center gap-1.5 font-semibold text-foreground">
                        <Clock size={12} className="text-muted-foreground shrink-0" />
                        {new Date(log.timestamp).toLocaleString('en-GB', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </div>
                      <span className="text-[10px] text-muted-foreground font-mono">{log.ip_address || '—'}</span>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-foreground">{log.actor_name || log.actor_email || 'Anonymous'}</p>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="px-1.5 py-0.5 rounded bg-muted text-muted-foreground text-[10px] font-bold uppercase">
                          {log.actor_role}
                        </span>
                        {log.actor_email && (
                          <span className="text-[10px] text-muted-foreground truncate max-w-[160px]">
                            {log.actor_email}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="font-medium text-foreground">{log.school_name}</span>
                      <span className="block text-[10px] text-muted-foreground uppercase">{log.module}</span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${actionTone(log.action)}`}>
                          {log.action}
                        </span>
                        <span className="font-mono text-[11px] text-foreground truncate max-w-[260px]" title={log.path}>
                          {log.path}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold tabular-nums ${statusTone(log.status_code)}`}>
                        {log.status_code}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-end whitespace-nowrap tabular-nums text-muted-foreground font-mono">
                      {log.duration_ms}ms
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pagination */}
      {total > 20 && (
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="px-3 py-1.5 rounded-xl bg-card border border-border text-xs font-semibold disabled:opacity-40"
          >
            Previous
          </button>
          <span className="text-xs text-muted-foreground tabular-nums">Page {page}</span>
          <button
            type="button"
            disabled={page * 20 >= total}
            onClick={() => setPage((p) => p + 1)}
            className="px-3 py-1.5 rounded-xl bg-card border border-border text-xs font-semibold disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
