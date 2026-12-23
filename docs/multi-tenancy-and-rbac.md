# Multi-Tenancy, Dynamic RBAC & Super Admin Control Plane

Skulify Academic Portal is architected from the database up as a **multi-tenant SaaS platform** where multiple schools share a single backend deployment while keeping their records, branding, and permissions strictly isolated.

---

## 1. Tenant Data Model (`backend/tenants/`)

* **`School` Model:** Stores each onboarded school's identity (`name`, `short_name`, `slug`, `subdomain`, `motto`, contact info), academic/exam defaults (`exam_hall_default`, `exam_time_default`), branding customization (`primary_color`, `accent_color`, `logo_url`, `spinner_logo_url`, `hero_image_url`, hero copy), and active status.
* **`school_id` Scoping:** Core models across `accounts`, `academics`, `attendance`, and `finance` carry a `school` foreign key referencing `tenants.School`.
* **Request Resolution (`TenantMiddleware`):** Resolves the active `School` per incoming HTTP request via host/subdomain, `X-Tenant-Slug` header, or authenticated user's `school`, attaching `request.school`.
* **Queryset Isolation (`TenantScopedViewSetMixin`):** Automatically filters DRF ViewSet querysets by `request.school` and injects `school` on creation so data never leaks across tenants.

---

## 2. Dynamic Role-Based Access Control (RBAC)

* **Tenant Roles API (`/api/tenant/roles/`):** Each school can manage role definitions and permission matrices for `admin` (Headmaster / School Manager), `teacher`, `parent`, `student` (Pupil), and custom staff roles.
* **Backend Enforcement:** Sensitive ViewSets enforce explicit role/permission checks rather than bare `IsAuthenticated`, preventing unauthorized privilege escalation or cross-role mutations.
* **Frontend Permission Gating:** `frontend/src/hooks/usePermission.tsx` and route guards (`ProtectedRoute.tsx`) align UI controls with backend permissions.

---

## 3. Isolated Super Admin Control Plane (`superadmin/` on `:5174`)

To separate platform-level SaaS operations from individual school portals, Skulify runs a dedicated React + Vite application on port **`5174`** (`primary_portal_superadmin`):

* **Dedicated Auth & Session Gate:** Authenticates strictly against `/api/platform/*` endpoints using HTTP-only JWT cookies and `skulify_platform_has_session` localStorage gating (preventing noisy 401 refresh calls on cold loads).
* **Platform Capabilities:**
  * **Platform Overview (`/`):** Cross-tenant counts, active schools, and system health.
  * **Schools & Onboarding (`/schools`):** Create, activate/suspend, and inspect tenant schools.
  * **UI/UX Branding Customizer (`/branding`):** Configure each school's colors, logos, animated spinner emblem, hero imagery, and landing copy (served dynamically to `TenantContext` on `:5173`).
  * **RBAC & Roles Manager (`/rbac`):** Inspect and configure tenant role matrices across onboarded schools.
  * **Global Activity & Audit Logs (`/audit-logs`):** Real-time timestamped audit trail powered by `ActivityAuditLog` + `AuditLogMiddleware` (`/api/platform/audit-logs/`), capturing every write/auth activity across Admin, Teacher, Parent, Pupil, and Super Admin dashboards with filtering by school, role, module, date range, and free-text search.
* **WCAG Auto-Contrast:** `frontend/src/context/TenantContext.tsx` computes relative luminance for custom tenant `--primary` colors and automatically sets `--primary-foreground` for high contrast in both Light and Dark themes.
