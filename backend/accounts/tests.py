from rest_framework.test import APITestCase
from django.urls import reverse
from rest_framework import status
from accounts.models import User, Notification

class NotificationTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='testuser',
            email='test@example.com',
            password='password123',
            first_name='Test',
            last_name='User',
            role='teacher'
        )
        self.other_user = User.objects.create_user(
            username='otheruser',
            email='other@example.com',
            password='password123',
            first_name='Other',
            last_name='User',
            role='parent'
        )
        self.notification1 = Notification.objects.create(
            recipient=self.user,
            title='Test Notification 1',
            message='Message 1',
            category='general'
        )
        self.notification2 = Notification.objects.create(
            recipient=self.user,
            title='Test Notification 2',
            message='Message 2',
            category='finance'
        )
        self.other_notification = Notification.objects.create(
            recipient=self.other_user,
            title='Other Notification',
            message='Other Message',
            category='general'
        )

    def test_delete_notification(self):
        self.client.force_authenticate(user=self.user)
        url = reverse('accounts:notification-detail', kwargs={'pk': self.notification1.id})
        response = self.client.delete(url)
        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Notification.objects.filter(id=self.notification1.id).exists())

    def test_delete_other_user_notification_forbidden(self):
        self.client.force_authenticate(user=self.user)
        url = reverse('accounts:notification-detail', kwargs={'pk': self.other_notification.id})
        response = self.client.delete(url)
        # Should be 404 because the queryset is filtered to only include self.user's notifications
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(Notification.objects.filter(id=self.other_notification.id).exists())

    def test_clear_all_notifications(self):
        self.client.force_authenticate(user=self.user)
        url = reverse('accounts:notification-clear-all')
        response = self.client.delete(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        # Check that self.user's notifications are deleted, but other_user's remains
        self.assertEqual(Notification.objects.filter(recipient=self.user).count(), 0)
        self.assertEqual(Notification.objects.filter(recipient=self.other_user).count(), 1)


class ForgotPasswordSecurityTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='studentuser',
            email='student_security@school.com',
            password='password123',
            first_name='Sec',
            last_name='Student',
            role='student'
        )

    def test_otp_never_echoed_in_response(self):
        url = reverse('accounts:forgot_password')
        with self.settings(DEBUG=True):
            response = self.client.post(url, {'email': 'student_security@school.com'}, format='json')
            self.assertEqual(response.status_code, status.HTTP_200_OK)
            self.assertNotIn('debug_otp', response.data)
            self.assertNotIn('otp', response.data)
            self.assertNotIn('token', response.data)


class SeedUsersSecurityTests(APITestCase):
    def test_seed_users_aborts_in_production(self):
        from django.core.management import call_command
        from django.core.management.base import CommandError

        with self.settings(DEBUG=False):
            with self.assertRaises(CommandError) as ctx:
                call_command('seed_users')
            self.assertIn("must NOT be run in production", str(ctx.exception))


class S3StorageTests(APITestCase):
    def test_s3_media_storage_config_and_custom_domain_url(self):
        from django.test import override_settings

        with override_settings(
            S3_BUCKET_NAME='skulify-media',
            S3_ACCESS_KEY_ID='test-access-key',
            S3_SECRET_ACCESS_KEY='test-secret-key',
            S3_ENDPOINT_URL='https://example.r2.cloudflarestorage.com',
            S3_REGION_NAME='auto',
            S3_CUSTOM_DOMAIN='cdn.skulify.edu.ng',
            S3_QUERYSTRING_AUTH=False,
            S3_ADDRESSING_STYLE='path',
            S3_LOCATION='media',
        ):
            from portal.storage import S3MediaStorage

            storage = S3MediaStorage()
            self.assertEqual(storage.bucket_name, 'skulify-media')
            self.assertEqual(storage.region_name, 'auto')
            self.assertEqual(storage.location, 'media')
            self.assertFalse(storage.file_overwrite)
            self.assertIsNone(storage.default_acl)

            self.assertEqual(
                storage.url('profiles/avatar.jpg'),
                'https://cdn.skulify.edu.ng/media/profiles/avatar.jpg',
            )
            self.assertEqual(
                storage.url('lesson_materials/notes.pdf'),
                'https://cdn.skulify.edu.ng/media/lesson_materials/notes.pdf',
            )


