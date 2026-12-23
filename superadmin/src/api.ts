export interface PlatformUser {
  id: string;
  email: string;
  username: string;
  first_name: string;
  last_name: string;
  full_name: string;
  is_platform_admin: boolean;
  is_superuser: boolean;
}

export interface SchoolBranding {
  platform_name: string;
  logo?: string | null;
  logo_url: string;
  resolved_logo_url: string | null;
  spinner_logo?: string | null;
  spinner_logo_url: string;
  resolved_spinner_logo_url: string | null;
  hero_image?: string | null;
  hero_image_url: string;
  resolved_hero_image_url: string | null;
  hero_title: string;
  hero_highlight: string;
  hero_subtitle: string;
  primary_color: string;
  accent_color: string;
  brand_accent_key: string;
  exam_hall_default: string;
  exam_time_default: string;
  updated_at?: string;
}

export interface SchoolSettings {
  enabled_modules: string[];
  grading_scale: any[];
  paystack_public_key: string;
  allow_public_enrollment: boolean;
  updated_at?: string;
}

export interface School {
  id: string;
  name: string;
  short_name: string;
  slug: string;
  custom_domain: string | null;
  motto: string;
  contact_email: string;
  contact_phone: string;
  address: string;
  status: 'active' | 'trial' | 'suspended';
  plan: 'starter' | 'growth' | 'enterprise';
  created_at: string;
  updated_at: string;
  branding: SchoolBranding;
  settings: SchoolSettings;
  users_count: number;
  students_count: number;
  teachers_count: number;
}

export interface PlatformOverview {
  total_schools: number;
  active_schools: number;
  trial_schools: number;
  suspended_schools: number;
  total_users: number;
  total_students: number;
  total_teachers: number;
  total_parents: number;
  total_roles: number;
  recent_schools: School[];
}

export interface PermissionItem {
  id: string;
  code: string;
  name: string;
  module: string;
  module_display: string;
  description: string;
}

export interface SchoolRole {
  id: string;
  school: string | null;
  school_name: string;
  school_slug: string | null;
  name: string;
  slug: string;
  base_role: 'admin' | 'teacher' | 'parent' | 'student';
  description: string;
  is_system: boolean;
  permissions: string[];
  users_count: number;
}

export interface ActivityAuditLog {
  id: string;
  timestamp: string;
  school: string | null;
  school_name: string;
  school_slug: string | null;
  actor: string | null;
  actor_name: string;
  actor_email: string;
  actor_role: string;
  action: string;
  method: string;
  module: string;
  path: string;
  status_code: number;
  duration_ms: number;
  ip_address: string;
  summary: string;
  metadata: Record<string, unknown>;
}

const API_BASE = '/api/platform';
const TOKEN_KEY = 'skulify_platform_access';

export function getAccessToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function setAccessToken(token: string | null) {
  if (token) {
    sessionStorage.setItem(TOKEN_KEY, token);
  } else {
    sessionStorage.removeItem(TOKEN_KEY);
  }
}

async function refreshPlatformToken(): Promise<string | null> {
  try {
    const res = await fetch(`${API_BASE}/auth/refresh/`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data.access) {
      setAccessToken(data.access);
      return data.access;
    }
    return null;
  } catch {
    return null;
  }
}

async function request<T>(path: string, options: RequestInit = {}, retry = true): Promise<T> {
  const token = getAccessToken();
  const isFormData = options.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers as Record<string, string> | undefined),
  };

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    credentials: 'include',
    headers,
  });

  if (res.status === 401 && retry && !path.startsWith('/auth/')) {
    const newToken = await refreshPlatformToken();
    if (newToken) {
      return request<T>(path, options, false);
    }
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const errData = await res.json();
      message = errData.error || errData.detail || Object.values(errData).flat().join(', ') || message;
    } catch {
      // ignore parse failure
    }
    throw new Error(message);
  }

  if (res.status === 204) return undefined as unknown as T;
  return res.json();
}

export const platformApi = {
  login: (email: string, password: string) =>
    request<{ access: string; user: PlatformUser }>('/auth/login/', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  refresh: () =>
    request<{ access: string; user: PlatformUser }>('/auth/refresh/', {
      method: 'POST',
    }, false),
  logout: () =>
    request<{ message: string }>('/auth/logout/', {
      method: 'POST',
    }, false),
  getOverview: () => request<PlatformOverview>('/overview/'),
  listSchools: async (): Promise<School[]> => {
    const data = await request<any>('/schools/');
    return Array.isArray(data) ? data : data.results || [];
  },
  createSchool: (payload: Partial<School>) =>
    request<School>('/schools/', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateSchool: (id: string, payload: Partial<School>) =>
    request<School>(`/schools/${id}/`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  updateSchoolStatus: (id: string, status: 'active' | 'trial' | 'suspended') =>
    request<School>(`/schools/${id}/status/`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  updateSchoolBranding: (id: string, payload: FormData | Partial<SchoolBranding>) =>
    request<SchoolBranding>(`/schools/${id}/branding/`, {
      method: 'PATCH',
      body: payload instanceof FormData ? payload : JSON.stringify(payload),
    }),
  updateSchoolSettings: (id: string, payload: Partial<SchoolSettings>) =>
    request<SchoolSettings>(`/schools/${id}/settings/`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  onboardSchoolAdmin: (
    id: string,
    payload: {
      email: string;
      username?: string;
      first_name: string;
      last_name: string;
      password: string;
      phone?: string;
      role_slug?: string;
    }
  ) =>
    request<{ message: string; user: any }>(`/schools/${id}/onboard-admin/`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listSchoolAdmins: (id: string) => request<any[]>(`/schools/${id}/admins/`),
  listPermissions: () => request<PermissionItem[]>('/permissions/'),
  listRoles: async (schoolFilter?: string): Promise<SchoolRole[]> => {
    const query = schoolFilter ? `?school=${encodeURIComponent(schoolFilter)}` : '';
    const data = await request<any>(`/roles/${query}`);
    return Array.isArray(data) ? data : data.results || [];
  },
  createRole: (payload: Partial<SchoolRole>) =>
    request<SchoolRole>('/roles/', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateRole: (id: string, payload: Partial<SchoolRole>) =>
    request<SchoolRole>(`/roles/${id}/`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteRole: (id: string) =>
    request<void>(`/roles/${id}/`, {
      method: 'DELETE',
    }),
  listAuditLogs: async (params?: {
    school?: string;
    role?: string;
    module?: string;
    action?: string;
    date_from?: string;
    date_to?: string;
    search?: string;
    page?: number;
  }): Promise<{ count: number; results: ActivityAuditLog[] }> => {
    const sp = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== '') sp.set(k, String(v));
      });
    }
    const qs = sp.toString() ? `?${sp.toString()}` : '';
    const data = await request<any>(`/audit-logs/${qs}`);
    if (Array.isArray(data)) return { count: data.length, results: data };
    return { count: data.count ?? 0, results: data.results ?? [] };
  },
};
