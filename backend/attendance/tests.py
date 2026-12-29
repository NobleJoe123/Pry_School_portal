from django.urls import reverse
from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase
from rest_framework import status
from academics.models import AcademicYear, Term, ClassLevel, SchoolClass
from accounts.models import StudentProfile

User = get_user_model()


class AttendancePermissionTests(APITestCase):
    def setUp(self):
        self.year = AcademicYear.objects.create(
            name="2026/2027", start_date="2026-09-01", end_date="2027-07-20", is_current=True
        )
        self.term = Term.objects.create(
            academic_year=self.year, name="1st Term", start_date="2026-09-01", end_date="2026-12-15", is_current=True
        )
        self.level = ClassLevel.objects.create(name="Primary 3", numeric_level=3)
        self.teacher_a = User.objects.create_user(
            email="att_ta@test.com", username="att_ta", password="password123", role="teacher",
            first_name="Att", last_name="TeacherA"
        )
        self.teacher_b = User.objects.create_user(
            email="att_tb@test.com", username="att_tb", password="password123", role="teacher",
            first_name="Att", last_name="TeacherB"
        )
        self.school_class = SchoolClass.objects.create(
            name="Primary 3A", level=self.level, teacher=self.teacher_a, academic_year=self.year
        )
        self.student = User.objects.create_user(
            email="att_stud@test.com", username="att_stud", password="password123", role="student",
            first_name="Att", last_name="Student"
        )
        StudentProfile.objects.create(user=self.student, admission_number="ADM-ATT-1", current_class=self.school_class)
        self.parent = User.objects.create_user(
            email="att_par@test.com", username="att_par", password="password123", role="parent",
            first_name="Att", last_name="Parent"
        )

    def test_student_and_parent_cannot_mark_attendance(self):
        for actor in (self.student, self.parent):
            self.client.force_authenticate(user=actor)
            res = self.client.post(reverse('studentattendance-list'), {
                'student': self.student.id,
                'school_class': self.school_class.id,
                'term': self.term.id,
                'status': 'present',
            })
            self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

            res_bulk = self.client.post(reverse('studentattendance-bulk-mark'), {
                'school_class': self.school_class.id,
                'records': [{'student_id': str(self.student.id), 'status': 'present'}],
            }, format='json')
            self.assertEqual(res_bulk.status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_cannot_modify_teacher_attendance_or_other_class(self):
        self.client.force_authenticate(user=self.teacher_b)
        res_other_class = self.client.post(reverse('studentattendance-list'), {
            'student': self.student.id,
            'school_class': self.school_class.id,
            'term': self.term.id,
            'status': 'present',
        })
        self.assertEqual(res_other_class.status_code, status.HTTP_403_FORBIDDEN)

        res_teacher_att = self.client.post(reverse('teacherattendance-list'), {
            'teacher': self.teacher_b.id,
            'status': 'present',
        })
        self.assertEqual(res_teacher_att.status_code, status.HTTP_403_FORBIDDEN)


class AttendanceIntegrityAndIsolationTests(APITestCase):
    """M2-ATT-001 & M2-ATT-002: Lock/reopen audit trail, validation, RBAC, and tenant isolation."""

    def setUp(self):
        from tenants.models import School, SchoolRole, PermissionCatalog, DEFAULT_PERMISSIONS
        for code, name, module, desc in DEFAULT_PERMISSIONS:
            PermissionCatalog.objects.get_or_create(
                code=code, defaults={'name': name, 'module': module, 'description': desc}
            )

        self.school_a = School.objects.create(name='Alpha Academy', slug='alpha-att')
        self.school_b = School.objects.create(name='Beta Academy', slug='beta-att')

        self.headmaster_role = SchoolRole.objects.create(
            school=self.school_a, name='Headmaster', slug='headmaster', base_role='admin'
        )
        self.headmaster_role.permissions.set(PermissionCatalog.objects.all())

        self.bursar_role = SchoolRole.objects.create(
            school=self.school_a, name='Bursar', slug='bursar', base_role='admin'
        )
        self.bursar_role.permissions.set(
            PermissionCatalog.objects.filter(code__in=['students.view', 'finance.view', 'finance.manage'])
        )

        self.teacher_role = SchoolRole.objects.create(
            school=self.school_a, name='Class Teacher', slug='class-teacher', base_role='teacher'
        )
        self.teacher_role.permissions.set(
            PermissionCatalog.objects.filter(code__in=['students.view', 'attendance.mark'])
        )

        self.admin_a = User.objects.create_user(
            email='admin_a@att.test', username='admin_a_att', password='password123',
            role='admin', school=self.school_a, school_role=self.headmaster_role,
            first_name='Admin', last_name='Alpha'
        )
        self.bursar_a = User.objects.create_user(
            email='bursar_a@att.test', username='bursar_a_att', password='password123',
            role='admin', school=self.school_a, school_role=self.bursar_role,
            first_name='Bursar', last_name='Alpha'
        )
        self.teacher_a = User.objects.create_user(
            email='teacher_a@att.test', username='teacher_a_att', password='password123',
            role='teacher', school=self.school_a, school_role=self.teacher_role,
            first_name='Teacher', last_name='Alpha'
        )
        self.teacher_a2 = User.objects.create_user(
            email='teacher_a2@att.test', username='teacher_a2_att', password='password123',
            role='teacher', school=self.school_a, school_role=self.teacher_role,
            first_name='Teacher2', last_name='Alpha'
        )
        self.admin_b = User.objects.create_user(
            email='admin_b@att.test', username='admin_b_att', password='password123',
            role='admin', school=self.school_b,
            first_name='Admin', last_name='Beta'
        )

        self.year_a = AcademicYear.objects.create(
            school=self.school_a, name='2026/2027', start_date='2026-09-01', end_date='2027-07-20', is_current=True
        )
        self.term_a = Term.objects.create(
            academic_year=self.year_a, name='1st Term', start_date='2026-09-01', end_date='2026-12-15', is_current=True
        )
        self.level_a = ClassLevel.objects.create(school=self.school_a, name='Primary 4', numeric_level=4)
        self.class_a1 = SchoolClass.objects.create(
            school=self.school_a, name='Primary 4A', level=self.level_a, teacher=self.teacher_a, academic_year=self.year_a
        )
        self.class_a2 = SchoolClass.objects.create(
            school=self.school_a, name='Primary 4B', level=self.level_a, teacher=self.teacher_a2, academic_year=self.year_a
        )

        self.year_b = AcademicYear.objects.create(
            school=self.school_b, name='2026/2027', start_date='2026-09-01', end_date='2027-07-20', is_current=True
        )
        self.term_b = Term.objects.create(
            academic_year=self.year_b, name='1st Term', start_date='2026-09-01', end_date='2026-12-15', is_current=True
        )
        self.level_b = ClassLevel.objects.create(school=self.school_b, name='Primary 4', numeric_level=4)
        self.class_b = SchoolClass.objects.create(
            school=self.school_b, name='Primary 4B-Beta', level=self.level_b, academic_year=self.year_b
        )

        self.parent_a = User.objects.create_user(
            email='parent_a@att.test', username='parent_a_att', password='password123',
            role='parent', school=self.school_a, first_name='Parent', last_name='Alpha'
        )
        self.student_a1 = User.objects.create_user(
            email='stud_a1@att.test', username='stud_a1_att', password='password123',
            role='student', school=self.school_a, first_name='Pupil', last_name='One'
        )
        StudentProfile.objects.create(
            user=self.student_a1, admission_number='ATT-A-001', current_class=self.class_a1, parent=self.parent_a
        )
        self.student_a2 = User.objects.create_user(
            email='stud_a2@att.test', username='stud_a2_att', password='password123',
            role='student', school=self.school_a, first_name='Pupil', last_name='Two'
        )
        StudentProfile.objects.create(
            user=self.student_a2, admission_number='ATT-A-002', current_class=self.class_a1
        )
        self.student_other_class = User.objects.create_user(
            email='stud_a3@att.test', username='stud_a3_att', password='password123',
            role='student', school=self.school_a, first_name='Pupil', last_name='OtherClass'
        )
        StudentProfile.objects.create(
            user=self.student_other_class, admission_number='ATT-A-003', current_class=self.class_a2
        )
        self.student_b = User.objects.create_user(
            email='stud_b@att.test', username='stud_b_att', password='password123',
            role='student', school=self.school_b, first_name='Pupil', last_name='Beta'
        )
        StudentProfile.objects.create(
            user=self.student_b, admission_number='ATT-B-001', current_class=self.class_b
        )

    def test_bulk_mark_locks_supports_late_excused_and_prevents_duplicates(self):
        from attendance.models import StudentAttendance, AttendanceSubmission
        self.client.force_authenticate(user=self.teacher_a)

        # Duplicate student_id in payload is rejected
        dup_res = self.client.post(reverse('studentattendance-bulk-mark'), {
            'school_class': str(self.class_a1.id),
            'term': str(self.term_a.id),
            'date': '2026-10-05',
            'records': [
                {'student_id': str(self.student_a1.id), 'status': 'present'},
                {'student_id': str(self.student_a1.id), 'status': 'late'},
            ],
        }, format='json')
        self.assertEqual(dup_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Invalid status is rejected
        bad_status = self.client.post(reverse('studentattendance-bulk-mark'), {
            'school_class': str(self.class_a1.id),
            'term': str(self.term_a.id),
            'date': '2026-10-05',
            'records': [{'student_id': str(self.student_a1.id), 'status': 'truant'}],
        }, format='json')
        self.assertEqual(bad_status.status_code, status.HTTP_400_BAD_REQUEST)

        # Valid submission with late & excused statuses succeeds and locks
        res = self.client.post(reverse('studentattendance-bulk-mark'), {
            'school_class': str(self.class_a1.id),
            'term': str(self.term_a.id),
            'date': '2026-10-05',
            'records': [
                {'student_id': str(self.student_a1.id), 'status': 'late', 'remarks': 'Traffic'},
                {'student_id': str(self.student_a2.id), 'status': 'excused', 'remarks': 'Clinic'},
            ],
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK)

        sub = AttendanceSubmission.objects.get(school_class=self.class_a1, date='2026-10-05')
        self.assertTrue(sub.is_locked)
        rec1 = StudentAttendance.objects.get(student=self.student_a1, date='2026-10-05')
        self.assertEqual(rec1.status, 'late')
        self.assertTrue(rec1.is_locked)

        # Re-submitting while locked is blocked for teacher
        res_locked = self.client.post(reverse('studentattendance-bulk-mark'), {
            'school_class': str(self.class_a1.id),
            'term': str(self.term_a.id),
            'date': '2026-10-05',
            'records': [{'student_id': str(self.student_a1.id), 'status': 'present'}],
        }, format='json')
        self.assertEqual(res_locked.status_code, status.HTTP_400_BAD_REQUEST)

        # Direct PATCH cannot unlock or edit locked record
        patch_res = self.client.patch(reverse('studentattendance-detail', args=[rec1.id]), {
            'status': 'present',
            'is_locked': False,
        }, format='json')
        self.assertEqual(patch_res.status_code, status.HTTP_403_FORBIDDEN)
        rec1.refresh_from_db()
        self.assertEqual(rec1.status, 'late')
        self.assertTrue(rec1.is_locked)

    def test_reopen_requires_permission_reason_records_audit_and_restores_editing(self):
        from attendance.models import StudentAttendance, AttendanceSubmission
        from tenants.models import ActivityAuditLog

        self.client.force_authenticate(user=self.teacher_a)
        self.client.post(reverse('studentattendance-bulk-mark'), {
            'school_class': str(self.class_a1.id),
            'term': str(self.term_a.id),
            'date': '2026-10-06',
            'records': [{'student_id': str(self.student_a1.id), 'status': 'absent'}],
        }, format='json')

        # Teacher & Bursar (no attendance.reopen) are denied
        for actor in (self.teacher_a, self.bursar_a):
            self.client.force_authenticate(user=actor)
            denied = self.client.post(reverse('studentattendance-reopen'), {
                'school_class': str(self.class_a1.id),
                'date': '2026-10-06',
                'reason': 'Correction',
            }, format='json')
            self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)

        # Headmaster without reason is rejected
        self.client.force_authenticate(user=self.admin_a)
        no_reason = self.client.post(reverse('studentattendance-reopen'), {
            'school_class': str(self.class_a1.id),
            'date': '2026-10-06',
            'reason': '   ',
        }, format='json')
        self.assertEqual(no_reason.status_code, status.HTTP_400_BAD_REQUEST)

        # Headmaster with valid reason succeeds and writes audit trail
        ok = self.client.post(reverse('studentattendance-reopen'), {
            'school_class': str(self.class_a1.id),
            'date': '2026-10-06',
            'reason': 'Pupil arrived late after assembly',
        }, format='json')
        self.assertEqual(ok.status_code, status.HTTP_200_OK)

        sub = AttendanceSubmission.objects.get(school_class=self.class_a1, date='2026-10-06')
        self.assertFalse(sub.is_locked)
        self.assertEqual(sub.reopened_by_id, self.admin_a.id)
        self.assertIsNotNone(sub.reopened_at)
        self.assertEqual(sub.reopen_reason, 'Pupil arrived late after assembly')

        audit = ActivityAuditLog.objects.filter(school=self.school_a, action='REOPEN').first()
        self.assertIsNotNone(audit)
        self.assertEqual(audit.metadata.get('reason'), 'Pupil arrived late after assembly')

        # Reopening an already-unlocked submission is rejected
        again = self.client.post(reverse('studentattendance-reopen'), {
            'school_class': str(self.class_a1.id),
            'date': '2026-10-06',
            'reason': 'Second reopen',
        }, format='json')
        self.assertEqual(again.status_code, status.HTTP_400_BAD_REQUEST)

        # Teacher can now modify and re-submit
        self.client.force_authenticate(user=self.teacher_a)
        resubmit = self.client.post(reverse('studentattendance-bulk-mark'), {
            'school_class': str(self.class_a1.id),
            'term': str(self.term_a.id),
            'date': '2026-10-06',
            'records': [{'student_id': str(self.student_a1.id), 'status': 'late'}],
        }, format='json')
        self.assertEqual(resubmit.status_code, status.HTTP_200_OK)
        rec = StudentAttendance.objects.get(student=self.student_a1, date='2026-10-06')
        self.assertEqual(rec.status, 'late')
        self.assertTrue(rec.is_locked)

    def test_rejects_other_class_and_cross_tenant_students_and_reopen(self):
        self.client.force_authenticate(user=self.teacher_a)

        # Student from another class in same school rejected
        res_other_cls = self.client.post(reverse('studentattendance-bulk-mark'), {
            'school_class': str(self.class_a1.id),
            'term': str(self.term_a.id),
            'date': '2026-10-07',
            'records': [{'student_id': str(self.student_other_class.id), 'status': 'present'}],
        }, format='json')
        self.assertEqual(res_other_cls.status_code, status.HTTP_400_BAD_REQUEST)

        # Student from another school rejected
        res_other_school = self.client.post(reverse('studentattendance-bulk-mark'), {
            'school_class': str(self.class_a1.id),
            'term': str(self.term_a.id),
            'date': '2026-10-07',
            'records': [{'student_id': str(self.student_b.id), 'status': 'present'}],
        }, format='json')
        self.assertEqual(res_other_school.status_code, status.HTTP_400_BAD_REQUEST)

        # Create valid submission in School A
        self.client.post(reverse('studentattendance-bulk-mark'), {
            'school_class': str(self.class_a1.id),
            'term': str(self.term_a.id),
            'date': '2026-10-07',
            'records': [{'student_id': str(self.student_a1.id), 'status': 'present'}],
        }, format='json')

        # School B admin cannot see status, list, or reopen School A attendance
        self.client.force_authenticate(user=self.admin_b)
        list_b = self.client.get(reverse('studentattendance-list'))
        self.assertEqual(list_b.status_code, status.HTTP_200_OK)
        rows = list_b.data.get('results', list_b.data) if isinstance(list_b.data, dict) else list_b.data
        self.assertEqual(len(rows), 0)

        reopen_b = self.client.post(reverse('studentattendance-reopen'), {
            'school_class': str(self.class_a1.id),
            'date': '2026-10-07',
            'reason': 'Cross-tenant attempt',
        }, format='json')
        self.assertEqual(reopen_b.status_code, status.HTTP_404_NOT_FOUND)

    def test_parent_only_sees_linked_child_and_teacher_attendance_rbac(self):
        self.client.force_authenticate(user=self.teacher_a)
        self.client.post(reverse('studentattendance-bulk-mark'), {
            'school_class': str(self.class_a1.id),
            'term': str(self.term_a.id),
            'date': '2026-10-08',
            'records': [
                {'student_id': str(self.student_a1.id), 'status': 'present'},
                {'student_id': str(self.student_a2.id), 'status': 'absent'},
            ],
        }, format='json')

        # Parent A only sees student_a1
        self.client.force_authenticate(user=self.parent_a)
        res_parent = self.client.get(reverse('studentattendance-list'))
        self.assertEqual(res_parent.status_code, status.HTTP_200_OK)
        rows = res_parent.data.get('results', res_parent.data) if isinstance(res_parent.data, dict) else res_parent.data
        self.assertEqual(len(rows), 1)
        self.assertEqual(str(rows[0]['student']), str(self.student_a1.id))

        # Bursar cannot mark teacher attendance; Headmaster can
        self.client.force_authenticate(user=self.bursar_a)
        res_bursar = self.client.post(reverse('teacherattendance-list'), {
            'teacher': str(self.teacher_a.id),
            'date': '2026-10-08',
            'status': 'present',
        }, format='json')
        self.assertEqual(res_bursar.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.admin_a)
        res_hm = self.client.post(reverse('teacherattendance-list'), {
            'teacher': str(self.teacher_a.id),
            'date': '2026-10-08',
            'status': 'present',
        }, format='json')
        self.assertEqual(res_hm.status_code, status.HTTP_201_CREATED)
