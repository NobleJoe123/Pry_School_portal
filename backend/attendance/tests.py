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
