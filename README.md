# Skulify Academic Portal

A production-ready, **multi-tenant School Management System (SaaS)** built with **Django 5 + DRF**, **React 19 + TypeScript + Vite**, **PostgreSQL**, **Redis + Celery**, and **Docker**.

> **Full Feature Documentation:** See the [`docs/`](./docs/README.md) directory for detailed architecture, feature guides, UI/UX standards, and deployment runbooks.

---

## Services & Ports (Local Development)

| Service | Container | URL / Port | Description |
| :--- | :--- | :--- | :--- |
| **School Portal (SPA)** | `primary_portal_frontend` | `http://localhost:5173` | Landing page + Admin, Teacher, Parent & Pupil portals |
| **Super Admin Console** | `primary_portal_superadmin` | `http://localhost:5174` | Isolated SaaS Control Plane (schools, branding, RBAC) |
| **Django REST API** | `primary_portal_backend` | `http://localhost:8000` | Multi-tenant REST API & `/api/platform/*` |
| **Nginx Proxy** | `primary_portal_nginx` | `http://localhost:80` | Reverse proxy |
| **PostgreSQL 15** | `primary_portal_db` | `localhost:5432` | Primary relational database |
| **Redis 7** | `primary_portal_redis` | `localhost:6379` | Cache & Celery broker |
| **Celery Worker & Beat** | `primary_portal_celery_*` | — | Async email dispatch & scheduled tasks |

---

## Quick Start with Docker

### First-Time Setup
```bash
# Build and start all services
docker-compose up --build

# Run migrations (if not auto-applied)
docker-compose exec backend python manage.py migrate

# Create a platform superuser (for :5174 Super Admin Console & /admin)
docker-compose exec backend python manage.py createsuperuser
```

### Daily Development Commands
```bash
# Start all services in background
docker-compose up -d

# Tail logs for specific services
docker-compose logs -f backend frontend superadmin

# Run Django backend test suite
docker-compose exec backend python manage.py test

# Production builds (TypeScript + Vite)
cd frontend && npm run build
cd ../superadmin && npm run build
```

### Production Validation
```bash
# Validate production Compose stack
docker-compose -f docker-compose.prod.yml config -q

# Launch production stack (compiled SPAs behind Nginx + Gunicorn + Celery)
docker-compose -f docker-compose.prod.yml up -d --build
```

---

## Project Structure

```text
Pry_School_portal/
├── backend/                  # Django 5 + DRF multi-tenant API
│   ├── accounts/             # Users, roles, admissions, Celery email tasks
│   ├── academics/            # Sessions, terms, classes, UNIFIED_GRADING_SCALE, reports
│   ├── attendance/           # Daily roll call, locking, overrides
│   ├── finance/              # Auto-billing, Paystack HMAC webhooks, payroll
│   └── tenants/              # Multi-tenancy (School, TenantMiddleware, Dynamic RBAC)
├── frontend/                 # React 19 + Vite 7 School Portal (:5173)
├── superadmin/               # React 19 + Vite 7 Super Admin Console (:5174)
├── nginx/                    # Dev & production Nginx configs
├── docs/                     # Feature & architecture documentation
├── docker-compose.yml        # Local development stack
└── docker-compose.prod.yml   # Hardened production stack
```

---

## Documentation Index

| Guide | Topics Covered |
| :--- | :--- |
| [**`docs/README.md`**](./docs/README.md) | Documentation hub & maintenance policy |
| [**`docs/multi-tenancy-and-rbac.md`**](./docs/multi-tenancy-and-rbac.md) | `School` model, `school_id` scoping, Super Admin Console (`:5174`), Dynamic RBAC |
| [**`docs/admissions-and-auth.md`**](./docs/admissions-and-auth.md) | Enrolment flow, +7 day Entrance Exam, temp credentials, first-login setup, JWT cookies |
| [**`docs/academics-attendance-finance.md`**](./docs/academics-attendance-finance.md) | `UNIFIED_GRADING_SCALE`, A4 reports, roll call locking, Paystack webhooks, Cloudinary |
| [**`docs/mobile-shell-and-theme.md`**](./docs/mobile-shell-and-theme.md) | `<1024px` mobile shell, bottom-end FAB, collapsible bands, Light/Dark/System theme |
| [**`docs/landing-live-demos.md`**](./docs/landing-live-demos.md) | `PeekFrame` viewport gate, `usePeekTimeline`, theme-aware icon cursor, carousel & dioramas |
| [**`docs/deployment-and-ops.md`**](./docs/deployment-and-ops.md) | Docker dev/prod, Celery workers, env vars, testing & troubleshooting |
| [**`PROJECT_DOCUMENTATION.md`**](./PROJECT_DOCUMENTATION.md) | Consolidated technical reference & schema overview |
