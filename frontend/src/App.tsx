import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { DialogProvider } from './context/DialogContext';
import { SessionProvider } from './context/SessionContext';
import { ThemeProvider } from './context/ThemeContext';
import { TenantProvider } from './context/TenantContext';
import ProtectedRoute from './components/ProtectedRoute';
import DashboardLayout from './components/DashboardLayout';
import SkulifyLoader from './components/ui/SkulifyLoader';

const LandingPage = lazy(() => import('./pages/LandingPage'));
const Login = lazy(() => import('./pages/Login'));
const AdminLogin = lazy(() => import('./pages/AdminLogin'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const Enrollment = lazy(() => import('./pages/Enrollment'));

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Students = lazy(() => import('./pages/Students'));
const Teachers = lazy(() => import('./pages/Teachers'));
const Parents = lazy(() => import('./pages/Parents'));
const ClassesPage = lazy(() => import('./pages/Classes'));
const Academics = lazy(() => import('./pages/Academics'));
const Finance = lazy(() => import('./pages/Finance'));
const Attendance = lazy(() => import('./pages/Attendance'));
const Reports = lazy(() => import('./pages/Reports'));
const AdminMaterials = lazy(() => import('./pages/AdminMaterials'));
const AdminTickets = lazy(() => import('./pages/AdminTickets'));

const TeacherDashboard = lazy(() => import('./pages/Dashboard/TeacherDashboard'));
const MyClass = lazy(() => import('./pages/Teachers/MyClass'));
const TeacherAttendance = lazy(() => import('./pages/Attendance/TeacherAttendance'));
const Scores = lazy(() => import('./pages/Scores'));
const UploadMaterials = lazy(() => import('./pages/Teachers/UploadMaterials'));
const MySalary = lazy(() => import('./pages/Teachers/MySalary'));
const TeacherMessages = lazy(() => import('./pages/Teachers/Messages'));

const MyChildren = lazy(() => import('./pages/Parents/MyChildren'));
const FeePayments = lazy(() => import('./pages/Parents/FeePayments'));
const ParentReports = lazy(() => import('./pages/Parents/ParentReports'));
const ParentTickets = lazy(() => import('./pages/Parents/ParentTickets'));

const StudentGrades = lazy(() => import('./pages/StudentGrades'));
const StudentAttendancePage = lazy(() => import('./pages/Attendance/StudentAttendance'));

const Settings = lazy(() => import('./pages/Settings'));
const RolesPage = lazy(() => import('./pages/Settings/RolesPage'));
const Notifications = lazy(() => import('./pages/Notifications'));
const CalendarPage = lazy(() => import('./pages/Calendar'));

const PageLoader = () => (
  <SkulifyLoader size="md" variant="section" label="Loading workspace..." />
);

const NotFound = () => (
  <div className="min-h-screen bg-background text-foreground flex items-center justify-center p-6">
    <div className="text-center max-w-sm">
      <p className="text-6xl font-black text-muted-foreground/40 tabular-nums mb-3">404</p>
      <p className="font-display font-bold text-2xl mb-2">Page Not Found</p>
      <p className="text-sm text-muted-foreground mb-6">The portal page you requested does not exist or has moved.</p>
      <a href="/login" className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors">
        Back to Sign In
      </a>
    </div>
  </div>
);

// App

export default function App() {
  return (
    <ThemeProvider>
      <TenantProvider>
        <BrowserRouter>
          <DialogProvider>
            <AuthProvider>
              <SessionProvider>
                <Suspense fallback={<PageLoader />}>
              <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<Login />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/enrol" element={<Enrollment />} />
          <Route path="/register" element={<Enrollment />} />
          <Route path="/admin/login" element={<AdminLogin />} />

          {/* Shared Protected Routes (Dashboard Layout) */}
          <Route element={<ProtectedRoute allowedRoles={['admin', 'teacher', 'parent', 'student']} />}>
            <Route element={<DashboardLayout />}>
              <Route path="/dashboard" element={<Dashboard />} />

              {/* Admin Routes with Granular RBAC Permission Guards */}
              <Route element={<ProtectedRoute allowedRoles={['admin']} />}>
                <Route element={<ProtectedRoute requiredPermission={['students.view', 'students.manage']} />}>
                  <Route path="/students" element={<Students />} />
                </Route>
                <Route element={<ProtectedRoute requiredPermission="teachers.manage" />}>
                  <Route path="/teachers" element={<Teachers />} />
                </Route>
                <Route element={<ProtectedRoute requiredPermission="parents.manage" />}>
                  <Route path="/parents" element={<Parents />} />
                </Route>
                <Route element={<ProtectedRoute requiredPermission="academics.manage" />}>
                  <Route path="/classes" element={<ClassesPage />} />
                  <Route path="/academics" element={<Academics />} />
                  <Route path="/admin/materials" element={<AdminMaterials />} />
                </Route>
                <Route element={<ProtectedRoute requiredPermission={['finance.view', 'finance.manage', 'finance.confirm_payment', 'payroll.manage']} />}>
                  <Route path="/finance" element={<Finance />} />
                </Route>
                <Route element={<ProtectedRoute requiredPermission={['attendance.mark', 'attendance.reopen']} />}>
                  <Route path="/attendance" element={<Attendance />} />
                </Route>
                <Route element={<ProtectedRoute requiredPermission={['reports.view', 'reports.publish']} />}>
                  <Route path="/reports" element={<Reports />} />
                </Route>
                <Route element={<ProtectedRoute requiredPermission="communications.send" />}>
                  <Route path="/admin/tickets" element={<AdminTickets />} />
                </Route>
                <Route element={<ProtectedRoute requiredPermission="roles.manage" />}>
                  <Route path="/roles" element={<RolesPage />} />
                </Route>
              </Route>

              {/* Teacher Only Routes */}
              <Route element={<ProtectedRoute allowedRoles={['teacher']} />}>
                <Route path="/teacher" element={<TeacherDashboard />} />
                <Route path="/teacher/class" element={<MyClass />} />
                <Route path="/teacher/attendance" element={<TeacherAttendance />} />
                <Route path="/teacher/scores" element={<Scores />} />
                <Route path="/teacher/reports" element={<Reports />} />
                <Route path="/teacher/materials" element={<UploadMaterials />} />
                <Route path="/teacher/salary" element={<MySalary />} />
                <Route path="/teacher/messages" element={<TeacherMessages />} />
              </Route>

              {/* Parent Only Routes */}
              <Route element={<ProtectedRoute allowedRoles={['parent']} />}>
                <Route path="/parent" element={<Dashboard />} />
                <Route path="/parent/children" element={<MyChildren />} />
                <Route path="/parent/fees" element={<FeePayments />} />
                <Route path="/parent/reports" element={<ParentReports />} />
                <Route path="/parent/tickets" element={<ParentTickets />} />
              </Route>

              {/* Student Only Routes */}
              <Route element={<ProtectedRoute allowedRoles={['student']} />}>
                <Route path="/student" element={<Dashboard />} />
                <Route path="/student/grades" element={<StudentGrades />} />
                <Route path="/student/attendance" element={<StudentAttendancePage />} />
              </Route>

              {/* Common Routes */}
              <Route path="/settings" element={<Settings />} />
              <Route path="/notifications" element={<Notifications />} />
              <Route path="/calendar" element={<CalendarPage />} />
            </Route>
          </Route>

          {/* Catch All - 404 Not Found */}
          <Route path="*" element={<NotFound />} />


        </Routes>
        </Suspense>
          </SessionProvider>
        </AuthProvider>
      </DialogProvider>
    </BrowserRouter>
      </TenantProvider>
    </ThemeProvider>

  );
}
