# Skulify Academic Portal — Documentation Hub

Welcome to the living documentation for **Skulify Academic Portal**. Every major subsystem has its own focused guide below so contributors and operators can find accurate, up-to-date details quickly.

## Documentation Map

| File | Scope |
| :--- | :--- |
| [`multi-tenancy-and-rbac.md`](./multi-tenancy-and-rbac.md) | `School` tenant model, `school_id` isolation, `TenantMiddleware`, Dynamic RBAC, and the isolated Super Admin Console (`:5174`) |
| [`admissions-and-auth.md`](./admissions-and-auth.md) | Online enrolment, auto-scheduled +7 day Entrance Exam, temp credentials, linking PINs, first-login setup, JWT HTTP-only cookies |
| [`academics-attendance-finance.md`](./academics-attendance-finance.md) | `UNIFIED_GRADING_SCALE`, A4 print-ready report cards, daily roll call & register locking, Paystack HMAC-SHA512 webhooks, payroll, Cloudinary |
| [`mobile-shell-and-theme.md`](./mobile-shell-and-theme.md) | `<1024px` mobile shell, 44 × 44 px bottom-end FAB, accessible drawer, persisted collapsible bands, Light/Dark/System theme & WCAG AA tokens |
| [`landing-live-demos.md`](./landing-live-demos.md) | `PeekFrame` viewport/reduced-motion gate, `usePeekTimeline`, theme-aware pointer icon cursor, Feature Reels Carousel & Core Portal Dioramas |
| [`deployment-and-ops.md`](./deployment-and-ops.md) | Local Docker dev (including Windows HMR polling), Celery workers, `.env` variables, production Docker Compose & test commands |

---

## Documentation Maintenance Policy

> **Rule:** Whenever a feature is added, modified, or removed—whether in `backend/`, `frontend/`, `superadmin/`, or `docker-compose*.yml`—update the matching file in `docs/` in the same change set so documentation never drifts behind the codebase.
