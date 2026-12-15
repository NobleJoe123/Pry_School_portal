from datetime import date
from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase
from rest_framework import status
from academics.models import AcademicYear, ClassLevel, SchoolClass
from tenants.models import School, SchoolBranding, SchoolRole, seed_default_roles_for_school

User = get_user_model()


class MultiTenancyAndPlatformTests(APITestCase):
    def setUp(self):
        self.school_a, _ = School.objects.get_or_create(
            slug='alpha-academy',
            defaults={'name': 'Alpha Academy', 'short_name': 'Alpha', 'status': 'active'},
        )
        SchoolBranding.objects.get_or_create(school=self.school_a, defaults={'primary_color': '#1d4ed8'})
        seed_default_roles_for_school(self.school_a)

        self.school_b, _ = School.objects.get_or_create(
            slug='beta-college',
            defaults={'name': 'Beta College', 'short_name': 'Beta', 'status': 'active'},
        )
        SchoolBranding.objects.get_or_create(school=self.school_b, defaults={'primary_color': '#059669'})
        seed_default_roles_for_school(self.school_b)

        self.platform_admin = User.objects.create_superuser(
            email='super@skulify.app',
            username='skulify_super',
            first_name='Super',
            last_name='Admin',
            password='SuperPassword123!',
            is_platform_admin=True,
        )
        self.admin_a = User.objects.create_user(
            email='admin@alpha.edu',
            username='admin_alpha',
            first_name='Alpha',
            last_name='Head',
            password='Password123!',
            role='admin',
            is_staff=True,
            school=self.school_a,
        )
        self.admin_b = User.objects.create_user(
            email='admin@beta.edu',
            username='admin_beta',
            first_name='Beta',
            last_name='Head',
            password='Password123!',
            role='admin',
            is_staff=True,
            school=self.school_b,
        )
        self.student_a = User.objects.create_user(
            email='pupil_a@alpha.edu',
            username='pupil_alpha',
            first_name='Ada',
            last_name='Alpha',
            password='Password123!',
            role='student',
            school=self.school_a,
        )
        self.student_b = User.objects.create_user(
            email='pupil_b@beta.edu',
            username='pupil_beta',
            first_name='Bola',
            last_name='Beta',
            password='Password123!',
            role='student',
            school=self.school_b,
        )

        # Create classes in both schools with the same name & academic year
        ay_a = AcademicYear.objects.create(
            school=self.school_a, name='2026/2027', start_date=date(2026, 9, 1), end_date=date(2027, 7, 31)
        )
        ay_b = AcademicYear.objects.create(
            school=self.school_b, name='2026/2027', start_date=date(2026, 9, 1), end_date=date(2027, 7, 31)
        )
        lvl_a = ClassLevel.objects.create(school=self.school_a, name='Primary 1', numeric_level=1)
        lvl_b = ClassLevel.objects.create(school=self.school_b, name='Primary 1', numeric_level=1)
        self.class_a = SchoolClass.objects.create(school=self.school_a, name='Primary 1A', level=lvl_a, academic_year=ay_a)
        self.class_b = SchoolClass.objects.create(school=self.school_b, name='Primary 1B', level=lvl_b, academic_year=ay_b)

    def test_public_tenant_config_resolves_by_header_and_query(self):
        res_a = self.client.get('/api/tenant/config/', HTTP_X_SCHOOL_SLUG='alpha-academy')
        self.assertEqual(res_a.status_code, status.HTTP_200_OK)
        self.assertEqual(res_a.data['name'], 'Alpha Academy')
        self.assertEqual(res_a.data['primary_color'], '#1d4ed8')

        res_b = self.client.get('/api/tenant/config/?school=beta-college')
        self.assertEqual(res_b.status_code, status.HTTP_200_OK)
        self.assertEqual(res_b.data['name'], 'Beta College')
        self.assertEqual(res_b.data['primary_color'], '#059669')

    def test_cross_tenant_isolation_blocks_header_spoofing(self):
        # Admin A tries to spoof Beta College header to inspect Beta's students & classes
        self.client.force_authenticate(user=self.admin_a)

        res_students = self.client.get('/api/auth/students/', HTTP_X_SCHOOL_SLUG='beta-college')
        self.assertEqual(res_students.status_code, status.HTTP_200_OK)
        items = res_students.data.get('results', res_students.data)
        student_ids = [str(item['id']) for item in items]
        self.assertIn(str(self.student_a.id), student_ids)
        self.assertNotIn(str(self.student_b.id), student_ids)

        res_classes = self.client.get('/api/academics/classes/', HTTP_X_SCHOOL_SLUG='beta-college')
        self.assertEqual(res_classes.status_code, status.HTTP_200_OK)
        class_items = res_classes.data.get('results', res_classes.data)
        class_names = [c['name'] for c in class_items]
        self.assertIn('Primary 1A', class_names)
        self.assertNotIn('Primary 1B', class_names)

    def test_suspended_school_is_blocked_on_tenant_endpoints(self):
        self.school_b.status = 'suspended'
        self.school_b.save(update_fields=['status'])

        res = self.client.get('/api/tenant/config/', HTTP_X_SCHOOL_SLUG='beta-college')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

        # Platform Super Admin can still access platform APIs
        self.client.force_authenticate(user=self.platform_admin)
        plat_res = self.client.get('/api/platform/overview/')
        self.assertEqual(plat_res.status_code, status.HTTP_200_OK)

    def test_platform_login_rejects_school_admin_and_accepts_super_admin(self):
        denied = self.client.post('/api/platform/auth/login/', {
            'email': 'admin@alpha.edu',
            'password': 'Password123!',
        })
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)

        allowed = self.client.post('/api/platform/auth/login/', {
            'email': 'super@skulify.app',
            'password': 'SuperPassword123!',
        })
        self.assertEqual(allowed.status_code, status.HTTP_200_OK)
        self.assertIn('access', allowed.data)
        self.assertIn('platform_refresh_token', allowed.cookies)

    def test_platform_school_onboarding_branding_and_rbac(self):
        self.client.force_authenticate(user=self.platform_admin)

        create_res = self.client.post('/api/platform/schools/', {
            'name': 'Crestview International',
            'slug': 'crestview',
            'motto': 'Rise Above',
            'plan': 'enterprise',
        })
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        school_id = create_res.data['id']

        # Branding update
        brand_res = self.client.patch(f'/api/platform/schools/{school_id}/branding/', {
            'primary_color': '#7c3aed',
            'accent_color': '#10b981',
            'hero_title': 'Welcome to Crestview',
        })
        self.assertEqual(brand_res.status_code, status.HTTP_200_OK)
        self.assertEqual(brand_res.data['primary_color'], '#7c3aed')

        # Onboard headmaster
        onboard_res = self.client.post(f'/api/platform/schools/{school_id}/onboard-admin/', {
            'email': 'head@crestview.edu',
            'first_name': 'Chidi',
            'last_name': 'Okonkwo',
            'password': 'StrongPassword123!',
            'role_slug': 'headmaster',
        })
        self.assertEqual(onboard_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(onboard_res.data['user']['school_role'], 'Headmaster / Principal')

        # School admin can manage roles in their own school
        head_user = User.objects.get(email='head@crestview.edu')
        self.client.force_authenticate(user=head_user)
        roles_res = self.client.get('/api/tenant/roles/')
        self.assertEqual(roles_res.status_code, status.HTTP_200_OK)
        role_items = roles_res.data.get('results', roles_res.data)
        self.assertGreaterEqual(len(role_items), 5)

    def test_rbac_permission_enforcement_and_assignment(self):
        bursar_role = SchoolRole.objects.get(school=self.school_a, slug='bursar')
        limited_admin = User.objects.create_user(
            email='bursar@alpha.edu',
            username='bursar_alpha',
            first_name='Bursar',
            last_name='Alpha',
            password='Password123!',
            role='admin',
            is_staff=True,
            school=self.school_a,
            school_role=bursar_role,
        )
        # Bursar has finance permissions, NOT roles.manage
        self.assertTrue(limited_admin.has_school_permission('finance.confirm_payment'))
        self.assertFalse(limited_admin.has_school_permission('roles.manage'))

        self.client.force_authenticate(user=limited_admin)
        denied = self.client.post('/api/tenant/roles/', {
            'name': 'Unauthorized Custom Role',
            'slug': 'unauth-role',
            'base_role': 'admin',
            'permissions': ['students.view'],
        })
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)

        # Headmaster (admin_a without restricted role) can assign role
        self.client.force_authenticate(user=self.admin_a)
        teacher_role = SchoolRole.objects.get(school=self.school_a, slug='class-teacher')
        assign_res = self.client.post('/api/tenant/roles/assign/', {
            'user_id': str(limited_admin.id),
            'role_id': str(teacher_role.id),
        })
        self.assertEqual(assign_res.status_code, status.HTTP_200_OK)
        limited_admin.refresh_from_db()
        self.assertEqual(limited_admin.school_role_id, teacher_role.id)

        # Cross-school assignment is blocked
        cross_assign = self.client.post('/api/tenant/roles/assign/', {
            'user_id': str(self.admin_b.id),
            'role_id': str(teacher_role.id),
        })
        self.assertEqual(cross_assign.status_code, status.HTTP_404_NOT_FOUND)

    def test_enrollment_scoped_per_tenant(self):
        res_a = self.client.post(
            '/api/auth/enrollment/',
            {
                'parent_first_name': 'Ngozi',
                'parent_last_name': 'Okafor',
                'parent_email': 'ngozi@alpha.edu',
                'parent_phone': '+2348011112222',
                'parent_address': '10 Alpha Close',
                'relationship_to_student': 'Mother',
                'students_data': [{'first_name': 'Kelechi', 'last_name': 'Okafor', 'gender': 'M', 'class': 'Primary 1'}],
            },
            format='json',
            HTTP_X_SCHOOL_SLUG='alpha-academy',
        )
        self.assertEqual(res_a.status_code, status.HTTP_201_CREATED)

        # Admin B must not see Alpha Academy's enrollment request
        self.client.force_authenticate(user=self.admin_b)
        list_b = self.client.get('/api/auth/enrollment/')
        self.assertEqual(list_b.status_code, status.HTTP_200_OK)
        emails_b = [item['parent_email'] for item in list_b.data.get('results', list_b.data)]
        self.assertNotIn('ngozi@alpha.edu', emails_b)

        # Admin A sees it
        self.client.force_authenticate(user=self.admin_a)
        list_a = self.client.get('/api/auth/enrollment/')
        self.assertEqual(list_a.status_code, status.HTTP_200_OK)
        emails_a = [item['parent_email'] for item in list_a.data.get('results', list_a.data)]
        self.assertIn('ngozi@alpha.edu', emails_a)

