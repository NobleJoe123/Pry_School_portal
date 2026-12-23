# Admissions Workflow, Authentication & Account Security

---

## 1. End-to-End Online Enrolment & Entrance Exam Flow

1. **Parent & Pupil Application (`/enrol`):**
   * Guided multi-step enrolment form capturing **Parent Details** (including required email with placeholder guidance) and **Pupil Information** (supporting one or more children).
2. **Automatic +7 Day Admission Enrolment Exam:**
   * Upon submission, Skulify automatically schedules an **Admission Enrolment Exam** exactly **1 week from registration**, assigning the school's configured exam hall and time (`tenant.examHallDefault`, `tenant.examTimeDefault`).
   * The **Admission Exam** tab displays right after Pupil Information—showing the scheduled exam hall, date, and time—and dispatches a confirmation email asynchronously via Celery (`backend/accounts/tasks.py`).
3. **Admin Review, Verification & Approval:**
   * Administrators review pending applications in the Operations Center (`AdminDashboard.tsx`), inspect exam details, and click **Verify & Enroll**.
   * Approving an enrolment automatically:
     * Provisions the Parent and Pupil accounts + unique admission numbers.
     * Generates a **one-time temporary username & password** and **per-pupil linking PIN**.
     * Emails the temporary credentials and direct login link to the parent's registered email.
4. **Mandatory First-Login Account Setup:**
   * When a parent signs in with temporary credentials, `ParentAccountSetupModal` intercepts navigation before entering the dashboard, requiring them to choose a permanent **username** and create/confirm a new **password** (`first_login_completed = True`).

---

## 2. Authentication & Security Hardening

* **Strict Portal Login Separation:**
  * Standard user login (`/login`) passes `portal: 'user'` and strictly rejects administrator accounts (`403 Forbidden`) both on backend (`LoginView`) and frontend.
  * Administrators must sign in exclusively through the dedicated Administrator Portal (`/admin/login`, passing `portal: 'admin'`), which rejects non-admin accounts.
* **HTTP-Only JWT Cookies:** Access and refresh tokens are stored in HTTP-only cookies (with `SECURE_SSL_REDIRECT`, `SESSION_COOKIE_SECURE`, and `CSRF_COOKIE_SECURE` configurable for HTTPS production in `backend/portal/settings.py`).
* **Cold-Load 401 Prevention:** `frontend/src/context/AuthContext.tsx` checks `skulify_has_session` before attempting background `/auth/refresh/` so unauthenticated visitors on the landing page never trigger console 401 noise.
* **Protected Child Linking:** Linking additional pupils to a parent account requires a valid linking PIN / admin verification rather than blindly overwriting existing parent-child relationships.
* **Strict Role & Read-Only Boundaries:** Pupil accounts (`/student/*`) are strictly read-only; admission-number login does not auto-save arbitrary passwords.
* **Password Recovery:** Guided reset flow in `frontend/src/pages/ForgotPassword.tsx`.
