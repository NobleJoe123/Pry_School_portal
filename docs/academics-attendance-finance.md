# Academics, Attendance, Finance & Media

---

## 1. Academics & `UNIFIED_GRADING_SCALE`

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

## 4. Cloud Media Storage (Cloudinary)

* Profile photos, school logos, spinner emblems, hero banners, and uploaded lesson materials integrate with **Cloudinary** (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`) with graceful local fallback in development.
