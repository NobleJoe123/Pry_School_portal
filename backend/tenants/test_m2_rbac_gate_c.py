from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from academics.models import AcademicYear, ClassLevel, AssessmentType
from accounts.models import SupportTicket
from tenants.models import School, SchoolRole, PermissionCatalog, DEFAULT_PERMISSIONS

User = get_user_model()


class GateCRBACTests(APITestCase):
    """M2-RBAC-001 (Gate C): Dynamic SchoolRole RBAC across accounts, academics, and support tickets."""

    def setUp(self):
        for code, name, module, desc in DEFAULT_PERMISSIONS:
            PermissionCatalog.objects.get_or_create(
                code=code, defaults={'name': name, 'module': module, 'description': desc}
            )

        self.school_a = School.objects.create(name='Gate C Alpha', slug='gatec-alpha')
        self.school_b = School.objects.create(name='Gate C Beta', slug='gatec-beta')

        self.bursar_role = SchoolRole.objects.create(
            school=self.school_a, name='Bursar', slug='bursar', base_role='admin'
        )
        self.bursar_role.permissions.set(
            PermissionCatalog.objects.filter(
                code__in=['students.view', 'finance.view', 'finance.manage', 'communications.send']
            )
        )

        self.exam_officer_role = SchoolRole.objects.create(
            school=self.school_a, name='Exam Officer', slug='exam-officer', base_role='teacher'
        )
        self.exam_officer_role.permissions.set(
            PermissionCatalog.objects.filter(
                code__in=['students.view', 'academics.manage', 'scores.enter', 'reports.view', 'reports.publish']
            )
        )

        self.silent_admin_role = SchoolRole.objects.create(
            school=self.school_a, name='Data Entry Admin', slug='data-entry', base_role='admin'
        )
        self.silent_admin_role.permissions.set(
            PermissionCatalog.objects.filter(code__in=['students.view'])
        )

        self.bursar = User.objects.create_user(
            email='bursar@gatec.test', username='bursar_gatec', password='password123',
            role='admin', school=self.school_a, school_role=self.bursar_role,
            first_name='Bursar', last_name='User'
        )
        self.exam_officer = User.objects.create_user(
            email='exam@gatec.test', username='exam_gatec', password='password123',
            role='teacher', school=self.school_a, school_role=self.exam_officer_role,
            first_name='Exam', last_name='Officer'
        )
        self.silent_admin = User.objects.create_user(
            email='silent@gatec.test', username='silent_gatec', password='password123',
            role='admin', school=self.school_a, school_role=self.silent_admin_role,
            first_name='Silent', last_name='Admin'
        )
        self.parent_a = User.objects.create_user(
            email='parent_a@gatec.test', username='parent_a_gatec', password='password123',
            role='parent', school=self.school_a, first_name='Parent', last_name='Alpha'
        )
        self.ticket_a = SupportTicket.objects.create(
            school=self.school_a, parent=self.parent_a, subject='Fee inquiry', category='fees'
        )
        self.assessment_type_b = AssessmentType.objects.create(
            school=self.school_b, name='Beta Exam', weight=100
        )

    def test_bursar_denied_non_finance_mutations_but_allowed_support_tickets(self):
        self.client.force_authenticate(user=self.bursar)

        # Denied on academics, students, teachers, parents, enrollments
        res_level = self.client.post(reverse('classlevel-list'), {'name': 'Primary 6', 'numeric_level': 6}, format='json')
        self.assertEqual(res_level.status_code, status.HTTP_403_FORBIDDEN)

        res_student = self.client.post(reverse('accounts:student-list'), {
            'first_name': 'New', 'last_name': 'Pupil', 'email': 'np@gatec.test',
        }, format='json')
        self.assertEqual(res_student.status_code, status.HTTP_403_FORBIDDEN)

        res_teacher = self.client.post(reverse('accounts:teacher-list'), {
            'first_name': 'New', 'last_name': 'Teacher', 'email': 'nt@gatec.test',
        }, format='json')
        self.assertEqual(res_teacher.status_code, status.HTTP_403_FORBIDDEN)

        res_parent = self.client.post(reverse('accounts:parent-list'), {
            'first_name': 'New', 'last_name': 'Parent', 'email': 'npar@gatec.test',
        }, format='json')
        self.assertEqual(res_parent.status_code, status.HTTP_403_FORBIDDEN)

        res_enroll = self.client.get(reverse('accounts:enrollment-list'))
        self.assertEqual(res_enroll.status_code, status.HTTP_403_FORBIDDEN)

        # Allowed on SupportTicket (Bursar has communications.send)
        res_ticket_patch = self.client.patch(
            reverse('accounts:ticket-detail', args=[self.ticket_a.id]),
            {'status': 'in_progress'},
            format='json',
        )
        self.assertEqual(res_ticket_patch.status_code, status.HTTP_200_OK)

        res_ticket_reply = self.client.post(
            reverse('accounts:ticket-add-message', args=[self.ticket_a.id]),
            {'body': 'We are checking your receipt.'},
            format='json',
        )
        self.assertEqual(res_ticket_reply.status_code, status.HTTP_201_CREATED)

    def test_exam_officer_allowed_academics_manage_and_denied_other_domains_and_other_school(self):
        self.client.force_authenticate(user=self.exam_officer)

        # Allowed to create AssessmentType & ClassLevel (academics.manage)
        res_at = self.client.post(reverse('assessmenttype-list'), {
            'name': 'Mid-Term CA', 'weight': 40,
        }, format='json')
        self.assertEqual(res_at.status_code, status.HTTP_201_CREATED)

        res_level = self.client.post(reverse('classlevel-list'), {
            'school': str(self.school_a.id), 'name': 'Primary 5', 'numeric_level': 5,
        }, format='json')
        self.assertEqual(res_level.status_code, status.HTTP_201_CREATED)

        # Cross-tenant mutation of School B's AssessmentType fails with 404
        res_cross = self.client.patch(
            reverse('assessmenttype-detail', args=[self.assessment_type_b.id]),
            {'name': 'Tampered'},
            format='json',
        )
        self.assertEqual(res_cross.status_code, status.HTTP_404_NOT_FOUND)

        # Denied on students, teachers, parents, enrollments, support tickets
        res_student = self.client.post(reverse('accounts:student-list'), {
            'first_name': 'Blocked', 'last_name': 'Pupil', 'email': 'bp@gatec.test',
        }, format='json')
        self.assertEqual(res_student.status_code, status.HTTP_403_FORBIDDEN)

        res_enroll = self.client.get(reverse('accounts:enrollment-list'))
        self.assertEqual(res_enroll.status_code, status.HTTP_403_FORBIDDEN)

        res_ticket_patch = self.client.patch(
            reverse('accounts:ticket-detail', args=[self.ticket_a.id]),
            {'status': 'resolved'},
            format='json',
        )
        self.assertEqual(res_ticket_patch.status_code, status.HTTP_403_FORBIDDEN)

    def test_admin_without_communications_send_cannot_manage_support_tickets(self):
        self.client.force_authenticate(user=self.silent_admin)

        res_list = self.client.get(reverse('accounts:ticket-list'))
        self.assertEqual(res_list.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res_list.data), 0)

        res_patch = self.client.patch(
            reverse('accounts:ticket-detail', args=[self.ticket_a.id]),
            {'status': 'closed'},
            format='json',
        )
        self.assertEqual(res_patch.status_code, status.HTTP_403_FORBIDDEN)
