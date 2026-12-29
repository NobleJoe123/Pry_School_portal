import base64
import io
import shutil
import tempfile
import time
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.signing import SignatureExpired
from django.test import override_settings
from django.urls import reverse
from PIL import Image
from rest_framework import status
from rest_framework.test import APITestCase

from academics.models import AcademicYear, Term, ClassLevel, SchoolClass, Subject, LessonMaterial
from accounts.models import StudentProfile, ParentProfile
from portal.media import (
    build_signed_media_token,
    decode_and_validate_base64_image,
    replace_model_file,
    verify_signed_media_token,
)
from portal.storage import S3MediaStorage
from tenants.models import School, SchoolBranding

User = get_user_model()


def _make_png_bytes(width=32, height=32, color=(37, 99, 235)):
    buf = io.BytesIO()
    Image.new('RGB', (width, height), color=color).save(buf, format='PNG')
    return buf.getvalue()


def _make_jpeg_bytes(width=32, height=32, color=(16, 185, 129)):
    buf = io.BytesIO()
    Image.new('RGB', (width, height), color=color).save(buf, format='JPEG')
    return buf.getvalue()


def _make_pdf_bytes():
    return b'%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n'


class MediaSecurityAndLifecycleTests(APITestCase):
    """M2-MED-001 + M2-MED-002: Validation, tenant isolation, private signed URLs, and storage lifecycle."""

    def setUp(self):
        self._media_tmp = tempfile.mkdtemp(prefix='skulify_media_test_')
        self._override = override_settings(
            MEDIA_ROOT=self._media_tmp,
            STORAGES={
                'default': {'BACKEND': 'django.core.files.storage.FileSystemStorage'},
                'staticfiles': {'BACKEND': 'django.contrib.staticfiles.storage.StaticFilesStorage'},
            },
        )
        self._override.enable()

        self.school_a = School.objects.create(name='Media Alpha', slug='media-alpha')
        self.school_b = School.objects.create(name='Media Beta', slug='media-beta')
        SchoolBranding.objects.get_or_create(school=self.school_a)

        self.admin_a = User.objects.create_user(
            email='admin_a@med.test', username='admin_a_med', password='password123',
            role='admin', school=self.school_a, first_name='Admin', last_name='Alpha'
        )
        self.admin_b = User.objects.create_user(
            email='admin_b@med.test', username='admin_b_med', password='password123',
            role='admin', school=self.school_b, first_name='Admin', last_name='Beta'
        )
        self.teacher_a = User.objects.create_user(
            email='teacher_a@med.test', username='teacher_a_med', password='password123',
            role='teacher', school=self.school_a, first_name='Teacher', last_name='Alpha'
        )
        self.parent_a = User.objects.create_user(
            email='parent_a@med.test', username='parent_a_med', password='password123',
            role='parent', school=self.school_a, first_name='Parent', last_name='Alpha'
        )
        self.parent_a_profile = ParentProfile.objects.create(user=self.parent_a, completed_profile=False)
        self.parent_a2 = User.objects.create_user(
            email='parent_a2@med.test', username='parent_a2_med', password='password123',
            role='parent', school=self.school_a, first_name='Parent2', last_name='Alpha'
        )
        ParentProfile.objects.create(user=self.parent_a2, completed_profile=True)

        self.year_a = AcademicYear.objects.create(
            school=self.school_a, name='2026/2027', start_date='2026-09-01', end_date='2027-07-20', is_current=True
        )
        self.term_a = Term.objects.create(
            academic_year=self.year_a, name='1st Term', start_date='2026-09-01', end_date='2026-12-15', is_current=True
        )
        self.level_a = ClassLevel.objects.create(school=self.school_a, name='Primary 3', numeric_level=3)
        self.class_a = SchoolClass.objects.create(
            school=self.school_a, name='Primary 3A', level=self.level_a, teacher=self.teacher_a, academic_year=self.year_a
        )
        self.subject_a = Subject.objects.create(school=self.school_a, name='Science', code='SCI-MED')

        self.student_a = User.objects.create_user(
            email='student_a@med.test', username='student_a_med', password='password123',
            role='student', school=self.school_a, first_name='Pupil', last_name='Alpha'
        )
        StudentProfile.objects.create(
            user=self.student_a, admission_number='MED-A-001', current_class=self.class_a, parent=self.parent_a
        )

    def tearDown(self):
        self._override.disable()
        shutil.rmtree(self._media_tmp, ignore_errors=True)

    # 1. Valid image upload + safe filename + replacement deletes old file
    def test_valid_image_upload_and_safe_replacement_lifecycle(self):
        self.client.force_authenticate(user=self.admin_a)
        img1 = SimpleUploadedFile('my avatar.png', _make_png_bytes(), content_type='image/png')
        url = reverse('accounts:student-upload-photo', args=[self.student_a.id])
        res1 = self.client.post(url, {'profile_photo': img1}, format='multipart')
        self.assertEqual(res1.status_code, status.HTTP_200_OK)

        self.student_a.refresh_from_db()
        first_name = self.student_a.profile_photo.name
        self.assertIn('media-alpha__', first_name)
        self.assertTrue(self.student_a.profile_photo.storage.exists(first_name))

        # Replace with a second JPEG; old file must be removed after commit
        img2 = SimpleUploadedFile('new_photo.jpg', _make_jpeg_bytes(), content_type='image/jpeg')
        with self.captureOnCommitCallbacks(execute=True):
            res2 = self.client.post(url, {'profile_photo': img2}, format='multipart')
        self.assertEqual(res2.status_code, status.HTTP_200_OK)

        self.student_a.refresh_from_db()
        second_name = self.student_a.profile_photo.name
        self.assertNotEqual(first_name, second_name)
        self.assertTrue(self.student_a.profile_photo.storage.exists(second_name))
        self.assertFalse(self.student_a.profile_photo.storage.exists(first_name))

    # 2. Valid PDF upload + authorized private download + delete cleans up storage
    def test_valid_pdf_lesson_material_download_and_delete_cleanup(self):
        self.client.force_authenticate(user=self.teacher_a)
        pdf = SimpleUploadedFile('week1_notes.pdf', _make_pdf_bytes(), content_type='application/pdf')
        res = self.client.post(reverse('lessonmaterial-list'), {
            'school_class': str(self.class_a.id),
            'subject': str(self.subject_a.id),
            'term': str(self.term_a.id),
            'week': 'Week 1',
            'topic': 'Plants and Photosynthesis',
            'objectives': 'Explain photosynthesis in green plants',
            'file': pdf,
            'status': 'submitted',
        }, format='multipart')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        mat = LessonMaterial.objects.get(id=res.data['id'])
        stored_name = mat.file.name
        self.assertTrue(mat.file.storage.exists(stored_name))

        # Teacher can generate a signed download URL and download the PDF
        dl_meta = self.client.get(reverse('lessonmaterial-download', args=[mat.id]))
        self.assertEqual(dl_meta.status_code, status.HTTP_200_OK)
        self.assertIn('download_url', dl_meta.data)
        self.assertEqual(dl_meta.data['expires_in'], 900)

        dl_res = self.client.get(dl_meta.data['download_url'])
        self.assertEqual(dl_res.status_code, status.HTTP_200_OK)
        self.assertEqual(dl_res['X-Content-Type-Options'], 'nosniff')
        body = b''.join(dl_res.streaming_content)
        self.assertTrue(body.startswith(b'%PDF-1.4'))
        dl_res.close()

        # Deleting the LessonMaterial removes the underlying storage object
        with self.captureOnCommitCallbacks(execute=True):
            del_res = self.client.delete(reverse('lessonmaterial-detail', args=[mat.id]))
        self.assertEqual(del_res.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(mat.file.storage.exists(stored_name))

    # 3, 4, 5, 6, 7. Spoofed extensions, invalid magic bytes, dangerous types, path traversal, oversized
    def test_rejects_spoofed_magic_bytes_dangerous_types_traversal_and_oversized(self):
        self.client.force_authenticate(user=self.teacher_a)
        base_payload = {
            'school_class': str(self.class_a.id),
            'subject': str(self.subject_a.id),
            'term': str(self.term_a.id),
            'week': 'Week 2',
            'topic': 'Security Validation',
            'objectives': 'Validate file uploads',
        }

        bad_files = [
            # Spoofed extension: PDF bytes claiming to be .jpg with spoofed image/jpeg MIME
            SimpleUploadedFile('fake.jpg', _make_pdf_bytes(), content_type='image/jpeg'),
            # Spoofed PDF: PNG bytes claiming to be .pdf
            SimpleUploadedFile('fake.pdf', _make_png_bytes(), content_type='application/pdf'),
            # Corrupted image bytes
            SimpleUploadedFile('corrupt.png', b'\x89PNG\r\n\x1a\nnot-a-real-png', content_type='image/png'),
            # Dangerous executable
            SimpleUploadedFile('malware.exe', b'MZ\x90\x00\x03\x00', content_type='application/octet-stream'),
            # Double extension
            SimpleUploadedFile('notes.php.pdf', _make_pdf_bytes(), content_type='application/pdf'),
            # SVG / HTML active content
            SimpleUploadedFile('xss.svg', b'<svg onload="alert(1)"></svg>', content_type='image/svg+xml'),
            SimpleUploadedFile('xss.txt', b'<html><script>alert(1)</script></html>', content_type='text/plain'),
            # Oversized (> 15 MB)
            SimpleUploadedFile('huge.pdf', b'%PDF-1.4\n' + (b'A' * (15 * 1024 * 1024 + 10)), content_type='application/pdf'),
        ]

        for bad in bad_files:
            res = self.client.post(
                reverse('lessonmaterial-list'),
                {**base_payload, 'file': bad},
                format='multipart',
            )
            self.assertEqual(
                res.status_code,
                status.HTTP_400_BAD_REQUEST,
                f'Expected 400 for {bad.name}, got {res.status_code}: {res.data}',
            )

        # Direct validator test for path-traversal filename (bypassing SimpleUploadedFile basename strip)
        from portal.media import validate_lesson_material_upload
        from rest_framework.exceptions import ValidationError as DRFValidationError
        traversal_buf = io.BytesIO(_make_pdf_bytes())
        traversal_buf.name = '../../etc/passwd.pdf'
        with self.assertRaises(DRFValidationError):
            validate_lesson_material_upload(traversal_buf, field_name='file', school_slug='media-alpha')

    # 8, 9, 10. Cross-tenant upload/download & unauthorized signed URL generation
    def test_cross_tenant_and_unauthorized_media_access_blocked(self):
        # Create unapproved material in School A
        self.client.force_authenticate(user=self.teacher_a)
        pdf = SimpleUploadedFile('private_notes.pdf', _make_pdf_bytes(), content_type='application/pdf')
        created = self.client.post(reverse('lessonmaterial-list'), {
            'school_class': str(self.class_a.id),
            'subject': str(self.subject_a.id),
            'term': str(self.term_a.id),
            'week': 'Week 3',
            'topic': 'Unapproved Draft',
            'objectives': 'Draft lesson objectives',
            'file': pdf,
            'status': 'draft',
        }, format='multipart')
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        mat_id = created.data['id']

        # Student in School A cannot download unapproved draft
        self.client.force_authenticate(user=self.student_a)
        self.assertEqual(
            self.client.get(reverse('lessonmaterial-download', args=[mat_id])).status_code,
            status.HTTP_404_NOT_FOUND,
        )

        # School B admin cannot download School A material or upload photo to School A student
        self.client.force_authenticate(user=self.admin_b)
        self.assertEqual(
            self.client.get(reverse('lessonmaterial-download', args=[mat_id])).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        cross_photo = SimpleUploadedFile('x.png', _make_png_bytes(), content_type='image/png')
        self.assertEqual(
            self.client.post(
                reverse('accounts:student-upload-photo', args=[self.student_a.id]),
                {'profile_photo': cross_photo},
                format='multipart',
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )

    # 11. Signed URL expiry & tampering rejected + missing storage file returns 404
    def test_signed_url_expiry_tampering_and_missing_file_handling(self):
        self.client.force_authenticate(user=self.teacher_a)
        pdf = SimpleUploadedFile('expiring.pdf', _make_pdf_bytes(), content_type='application/pdf')
        created = self.client.post(reverse('lessonmaterial-list'), {
            'school_class': str(self.class_a.id),
            'subject': str(self.subject_a.id),
            'term': str(self.term_a.id),
            'week': 'Week 4',
            'topic': 'Expiring Download',
            'objectives': 'Test signed URL expiry',
            'file': pdf,
        }, format='multipart')
        mat = LessonMaterial.objects.get(id=created.data['id'])

        token = build_signed_media_token(
            resource_type='lesson_material',
            object_id=str(mat.id),
            field_name='file',
            school_id=str(self.school_a.id),
            user_id=str(self.teacher_a.id),
        )

        # Tampered token rejected with 403
        res_tampered = self.client.get(f'/api/tenant/media/download/?token={token}tampered')
        self.assertEqual(res_tampered.status_code, status.HTTP_403_FORBIDDEN)

        # Expired token rejected with 403
        with patch('portal.media.verify_signed_media_token', side_effect=SignatureExpired('expired')):
            res_expired = self.client.get(f'/api/tenant/media/download/?token={token}')
        self.assertEqual(res_expired.status_code, status.HTTP_403_FORBIDDEN)

        # Missing underlying file returns 404 (not 500)
        mat.file.storage.delete(mat.file.name)
        res_missing = self.client.get(reverse('lessonmaterial-download', args=[mat.id]))
        self.assertEqual(res_missing.status_code, status.HTTP_404_NOT_FOUND)

    # 14 & 15. Failed-upload cleanup + parent_complete_profile + base64 validation + S3 expiry
    def test_failed_replace_preserves_old_file_and_parent_profile_and_s3_expiry(self):
        # Seed initial photo on student_a
        self.client.force_authenticate(user=self.admin_a)
        img1 = SimpleUploadedFile('initial.png', _make_png_bytes(), content_type='image/png')
        self.client.post(reverse('accounts:student-upload-photo', args=[self.student_a.id]), {'profile_photo': img1}, format='multipart')
        self.student_a.refresh_from_db()
        old_name = self.student_a.profile_photo.name

        # Simulate DB failure during replace_model_file -> old file must remain intact
        img2 = SimpleUploadedFile('failing.png', _make_png_bytes(), content_type='image/png')
        with patch.object(User, 'save', side_effect=RuntimeError('DB write failed')):
            with self.assertRaises(RuntimeError):
                replace_model_file(self.student_a, 'profile_photo', img2)
        self.assertTrue(self.student_a.profile_photo.storage.exists(old_name))

        # parent_complete_profile rejects spoofed Content-Type on executable, accepts real PNG + PDF
        self.client.force_authenticate(user=self.parent_a)
        bad_doc = SimpleUploadedFile('birth_cert.pdf', b'MZ\x90\x00evil', content_type='application/pdf')
        good_img = SimpleUploadedFile('passport.png', _make_png_bytes(), content_type='image/png')
        res_bad = self.client.post('/api/auth/parent/complete-profile/', {
            'phone': '08012345678',
            'address': '12 Main St',
            'relationship_to_student': 'mother',
            'passport_photo': good_img,
            'id_document': bad_doc,
        }, format='multipart')
        self.assertEqual(res_bad.status_code, status.HTTP_400_BAD_REQUEST)

        good_img2 = SimpleUploadedFile('passport.png', _make_png_bytes(), content_type='image/png')
        good_pdf = SimpleUploadedFile('birth_cert.pdf', _make_pdf_bytes(), content_type='application/pdf')
        res_ok = self.client.post('/api/auth/parent/complete-profile/', {
            'phone': '08012345678',
            'address': '12 Main St',
            'relationship_to_student': 'mother',
            'passport_photo': good_img2,
            'id_document': good_pdf,
        }, format='multipart')
        self.assertEqual(res_ok.status_code, status.HTTP_200_OK)

        # Owning parent can get signed URL for id_document; another parent gets 404
        res_own_doc = self.client.get(reverse('accounts:parent-id-document', args=[self.parent_a.id]))
        self.assertEqual(res_own_doc.status_code, status.HTTP_200_OK)
        self.assertIn('download_url', res_own_doc.data)

        self.client.force_authenticate(user=self.parent_a2)
        res_other_parent = self.client.get(reverse('accounts:parent-id-document', args=[self.parent_a.id]))
        self.assertEqual(res_other_parent.status_code, status.HTTP_404_NOT_FOUND)

        # Base64 validator accepts real PNG and rejects non-image payload
        valid_b64 = 'data:image/png;base64,' + base64.b64encode(_make_png_bytes()).decode('ascii')
        self.assertIsNotNone(decode_and_validate_base64_image(valid_b64, school_slug='media-alpha'))
        evil_b64 = 'data:image/png;base64,' + base64.b64encode(b'<?php system($_GET["c"]); ?>').decode('ascii')
        self.assertIsNone(decode_and_validate_base64_image(evil_b64, school_slug='media-alpha'))

        # S3MediaStorage enforces querystring_auth=True, custom_domain=None, and 900s expiry
        s3 = S3MediaStorage(
            bucket_name='skulify-private',
            access_key='test-key',
            secret_key='test-secret',
            endpoint_url='https://r2.example.com',
            querystring_auth=True,
        )
        self.assertTrue(s3.querystring_auth)
        self.assertIsNone(s3.custom_domain)
        self.assertEqual(s3.querystring_expire, 900)
