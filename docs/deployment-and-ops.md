# Deployment, Docker Operations & Verification

---

## 1. Local Development Stack (`docker-compose.yml`)

```bash
# Build & launch all containers
docker-compose up -d --build

# Check running services
docker-compose ps
```

* **Windows Docker Desktop HMR Note:** Both `frontend/vite.config.ts` and `superadmin/vite.config.ts` enable `server.watch = { usePolling: true, interval: 500 }` so file edits on Windows host bind-mounts trigger Vite HMR reliably inside Linux containers.

---

## 2. Production Stack (`docker-compose.prod.yml`)

The production stack compiles both SPAs into static bundles served via **Nginx** (`nginx/prod.conf`), runs Django behind **Gunicorn**, and runs dedicated **Celery Worker** and **Celery Beat** services:

* `frontend/Dockerfile.prod` — Multi-stage Node 20 build → Nginx static bundle.
* `superadmin/Dockerfile.prod` — Multi-stage Node 20 build → isolated Super Admin static bundle.
* `nginx/prod.conf` — Gzip compression, static asset caching, API proxying, and SPA fallback routing.

```bash
# Validate production Compose config
docker-compose -f docker-compose.prod.yml config -q

# Deploy production stack
docker-compose -f docker-compose.prod.yml up -d --build
```

---

## 3. Key Environment Variables (`.env`)

| Group | Variables |
| :--- | :--- |
| **Django Core & SSL** | `SECRET_KEY`, `DEBUG`, `ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`, `CSRF_TRUSTED_ORIGINS`, `SECURE_SSL_REDIRECT`, `SESSION_COOKIE_SECURE`, `CSRF_COOKIE_SECURE` |
| **PostgreSQL** | `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT` |
| **Redis & Celery** | `REDIS_URL`, `CELERY_BROKER_URL`, `CELERY_RESULT_BACKEND` |
| **Email (SMTP)** | `EMAIL_BACKEND`, `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USE_TLS`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `DEFAULT_FROM_EMAIL` |
| **Paystack** | `PAYSTACK_PUBLIC_KEY`, `PAYSTACK_SECRET_KEY` (used for HMAC-SHA512 webhook verification) |
| **S3 Media Storage (R2 / S3 / B2 / MinIO)** | `S3_BUCKET_NAME`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_ENDPOINT_URL`, `S3_REGION_NAME`, `S3_CUSTOM_DOMAIN`, `S3_QUERYSTRING_AUTH`, `S3_ADDRESSING_STYLE`, `S3_LOCATION` |

---

## 4. Verification & Test Commands

```bash
# Backend Django test suite (multi-tenancy, RBAC, admissions, finance, academics)
docker-compose exec backend python manage.py test

# School Portal TypeScript + Vite production build
cd frontend && npm run build

# Super Admin Console TypeScript + Vite production build
cd superadmin && npm run build
```
