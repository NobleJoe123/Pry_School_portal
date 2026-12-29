import shutil
import tempfile
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from academics.models import AcademicYear, Term, ClassLevel, SchoolClass, Subject, LessonMaterial
from accounts.models import StudentProfile
from tenants.models import (
    School, SchoolRole, PermissionCatalog, DEFAULT_PERMISSIONS, ActivityAuditLog,
)

User = get_user_model()


def _pdf_bytes(marker=b'V1'):
    return b'%PDF-1.4\n% ' + marker + b'\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n'


class CrossModuleSecurityRegressionTests(APITestCase):
    """M2-SEC-001: Cross-module security regression audit across RBAC, tenancy, media, auth, and audit logs."""

    def setUp(self):
        self._media_tmp = tempfile.mkdtemp(prefix='skulify_sec001_')
        self._override = override_settings(
            MEDIA_ROOT=self._media_tmp,
            STORAGES={
                'default': {'BACKEND': 'django.core.files.storage.FileSystemStorage'},
                'staticfiles': {'BACKEND': 'django.contrib.staticfiles.storage.StaticFilesStorage'},
            },
        )
        self._override.enable()

        for code, name, module, desc in DEFAULT_PERMISSIONS:
            PermissionCatalog.objects.get_or_create(
                code=code, defaults={'name': name, 'module': module, 'description': desc}
            )

        self.school_a = School.objects.create(name='Sec001 Alpha', slug='sec001-alpha')
        self.school_b = School.objects.create(name='Sec001 Beta', slug='sec001-beta')

        self.bursar_role = SchoolRole.objects.create(
            school=self.school_a, name='Bursar', slug='bursar', base_role='admin'
        )
        self.bursar_role.permissions.set(
            PermissionCatalog.objects.filter(code__in=['students.view', 'finance.view', 'finance.manage'])
        )

        self.admin_a = User.objects.create_user(
            email='admin_a@sec001.test', username='admin_a_sec001', password='password123',
            role='admin', school=self.school_a, first_name='Admin', last_name='Alpha'
        )
        self.bursar_a = User.objects.create_user(
            email='bursar_a@sec001.test', username='bursar_a_sec001', password='password123',
            role='admin', school=self.school_a, school_role=self.bursar_role,
            first_name='Bursar', last_name='Alpha'
        )
        self.teacher_a = User.objects.create_user(
            email='teacher_a@sec001.test', username='teacher_a_sec001', password='password123',
            role='teacher', school=self.school_a, first_name='Teacher', last_name='Alpha'
        )
        self.admin_b = User.objects.create_user(
            email='admin_b@sec001.test', username='admin_b_sec001', password='password123',
            role='admin', school=self.school_b, first_name='Admin', last_name='Beta'
        )

        self.year_a = AcademicYear.objects.create(
            school=self.school_a, name='2026/2027', start_date='2026-09-01', end_date='2027-07-20', is_current=True
        )
        self.term_a = Term.objects.create(
            academic_year=self.year_a, name='1st Term', start_date='2026-09-01', end_date='2026-12-15', is_current=True
        )
        self.level_a = ClassLevel.objects.create(school=self.school_a, name='Primary 2', numeric_level=2)
        self.class_a = SchoolClass.objects.create(
            school=self.school_a, name='Primary 2A', level=self.level_a, teacher=self.teacher_a, academic_year=self.year_a
        )
        self.subject_a = Subject.objects.create(school=self.school_a, name='English', code='ENG-SEC')
        self.student_a = User.objects.create_user(
            email='stud_a@sec001.test', username='stud_a_sec001', password='password123',
            role='student', school=self.school_a, first_name='Pupil', last_name='Alpha'
        )
        StudentProfile.objects.create(
            user=self.student_a, admission_number='SEC-001', current_class=self.class_a
        )

    def tearDown(self):
        self._override.disable()
        shutil.rmtree(self._media_tmp, ignore_errors=True)

    def test_signed_download_token_invalidated_when_file_replaced_or_deleted(self):
        """Check A & B: Token is bound to the exact file version and rejected after replacement or deletion."""
        self.client.force_authenticate(user=self.teacher_a)
        created = self.client.post(reverse('lessonmaterial-list'), {
            'school_class': str(self.class_a.id),
            'subject': str(self.subject_a.id),
            'term': str(self.term_a.id),
            'week': 'Week 1',
            'topic': 'Versioned Handout',
            'objectives': 'Read handout v1',
            'file': SimpleUploadedFile('v1.pdf', _pdf_bytes(b'V1'), content_type='application/pdf'),
        }, format='multipart')
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        mat_id = created.data['id']

        # Obtain signed URL for v1
        dl1 = self.client.get(reverse('lessonmaterial-download', args=[mat_id]))
        self.assertEqual(dl1.status_code, status.HTTP_200_OK)
        v1_url = dl1.data['download_url']

        # Replace file with v2
        with self.captureOnCommitCallbacks(execute=True):
            replaced = self.client.patch(
                reverse('lessonmaterial-detail', args=[mat_id]),
                {'file': SimpleUploadedFile('v2.pdf', _pdf_bytes(b'V2'), content_type='application/pdf')},
                format='multipart',
            )
        self.assertEqual(replaced.status_code, status.HTTP_200_OK)

        # Old v1 token MUST NOT download v2 (rejected with 403)
        res_old_token = self.client.get(v1_url)
        self.assertEqual(res_old_token.status_code, status.HTTP_403_FORBIDDEN)

        # New v2 token downloads v2 with safe headers
        dl2 = self.client.get(reverse('lessonmaterial-download', args=[mat_id]))
        self.assertEqual(dl2.status_code, status.HTTP_200_OK)
        res_v2 = self.client.get(dl2.data['download_url'])
        self.assertEqual(res_v2.status_code, status.HTTP_200_OK)
        self.assertIn('attachment;', res_v2['Content-Disposition'])
        self.assertEqual(res_v2['X-Content-Type-Options'], 'nosniff')
        self.assertIn(b'V2', b''.join(res_v2.streaming_content))
        res_v2.close()

        # After deletion, v2 token returns 404
        with self.captureOnCommitCallbacks(execute=True):
            self.client.delete(reverse('lessonmaterial-detail', args=[mat_id]))
        self.assertEqual(self.client.get(dl2.data['download_url']).status_code, status.HTTP_404_NOT_FOUND)

    def test_storage_deletion_failure_after_commit_does_not_break_replacement(self):
        """Check C: Storage deletion error during post-commit cleanup is handled safely."""
        self.client.force_authenticate(user=self.teacher_a)
        created = self.client.post(reverse('lessonmaterial-list'), {
            'school_class': str(self.class_a.id),
            'subject': str(self.subject_a.id),
            'term': str(self.term_a.id),
            'week': 'Week 2',
            'topic': 'Cleanup Resilience',
            'objectives': 'Handle delete errors gracefully',
            'file': SimpleUploadedFile('old.pdf', _pdf_bytes(b'OLD'), content_type='application/pdf'),
        }, format='multipart')
        mat = LessonMaterial.objects.get(id=created.data['id'])

        with patch.object(mat.file.storage, 'delete', side_effect=OSError('Transient storage outage')):
            with self.captureOnCommitCallbacks(execute=True):
                res = self.client.patch(
                    reverse('lessonmaterial-detail', args=[mat.id]),
                    {'file': SimpleUploadedFile('new.pdf', _pdf_bytes(b'NEW'), content_type='application/pdf')},
                    format='multipart',
                )
        self.assertEqual(res.status_code, status.HTTP_200_OK)

    def test_custom_actions_cannot_bypass_rbac_or_platform_boundaries(self):
        """Check RBAC + platform boundaries across custom actions."""
        # Bursar cannot call AcademicYear set-current, Term set-current, or assign roles
        self.client.force_authenticate(user=self.bursar_a)
        self.assertEqual(
            self.client.post(reverse('academicyear-set-current', args=[self.year_a.id])).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post(reverse('term-set-current', args=[self.term_a.id])).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post('/api/tenant/roles/assign/', {
                'user_id': str(self.bursar_a.id),
                'role_id': str(self.bursar_role.id),
            }, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # School admin cannot access Super Admin platform endpoints
        self.client.force_authenticate(user=self.admin_a)
        self.assertEqual(
            self.client.get('/api/platform/schools/').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.get('/api/platform/audit-logs/').status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_cross_tenant_header_spoofing_blocked_across_modules(self):
        """School B admin sending X-School-Slug: sec001-alpha still cannot reach School A resources."""
        self.client.force_authenticate(user=self.admin_b)
        headers = {'HTTP_X_SCHOOL_SLUG': self.school_a.slug}

        res_students = self.client.get(reverse('accounts:student-list'), **headers)
        self.assertEqual(res_students.status_code, status.HTTP_200_OK)
        rows = res_students.data.get('results', res_students.data) if isinstance(res_students.data, dict) else res_students.data
        self.assertEqual(len(rows), 0)

        res_classes = self.client.get(reverse('schoolclass-list'), **headers)
        self.assertEqual(res_classes.status_code, status.HTTP_200_OK)
        cls_rows = res_classes.data.get('results', res_classes.data) if isinstance(res_classes.data, dict) else res_classes.data
        self.assertEqual(len(cls_rows), 0)
