from datetime import date, time
from decimal import Decimal
import hashlib
import hmac
import json
from unittest.mock import patch, MagicMock

from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.db.models.deletion import ProtectedError
from django.test import override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken

from academics.models import (
    AcademicYear,
    Term,
    ClassLevel,
    SchoolClass,
    Subject,
    AssessmentType,
    Assessment,
    StudentScore,
    ReportCard,
    SchoolEvent,
)
from academics.serializers import SchoolEventSerializer
from accounts.models import (
    Notification,
    StudentProfile,
    TeacherProfile,
    SupportTicket,
    PasswordResetToken,
)
from attendance.models import StudentAttendance, AttendanceSubmission, TeacherAttendance
from finance.models import FeeType, StudentFee, PaymentRecord, Payroll, PayrollAuditLog
from finance.services import bill_student_for_active_term, bill_enrolled_students_for_term
from tenants.models import (
    School,
    SchoolBranding,
    SchoolRole,
    ActivityAuditLog,
    seed_default_roles_for_school,
)

User = get_user_model()


class M1SecurityAndIsolationTests(APITestCase):
    def setUp(self):
        self.school_a = School.objects.create(name='Alpha Academy', slug='alpha-m1', status='active')
        self.school_b = School.objects.create(name='Beta College', slug='beta-m1', status='active')
        SchoolBranding.objects.create(school=self.school_a)
        SchoolBranding.objects.create(school=self.school_b)
        seed_default_roles_for_school(self.school_a)
        seed_default_roles_for_school(self.school_b)

        self.admin_a = User.objects.create_user(
            email='admin_a@m1.edu', username='admin_a_m1', password='Password123!',
            first_name='Admin', last_name='Alpha', role='admin', is_staff=True, school=self.school_a,
        )
        self.admin_b = User.objects.create_user(
            email='admin_b@m1.edu', username='admin_b_m1', password='Password123!',
            first_name='Admin', last_name='Beta', role='admin', is_staff=True, school=self.school_b,
        )
        self.teacher_a = User.objects.create_user(
            email='teacher_a@m1.edu', username='teacher_a_m1', password='Password123!',
            first_name='Teacher', last_name='Alpha', role='teacher', school=self.school_a,
        )
        self.teacher_b = User.objects.create_user(
            email='teacher_b@m1.edu', username='teacher_b_m1', password='Password123!',
            first_name='Teacher', last_name='Beta', role='teacher', school=self.school_b,
        )
        TeacherProfile.objects.create(user=self.teacher_a, staff_id='STF-A-1', monthly_salary=Decimal('100000.00'))
        TeacherProfile.objects.create(user=self.teacher_b, staff_id='STF-B-1', monthly_salary=Decimal('250000.00'))

        self.parent_a = User.objects.create_user(
            email='parent_a@m1.edu', username='parent_a_m1', password='Password123!',
            first_name='Parent', last_name='Alpha', role='parent', school=self.school_a,
        )
        self.parent_b = User.objects.create_user(
            email='parent_b@m1.edu', username='parent_b_m1', password='Password123!',
            first_name='Parent', last_name='Beta', role='parent', school=self.school_b,
        )
        self.student_a = User.objects.create_user(
            email='student_a@m1.edu', username='student_a_m1', password='Password123!',
            first_name='Student', last_name='Alpha', role='student', school=self.school_a,
        )
        self.student_b = User.objects.create_user(
            email='student_b@m1.edu', username='student_b_m1', password='Password123!',
            first_name='Student', last_name='Beta', role='student', school=self.school_b,
        )

        self.year_a = AcademicYear.objects.create(
            school=self.school_a, name='2026/2027', start_date=date(2026, 9, 1), end_date=date(2027, 7, 31), is_current=True
        )
        self.term_a = Term.objects.create(
            academic_year=self.year_a, name='1st Term', start_date=date(2026, 9, 1), end_date=date(2026, 12, 15), is_current=True
        )
        self.year_b = AcademicYear.objects.create(
            school=self.school_b, name='2026/2027', start_date=date(2026, 9, 1), end_date=date(2027, 7, 31), is_current=True
        )
        self.term_b = Term.objects.create(
            academic_year=self.year_b, name='1st Term', start_date=date(2026, 9, 1), end_date=date(2026, 12, 15), is_current=True
        )

        self.lvl_a = ClassLevel.objects.create(school=self.school_a, name='Primary 1', numeric_level=1)
        self.lvl_a2 = ClassLevel.objects.create(school=self.school_a, name='Primary 2', numeric_level=2)
        self.lvl_b = ClassLevel.objects.create(school=self.school_b, name='Primary 1', numeric_level=1)

        self.class_a = SchoolClass.objects.create(school=self.school_a, name='Primary 1A', level=self.lvl_a, teacher=self.teacher_a, academic_year=self.year_a)
        self.class_b = SchoolClass.objects.create(school=self.school_b, name='Primary 1B', level=self.lvl_b, teacher=self.teacher_b, academic_year=self.year_b)

        self.sp_a = StudentProfile.objects.create(user=self.student_a, admission_number='M1A001', current_class=self.class_a, parent=self.parent_a)
        self.sp_b = StudentProfile.objects.create(user=self.student_b, admission_number='M1B001', current_class=self.class_b, parent=self.parent_b)

        self.fee_type_a = FeeType.objects.create(school=self.school_a, name='Tuition A', amount=Decimal('50000.00'), level=self.lvl_a)
        self.fee_type_b = FeeType.objects.create(school=self.school_b, name='Tuition B', amount=Decimal('80000.00'), level=self.lvl_b)
        self.fee_a = StudentFee.objects.create(school=self.school_a, student=self.student_a, fee_type=self.fee_type_a, term=self.term_a, status='outstanding')
        self.fee_b = StudentFee.objects.create(school=self.school_b, student=self.student_b, fee_type=self.fee_type_b, term=self.term_b, status='outstanding')

    # ── Sector 01: Tenancy ────────────────────────────────────────────────────

    def test_term_and_year_save_do_not_wipe_other_school(self):
        self.term_a.is_current = True
        self.term_a.save()
        self.term_b.refresh_from_db()
        self.year_b.refresh_from_db()
        self.assertTrue(self.term_b.is_current)
        self.assertTrue(self.year_b.is_current)

    def test_term_get_next_term_is_school_scoped(self):
        next_year_b = AcademicYear.objects.create(
            school=self.school_b, name='2027/2028', start_date=date(2027, 9, 1), end_date=date(2028, 7, 31)
        )
        Term.objects.create(
            academic_year=next_year_b, name='1st Term', start_date=date(2027, 9, 1), end_date=date(2027, 12, 15)
        )
        # School A has no subsequent term/year, must NOT return School B's term
        self.assertIsNone(self.term_a.get_next_term())

    def test_billing_services_are_strictly_tenant_scoped(self):
        # Delete pre-created fees so auto-billing runs cleanly
        StudentFee.objects.all().delete()
        count_cross = bill_student_for_active_term(self.student_a, term=self.term_b, actor=self.admin_a)
        self.assertEqual(count_cross, 0)
        self.assertEqual(StudentFee.objects.count(), 0)

        count_a = bill_enrolled_students_for_term(self.term_a, actor=self.admin_a)
        self.assertEqual(count_a, 1)
        self.assertTrue(StudentFee.objects.filter(school=self.school_a, student=self.student_a).exists())
        self.assertFalse(StudentFee.objects.filter(student=self.student_b).exists())

    def test_rollover_only_promotes_own_school(self):
        next_year_a = AcademicYear.objects.create(
            school=self.school_a, name='2027/2028', start_date=date(2027, 9, 1), end_date=date(2028, 7, 31)
        )
        self.client.force_authenticate(user=self.admin_a)
        res = self.client.post(f'/api/academics/years/{next_year_a.id}/rollover/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)

        self.sp_a.refresh_from_db()
        self.sp_b.refresh_from_db()
        self.year_b.refresh_from_db()
        self.assertEqual(self.sp_a.current_class.academic_year_id, next_year_a.id)
        self.assertEqual(self.sp_b.current_class_id, self.class_b.id)
        self.assertTrue(self.year_b.is_current)

    def test_suspended_school_user_cannot_bypass_via_header(self):
        # Use a real JWT Bearer token so ActiveUserMiddleware + TenantMiddleware run identically to production
        token = str(RefreshToken.for_user(self.admin_a).access_token)
        self.school_a.status = 'suspended'
        self.school_a.save(update_fields=['status'])
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {token}')
        res = self.client.get('/api/auth/students/', HTTP_X_SCHOOL_SLUG='beta-m1')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

    def test_unknown_tenant_slug_fails_closed(self):
        res = self.client.get('/api/tenant/config/', HTTP_X_SCHOOL_SLUG='does-not-exist')
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)

    def test_accounts_and_finance_viewsets_isolated_across_schools(self):
        SupportTicket.objects.create(school=self.school_b, parent=self.parent_b, subject='Beta Ticket')
        PaymentRecord.objects.create(student_fee=self.fee_b, amount=Decimal('1000.00'), payment_method='cash', is_confirmed=True)
        Payroll.objects.create(school=self.school_b, teacher=self.teacher_b, month=1, year=2026, basic_salary=Decimal('250000.00'))

        self.client.force_authenticate(user=self.admin_a)

        teachers = self.client.get('/api/auth/teachers/').data
        teacher_ids = [str(t['id']) for t in teachers.get('results', teachers)]
        self.assertIn(str(self.teacher_a.id), teacher_ids)
        self.assertNotIn(str(self.teacher_b.id), teacher_ids)

        parents = self.client.get('/api/auth/parents/').data
        parent_ids = [str(p['id']) for p in parents.get('results', parents)]
        self.assertIn(str(self.parent_a.id), parent_ids)
        self.assertNotIn(str(self.parent_b.id), parent_ids)

        tickets = self.client.get('/api/auth/tickets/').data
        self.assertEqual(len(tickets), 0)

        payments = self.client.get('/api/finance/payments/').data
        self.assertEqual(len(payments.get('results', payments)), 0)

        payrolls = self.client.get('/api/finance/payroll/').data
        self.assertEqual(len(payrolls.get('results', payrolls)), 0)

        stats = self.client.get('/api/auth/dashboard/stats/').data
        self.assertEqual(stats['total_pupils'], 1)
        self.assertEqual(stats['total_teachers'], 1)

        # Notification broadcast scoped strictly to School A
        notif_res = self.client.post('/api/auth/notifications/', {
            'title': 'Alpha Only',
            'message': 'Hello Alpha',
            'audience': 'all_teachers',
        }, format='json')
        self.assertEqual(notif_res.status_code, status.HTTP_201_CREATED)
        self.assertTrue(Notification.objects.filter(recipient=self.teacher_a, title='Alpha Only').exists())
        self.assertFalse(Notification.objects.filter(recipient=self.teacher_b, title='Alpha Only').exists())

    def test_attendance_and_event_serializer_isolated(self):
        TeacherAttendance.objects.create(school=self.school_b, teacher=self.teacher_b, date=date(2026, 9, 2), status='present')
        AttendanceSubmission.objects.create(school_class=self.class_b, date=date(2026, 9, 2), submitted_by=self.teacher_b)

        self.client.force_authenticate(user=self.admin_a)
        ta = self.client.get('/api/attendance/teachers/').data
        self.assertEqual(len(ta.get('results', ta)), 0)
        subs = self.client.get('/api/attendance/submissions/').data
        self.assertEqual(len(subs.get('results', subs)), 0)

        event = SchoolEvent.objects.create(
            title='Sports Day', date=date(2026, 10, 10), start_time=time(9, 0), end_time=time(12, 0), term=self.term_a
        )
        serialized = SchoolEventSerializer(event).data
        self.assertIn('timeline_status', serialized)
        # Event notification reached School A only
        self.assertTrue(Notification.objects.filter(recipient=self.teacher_a, title='Calendar: Sports Day').exists())
        self.assertFalse(Notification.objects.filter(recipient=self.teacher_b, title='Calendar: Sports Day').exists())

    # ── Sector 02: Security, RBAC & Audit ─────────────────────────────────────

    def test_bursar_cannot_self_escalate_via_assign_role(self):
        bursar_role = SchoolRole.objects.get(school=self.school_a, slug='bursar')
        head_role = SchoolRole.objects.get(school=self.school_a, slug='headmaster')
        bursar = User.objects.create_user(
            email='bursar_m1@m1.edu', username='bursar_m1', password='Password123!',
            first_name='Bur', last_name='Sar', role='admin', is_staff=True,
            school=self.school_a, school_role=bursar_role,
        )
        self.client.force_authenticate(user=bursar)
        res = self.client.post('/api/tenant/roles/assign/', {
            'user_id': str(bursar.id),
            'role_id': str(head_role.id),
        })
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        bursar.refresh_from_db()
        self.assertEqual(bursar.school_role_id, bursar_role.id)

    def test_refresh_token_rotation_blacklists_old_token(self):
        login_res = self.client.post(reverse('accounts:login'), {
            'identifier': 'admin_a@m1.edu',
            'password': 'Password123!',
        }, format='json')
        self.assertEqual(login_res.status_code, status.HTTP_200_OK)
        old_cookie = login_res.cookies['refresh_token'].value

        # AuditLogMiddleware should record the real authenticated actor on LOGIN
        login_log = ActivityAuditLog.objects.filter(action='LOGIN', path='/api/auth/login/').order_by('-timestamp').first()
        self.assertIsNotNone(login_log)
        self.assertEqual(login_log.actor_email, 'admin_a@m1.edu')

        # Refresh rotates and blacklists old cookie
        self.client.cookies['refresh_token'] = old_cookie
        ref1 = self.client.post('/api/auth/token/refresh/')
        self.assertEqual(ref1.status_code, status.HTTP_200_OK)

        # Replay of old refresh token must fail
        self.client.cookies['refresh_token'] = old_cookie
        ref2 = self.client.post('/api/auth/token/refresh/')
        self.assertEqual(ref2.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_platform_refresh_rejects_school_token(self):
        school_refresh = RefreshToken.for_user(self.admin_a)
        self.client.cookies['platform_refresh_token'] = str(school_refresh)
        res = self.client.post('/api/platform/auth/refresh/')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

    def test_pagination_all_is_capped(self):
        self.client.force_authenticate(user=self.admin_a)
        res = self.client.get('/api/auth/students/?page_size=all')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertIn('results', res.data)

    # ── Sector 05: Finance, Paystack & Payroll ────────────────────────────────

    def test_payment_transaction_id_unique_constraint_and_ledger_protection(self):
        p1 = PaymentRecord.objects.create(
            student_fee=self.fee_a, amount=Decimal('10000.00'), payment_method='cash',
            transaction_id='DUP-REF-1', is_confirmed=True,
        )
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                PaymentRecord.objects.create(
                    student_fee=self.fee_a, amount=Decimal('5000.00'), payment_method='cash',
                    transaction_id='DUP-REF-1', is_confirmed=True,
                )

        # Confirmed payment cannot be deleted or amount mutated via API
        self.client.force_authenticate(user=self.admin_a)
        del_res = self.client.delete(f'/api/finance/payments/{p1.id}/')
        self.assertEqual(del_res.status_code, status.HTTP_400_BAD_REQUEST)
        patch_res = self.client.patch(f'/api/finance/payments/{p1.id}/', {'amount': '1.00'}, format='json')
        self.assertEqual(patch_res.status_code, status.HTTP_400_BAD_REQUEST)

        # StudentFee balance fields are read-only
        fee_patch = self.client.patch(f'/api/finance/student-fees/{self.fee_a.id}/', {
            'amount_paid': '50000.00', 'status': 'paid',
        }, format='json')
        self.assertEqual(fee_patch.status_code, status.HTTP_200_OK)
        self.fee_a.refresh_from_db()
        self.assertEqual(self.fee_a.amount_paid, Decimal('0.00'))
        self.assertEqual(self.fee_a.status, 'outstanding')

    def test_teacher_cannot_view_fees_or_payments(self):
        self.client.force_authenticate(user=self.teacher_a)
        fees = self.client.get('/api/finance/student-fees/').data
        payments = self.client.get('/api/finance/payments/').data
        self.assertEqual(len(fees.get('results', fees)), 0)
        self.assertEqual(len(payments.get('results', payments)), 0)

    @override_settings(PAYSTACK_SECRET_KEY='sk_test_m1_secret')
    @patch('finance.views.requests.get')
    def test_verify_paystack_enforces_currency_and_authz(self, mock_get):
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            'status': True,
            'data': {
                'status': 'success',
                'currency': 'USD',
                'amount': 5000000,
                'metadata': {'student_fee_id': str(self.fee_a.id), 'amount': '50000.00'},
            },
        }
        mock_get.return_value = mock_resp

        self.client.force_authenticate(user=self.parent_a)
        res_cur = self.client.post('/api/finance/student-fees/verify_paystack/', {'reference': 'REF-USD-1'}, format='json')
        self.assertEqual(res_cur.status_code, status.HTTP_400_BAD_REQUEST)

        # Now valid NGN, but called by School B admin -> 403
        mock_resp.json.return_value['data']['currency'] = 'NGN'
        self.client.force_authenticate(user=self.admin_b)
        res_cross = self.client.post('/api/finance/student-fees/verify_paystack/', {'reference': 'REF-NGN-CROSS'}, format='json')
        self.assertEqual(res_cross.status_code, status.HTTP_403_FORBIDDEN)

    def test_payroll_guards_self_approval_workflow_and_audit_protect(self):
        bursar_role = SchoolRole.objects.get(school=self.school_a, slug='bursar')
        bursar = User.objects.create_user(
            email='bursar_pay@m1.edu', username='bursar_pay', password='Password123!',
            first_name='Pay', last_name='Bursar', role='admin', is_staff=True,
            school=self.school_a, school_role=bursar_role,
        )
        own_payroll = Payroll.objects.create(
            school=self.school_a, teacher=bursar, month=2, year=2026, basic_salary=Decimal('120000.00'), status='draft'
        )
        PayrollAuditLog.objects.create(payroll=own_payroll, user=bursar, action='payroll_created')

        self.client.force_authenticate(user=bursar)
        # Self-approval blocked
        res_self = self.client.post(f'/api/finance/payroll/{own_payroll.id}/approve/')
        self.assertEqual(res_self.status_code, status.HTTP_403_FORBIDDEN)

        # Cannot jump directly from draft to paid
        res_paid = self.client.post(f'/api/finance/payroll/{own_payroll.id}/mark_paid/')
        self.assertEqual(res_paid.status_code, status.HTTP_400_BAD_REQUEST)

        # Direct deletion protected by PayrollAuditLog FK
        with self.assertRaises(ProtectedError):
            own_payroll.delete()

    # ── Additional 9-Area Verification Tests ──────────────────────────────────

    def test_strict_tenant_cannot_access_legacy_unowned_records(self):
        """Legacy school=None records must NEVER be reachable by a strict tenant user or header."""
        orphan_year = AcademicYear.objects.create(
            school=None, name='2024/2025-ORPHAN', start_date=date(2024, 9, 1), end_date=date(2025, 7, 31)
        )
        orphan_term = Term.objects.create(
            academic_year=orphan_year, name='1st Term', start_date=date(2024, 9, 1), end_date=date(2024, 12, 15)
        )
        orphan_lvl = ClassLevel.objects.create(school=None, name='Orphan Level', numeric_level=99)
        orphan_class = SchoolClass.objects.create(school=None, name='Orphan 1A', level=orphan_lvl, academic_year=orphan_year)
        orphan_student = User.objects.create_user(
            email='orphan_s@legacy.edu', username='orphan_s', password='Password123!',
            first_name='Orphan', last_name='Student', role='student', school=None,
        )
        orphan_teacher = User.objects.create_user(
            email='orphan_t@legacy.edu', username='orphan_t', password='Password123!',
            first_name='Orphan', last_name='Teacher', role='teacher', school=None,
        )
        orphan_parent = User.objects.create_user(
            email='orphan_p@legacy.edu', username='orphan_p', password='Password123!',
            first_name='Orphan', last_name='Parent', role='parent', school=None,
        )
        orphan_ft = FeeType.objects.create(school=None, name='Orphan Fee', amount=Decimal('10000.00'), level=orphan_lvl)
        orphan_sf = StudentFee.objects.create(school=None, student=orphan_student, fee_type=orphan_ft, term=orphan_term)
        orphan_pay = PaymentRecord.objects.create(student_fee=orphan_sf, amount=Decimal('2000.00'), payment_method='cash')
        orphan_payroll = Payroll.objects.create(school=None, teacher=orphan_teacher, month=3, year=2026, basic_salary=Decimal('90000.00'))
        orphan_ticket = SupportTicket.objects.create(school=None, parent=orphan_parent, subject='Orphan Ticket')

        self.client.force_authenticate(user=self.admin_a)
        for url in [
            f'/api/auth/students/{orphan_student.id}/',
            f'/api/auth/teachers/{orphan_teacher.id}/',
            f'/api/auth/parents/{orphan_parent.id}/',
            f'/api/auth/tickets/{orphan_ticket.id}/',
            f'/api/academics/years/{orphan_year.id}/',
            f'/api/academics/classes/{orphan_class.id}/',
            f'/api/finance/fee-types/{orphan_ft.id}/',
            f'/api/finance/student-fees/{orphan_sf.id}/',
            f'/api/finance/payments/{orphan_pay.id}/',
            f'/api/finance/payroll/{orphan_payroll.id}/',
        ]:
            res = self.client.get(url)
            self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND, f'Expected 404 for unowned record at {url}')

    def test_payment_partial_unique_allows_multiple_null_and_empty_refs(self):
        """Partial unique constraint on transaction_id must still allow multiple manual cash payments with NULL or empty refs."""
        p_null1 = PaymentRecord.objects.create(student_fee=self.fee_a, amount=Decimal('1000.00'), payment_method='cash', transaction_id=None)
        p_null2 = PaymentRecord.objects.create(student_fee=self.fee_a, amount=Decimal('1000.00'), payment_method='cash', transaction_id=None)
        p_empty1 = PaymentRecord.objects.create(student_fee=self.fee_a, amount=Decimal('1000.00'), payment_method='cash', transaction_id='')
        p_empty2 = PaymentRecord.objects.create(student_fee=self.fee_a, amount=Decimal('1000.00'), payment_method='cash', transaction_id='')
        self.assertEqual(PaymentRecord.objects.filter(id__in=[p_null1.id, p_null2.id, p_empty1.id, p_empty2.id]).count(), 4)

    @override_settings(PAYSTACK_SECRET_KEY='sk_test_webhook_secret')
    def test_paystack_webhook_logging_reconciliation_and_state_handling(self):
        def _post_webhook(payload_dict, secret='sk_test_webhook_secret'):
            body = json.dumps(payload_dict).encode('utf-8')
            sig = hmac.new(secret.encode('utf-8'), body, hashlib.sha512).hexdigest()
            return self.client.post(
                '/api/finance/paystack/webhook/',
                data=body,
                content_type='application/json',
                HTTP_X_PAYSTACK_SIGNATURE=sig,
            )

        # 1. Invalid signature -> 401
        res_bad_sig = _post_webhook({'event': 'charge.success', 'data': {}}, secret='wrong_secret')
        self.assertEqual(res_bad_sig.status_code, status.HTTP_401_UNAUTHORIZED)

        # 2. Unsupported currency -> 200 ignored + logged, no PaymentRecord created
        with self.assertLogs('finance.views', level='WARNING') as cm_cur:
            res_cur = _post_webhook({
                'event': 'charge.success',
                'data': {
                    'status': 'success', 'reference': 'WH-USD-1', 'currency': 'USD', 'amount': 5000000,
                    'metadata': {'student_fee_id': str(self.fee_a.id), 'amount': '50000.00'},
                },
            })
        self.assertEqual(res_cur.status_code, status.HTTP_200_OK)
        self.assertEqual(res_cur.data['reason'], 'unsupported_currency')
        self.assertTrue(any('unsupported currency' in m.lower() for m in cm_cur.output))
        self.assertFalse(PaymentRecord.objects.filter(transaction_id='WH-USD-1').exists())

        # 3. Amount mismatch -> 200 ignored + logged, no PaymentRecord created
        with self.assertLogs('finance.views', level='WARNING') as cm_amt:
            res_amt = _post_webhook({
                'event': 'charge.success',
                'data': {
                    'status': 'success', 'reference': 'WH-AMT-1', 'currency': 'NGN', 'amount': 100000,
                    'metadata': {'student_fee_id': str(self.fee_a.id), 'amount': '50000.00'},
                },
            })
        self.assertEqual(res_amt.status_code, status.HTTP_200_OK)
        self.assertEqual(res_amt.data['reason'], 'amount_mismatch')
        self.assertTrue(any('amount mismatch' in m.lower() for m in cm_amt.output))
        self.assertFalse(PaymentRecord.objects.filter(transaction_id='WH-AMT-1').exists())

        # 4. Already-paid fee -> 200 ignored + logged, balance unchanged
        self.fee_a.amount_paid = self.fee_a.fee_type.amount
        self.fee_a.status = 'paid'
        self.fee_a.save()
        with self.assertLogs('finance.views', level='WARNING') as cm_paid:
            res_paid = _post_webhook({
                'event': 'charge.success',
                'data': {
                    'status': 'success', 'reference': 'WH-PAID-1', 'currency': 'NGN', 'amount': 5000000,
                    'metadata': {'student_fee_id': str(self.fee_a.id), 'amount': '50000.00'},
                },
            })
        self.assertEqual(res_paid.status_code, status.HTTP_200_OK)
        self.assertEqual(res_paid.data['status'], 'ignored')
        self.assertTrue(any('already fully paid' in m.lower() for m in cm_paid.output))
        self.assertFalse(PaymentRecord.objects.filter(transaction_id='WH-PAID-1').exists())

    def test_payroll_backfill_populates_historical_school_ownership(self):
        from importlib import import_module
        from django.apps import apps as django_apps

        mig = import_module('finance.migrations.0007_payroll_school_alter_payrollauditlog_payroll_and_more')
        hist_payroll = Payroll.objects.create(
            school=None, teacher=self.teacher_a, month=5, year=2025, basic_salary=Decimal('100000.00')
        )
        mig.backfill_payroll_school(django_apps, None)
        hist_payroll.refresh_from_db()
        self.assertEqual(hist_payroll.school_id, self.school_a.id)

        # School A sees it, School B does not
        self.client.force_authenticate(user=self.admin_a)
        self.assertEqual(self.client.get(f'/api/finance/payroll/{hist_payroll.id}/').status_code, status.HTTP_200_OK)
        self.client.force_authenticate(user=self.admin_b)
        self.assertEqual(self.client.get(f'/api/finance/payroll/{hist_payroll.id}/').status_code, status.HTTP_404_NOT_FOUND)

    def test_audit_log_records_failed_and_platform_login_events(self):
        ActivityAuditLog.objects.all().delete()

        # Failed school login -> anonymous actor, 401
        bad = self.client.post(reverse('accounts:login'), {
            'identifier': 'admin_a@m1.edu', 'password': 'WrongPassword!',
        }, format='json')
        self.assertEqual(bad.status_code, status.HTTP_401_UNAUTHORIZED)
        bad_log = ActivityAuditLog.objects.filter(action='LOGIN', path='/api/auth/login/').order_by('-timestamp').first()
        self.assertIsNotNone(bad_log)
        self.assertIsNone(bad_log.actor)
        self.assertEqual(bad_log.actor_role, 'anonymous')
        self.assertEqual(bad_log.status_code, 401)

        # Platform login success -> platform_admin actor, 200
        plat_admin = User.objects.create_superuser(
            email='plat_audit@skulify.app', username='plat_audit', password='SuperPassword123!',
            first_name='Plat', last_name='Admin', is_platform_admin=True,
        )
        ok_plat = self.client.post('/api/platform/auth/login/', {
            'email': 'plat_audit@skulify.app', 'password': 'SuperPassword123!',
        }, format='json')
        self.assertEqual(ok_plat.status_code, status.HTTP_200_OK)
        plat_log = ActivityAuditLog.objects.filter(action='LOGIN', path='/api/platform/auth/login/').order_by('-timestamp').first()
        self.assertIsNotNone(plat_log)
        self.assertEqual(plat_log.actor_id, plat_admin.id)
        self.assertEqual(plat_log.actor_role, 'platform_admin')
        self.assertEqual(plat_log.status_code, 200)

    def test_school_jwt_blocked_on_all_platform_endpoints_and_body_refresh_ignored(self):
        school_refresh = RefreshToken.for_user(self.admin_a)
        school_access = str(school_refresh.access_token)

        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {school_access}')
        self.assertEqual(self.client.get('/api/platform/overview/').status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.get('/api/platform/schools/').status_code, status.HTTP_403_FORBIDDEN)

        # Body-supplied refresh token is ignored (must use HttpOnly cookie)
        self.client.credentials()
        self.client.cookies.clear()
        res_body = self.client.post('/api/platform/auth/refresh/', {'refresh': str(school_refresh)}, format='json')
        self.assertEqual(res_body.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_notification_broadcasts_and_selected_recipients_scoped_per_school(self):
        self.client.force_authenticate(user=self.admin_a)

        for audience in ('all_teachers', 'all_parents', 'all_students', 'all_staff'):
            res = self.client.post('/api/auth/notifications/', {
                'title': f'Broadcast {audience}', 'message': 'Scoped notice', 'audience': audience,
            }, format='json')
            self.assertEqual(res.status_code, status.HTTP_201_CREATED)

        # Selected broadcast attempting to target School B's teacher and parent
        res_sel = self.client.post('/api/auth/notifications/', {
            'title': 'Cross-school probe',
            'message': 'Should never reach School B',
            'audience': 'selected',
            'recipient_ids': [str(self.teacher_b.id), str(self.parent_b.id)],
        }, format='json')
        self.assertEqual(res_sel.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res_sel.data['count'], 0)

        # Zero notifications should exist for any School B user
        self.assertEqual(
            Notification.objects.filter(recipient__school=self.school_b).count(),
            0,
        )

    def test_private_s3_storage_generates_presigned_urls_by_default(self):
        with override_settings(
            S3_BUCKET_NAME='skulify-private-media',
            S3_ACCESS_KEY_ID='AKIATESTKEY123456',
            S3_SECRET_ACCESS_KEY='test-secret-key-for-signing',
            S3_ENDPOINT_URL='https://example.r2.cloudflarestorage.com',
            S3_REGION_NAME='auto',
            S3_CUSTOM_DOMAIN='cdn.skulify.edu.ng',
            S3_QUERYSTRING_AUTH=True,
            S3_ADDRESSING_STYLE='path',
            S3_LOCATION='media',
        ):
            from portal.storage import S3MediaStorage

            storage = S3MediaStorage()
            self.assertTrue(storage.querystring_auth)
            self.assertIsNone(storage.custom_domain)
            signed_url = storage.url('parent_documents/birth_cert.pdf')
            self.assertIn('X-Amz-Algorithm=AWS4-HMAC-SHA256', signed_url)
            self.assertIn('X-Amz-Signature=', signed_url)
            self.assertIn('X-Amz-Expires=', signed_url)
            self.assertNotIn('cdn.skulify.edu.ng', signed_url)

