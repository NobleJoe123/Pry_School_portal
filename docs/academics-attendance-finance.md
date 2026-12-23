# Academics, Attendance, Finance & Media

---

## 1. Academics, Exam Halls, Historical Views & `UNIFIED_GRADING_SCALE`

* **Direct Class & Subject Management (Class Levels Retired):** Admins create and manage Academic Years, Terms, Classes, Subjects, and **Exam Halls** directly inside `Academics/index.tsx` without a redundant Class Levels step.
* **Admission Exam Halls (`/api/academics/exam-halls/`):** Admins manage examination halls (name, seating capacity, location, default flag). New online enrolments automatically assign the school's active default `ExamHall` and schedule the exam +7 days ahead (shifting weekends to Monday so dates follow real school days).
* **Admin-Only Historical Views & Global Session Isolation:**
  * Historical dropdowns (`SessionSelector`) have been removed from all operational pages.
  * Setting an Academic Year and Term active scopes the entire portal exclusively to that year/term while preserving all prior years safely in PostgreSQL.
  * Admins can temporarily preview any past Year/Term (with a global dismissible banner in `DashboardLayout`) and grant/revoke per-class historical access (`ClassHistoryAccess`, `/api/academics/history-access/`) for specific class teachers from **Academic Management → Academic Years**.
* **Real-Time Timeline Status:** `AcademicYear`, `Term`, and `SchoolEvent` validate date ranges and expose live `timeline_status` (`upcoming` / `ongoing` / `completed`) computed against `timezone.localdate()` (`Africa/Lagos`).
* **Single Source of Truth:** All score entry grids (`Enter Scores`), student grade views, and terminal report cards read from the backend's **`UNIFIED_GRADING_SCALE`** (`40% CA + 60% Exam = 100%`), eliminating grade-boundary mismatches across portals.
* **A4 Print-Ready Report Cards:**
  * Dedicated `@media print` rules in `frontend/src/index.css` (`@page { size: A4 portrait; margin: 12mm; }`) automatically strip dark-mode backgrounds, glass blur, sidebars, and navigation bars.
  * `.print-avoid-break` and `break-inside: avoid` protect table rows, remarks, and headteacher/teacher signature blocks from splitting across pages.
  * Supports direct browser printing and PDF export (`html2pdf.js`).
* **Tabular Figures:** All CA/Exam scores, percentages, totals, and attendance figures enforce `tabular-nums` for vertical column alignment.

---

## 2. Daily Attendance & Register Locking

* **90-Second Daily Roll Call:** Teachers mark `Present`, `Absent`, `Late`, or `Excused` per pupil in `TeacherAttendance.tsx` with instant recalculation.
* **Register Lock & Admin Overrides:** Once a class register is submitted and locked, teachers cannot silently backdate entries; school administrators retain audited reopen/override controls in `Attendance`.

---

## 3. Finance, Paystack HMAC Webhooks & Payroll

* **Automated Term Fee Billing:** Setting an academic term active triggers automated fee assignment and parent notifications.
* **Paystack Checkout + HMAC-SHA512 Webhook:**
  * Parents pay term invoices via Paystack (`ParentFees`).
  * Server-side webhook verification validates the `X-Paystack-Signature` **HMAC-SHA512** digest before reconciling the ledger—preventing dropped payments when mobile connections cut out right after checkout.
  * Admin confirmation/rejection workflow provides an audit trail for manual and online receipts.
* **Staff Payroll:** Monthly salary records, payroll audit logs, and downloadable payslips for teachers (`MySalary`).

---

## 4. Cloud Media Storage (S3-Compatible / Cloudflare R2)

* Profile photos, school logos, spinner emblems, hero banners, and uploaded lesson materials (images, PDFs, Office documents, videos) use **`django-storages` + `boto3`** via `portal.storage.S3MediaStorage`.
* Works with **Cloudflare R2** (recommended — zero egress fees), **Backblaze B2**, **Supabase Storage**, **AWS S3**, or self-hosted **MinIO** using `S3_BUCKET_NAME`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_ENDPOINT_URL`, `S3_REGION_NAME`, and optional `S3_CUSTOM_DOMAIN`.
* Automatically falls back to local `FileSystemStorage` in development when S3 variables are empty.