class AuthAndLinkingSecurityTests(APITestCase):
    def setUp(self):
        from accounts.models import StudentProfile

        self.parent_a = User.objects.create_user(
            username='parent_a', email='parenta@test.com', password='password123',
            first_name='Parent', last_name='A', role='parent'
        )
        self.parent_b = User.objects.create_user(
            username='parent_b', email='parentb@test.com', password='password123',
            first_name='Parent', last_name='B', role='parent'
        )
        self.student_user = User.objects.create_user(
            username='adm2026001', email='pupil1@test.com', password='CustomStrongPassword!9',
            first_name='Pupil', last_name='One', role='student'
        )
        self.student_profile = StudentProfile.objects.create(
            user=self.student_user,
            admission_number='ADM2026001',
            parent=self.parent_a,
        )
        self.unlinked_student = User.objects.create_user(
            username='adm2026002', email='pupil2@test.com', password='CustomStrongPassword!9',
            first_name='Pupil', last_name='Two', role='student'
        )
        self.unlinked_profile = StudentProfile.objects.create(
            user=self.unlinked_student,
            admission_number='ADM2026002',
            parent=None,
        )

    def test_student_cannot_login_or_reset_password_with_admission_number(self):
        login_url = reverse('accounts:login')
        res = self.client.post(login_url, {
            'identifier': 'ADM2026001',
            'password': 'ADM2026001',
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)
        self.student_user.refresh_from_db()
        self.assertTrue(self.student_user.check_password('CustomStrongPassword!9'))

    def test_parent_cannot_hijack_already_linked_student(self):
        self.client.force_authenticate(user=self.parent_b)
        link_url = reverse('accounts:parent-link-students')
        res = self.client.post(link_url, {
            'admission_numbers': ['ADM2026001'],
            'linking_pin': self.student_profile.linking_pin,
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)
        self.student_profile.refresh_from_db()
        self.assertEqual(self.student_profile.parent, self.parent_a)

    def test_parent_requires_valid_linking_pin_to_link_unlinked_student(self):
        self.client.force_authenticate(user=self.parent_b)
        link_url = reverse('accounts:parent-link-students')

        res_bad = self.client.post(link_url, {
            'admission_numbers': ['ADM2026002'],
            'linking_pin': 'WRONG1',
        }, format='json')
        self.assertEqual(res_bad.status_code, status.HTTP_403_FORBIDDEN)

        res_ok = self.client.post(link_url, {
            'admission_numbers': ['ADM2026002'],
            'linking_pin': self.unlinked_profile.linking_pin,
        }, format='json')
        self.assertEqual(res_ok.status_code, status.HTTP_200_OK)
        self.unlinked_profile.refresh_from_db()
        self.assertEqual(self.unlinked_profile.parent, self.parent_b)


class EnrollmentAndOnboardingFlowTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_superuser(
            username='admin_enrol', email='admin_enrol@test.com', password='AdminPassword123!',
            first_name='Admin', last_name='User'
        )

    def test_enrollment_schedules_exam_and_approval_issues_temp_credentials(self):
        from datetime import timedelta
        from django.core import mail
        from django.utils import timezone
        from accounts.models import EnrollmentRequest

        mail.outbox.clear()
        enrol_url = reverse('accounts:enrollment-list')
        res = self.client.post(enrol_url, {
            'parent_first_name': 'Chinedu',
            'parent_last_name': 'Okafor',
            'parent_email': 'chinedu@example.com',
            'parent_phone': '+2348012345678',
            'parent_address': '12 Palm Avenue, Lagos',
            'relationship_to_student': 'Father',
            'employment_details': 'Engineer',
            'students_data': [{
                'first_name': 'Ada',
                'last_name': 'Okafor',
                'dob': '2018-05-10',
                'gender': 'F',
                'class': 'Primary 1',
            }],
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)

        req = EnrollmentRequest.objects.get(parent_email='chinedu@example.com')
        expected_exam_date = timezone.localdate() + timedelta(days=7)
        if expected_exam_date.weekday() == 5:  # Saturday -> Monday
            expected_exam_date += timedelta(days=2)
        elif expected_exam_date.weekday() == 6:  # Sunday -> Monday
            expected_exam_date += timedelta(days=1)
        self.assertEqual(req.exam_date, expected_exam_date)
        self.assertTrue(req.exam_hall)
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn('Admission Enrolment Exam', mail.outbox[0].subject)
        self.assertIn(req.exam_hall, mail.outbox[0].body)

        # Admin approves after exam
        mail.outbox.clear()
        self.client.force_authenticate(user=self.admin)
        approve_url = reverse('accounts:enrollment-approve', kwargs={'pk': req.id})
        app_res = self.client.post(approve_url, {}, format='json')
        self.assertEqual(app_res.status_code, status.HTTP_200_OK)
        temp_username = app_res.data['temporary_username']
        temp_password = app_res.data['temporary_password']
        self.assertTrue(temp_username)
        self.assertTrue(temp_password)
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn(temp_username, mail.outbox[0].body)
        self.assertIn(temp_password, mail.outbox[0].body)
        self.assertIn('/login', mail.outbox[0].body)

        # Parent logs in with temporary username & password -> first_login_completed is False
        self.client.force_authenticate(user=None)
        login_res = self.client.post(reverse('accounts:login'), {
            'identifier': temp_username,
            'password': temp_password,
        }, format='json')
        self.assertEqual(login_res.status_code, status.HTTP_200_OK)
        self.assertFalse(login_res.data['user']['first_login_completed'])

        # Complete first-login account setup (new username + password)
        token = login_res.data['access_token']
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {token}')
        setup_res = self.client.post(reverse('accounts:complete_first_login'), {
            'username': 'chinedu.okafor',
            'new_password': 'NewStrongPassword!2026',
            'confirm_password': 'NewStrongPassword!2026',
        }, format='json')
        self.assertEqual(setup_res.status_code, status.HTTP_200_OK)
        self.assertTrue(setup_res.data['user']['first_login_completed'])
        self.assertEqual(setup_res.data['user']['username'], 'chinedu.okafor')
