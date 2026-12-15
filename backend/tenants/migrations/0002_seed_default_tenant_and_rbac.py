from django.db import migrations


def seed_and_backfill(apps, schema_editor):
    School = apps.get_model('tenants', 'School')
    SchoolBranding = apps.get_model('tenants', 'SchoolBranding')
    SchoolSettings = apps.get_model('tenants', 'SchoolSettings')
    PermissionCatalog = apps.get_model('tenants', 'PermissionCatalog')
    SchoolRole = apps.get_model('tenants', 'SchoolRole')

    User = apps.get_model('accounts', 'User')
    EnrollmentRequest = apps.get_model('accounts', 'EnrollmentRequest')
    Notification = apps.get_model('accounts', 'Notification')
    AcademicYear = apps.get_model('academics', 'AcademicYear')
    ClassLevel = apps.get_model('academics', 'ClassLevel')
    SchoolClass = apps.get_model('academics', 'SchoolClass')
    Subject = apps.get_model('academics', 'Subject')
    FeeType = apps.get_model('finance', 'FeeType')
    StudentFee = apps.get_model('finance', 'StudentFee')
    StudentAttendance = apps.get_model('attendance', 'StudentAttendance')
    TeacherAttendance = apps.get_model('attendance', 'TeacherAttendance')

    from tenants.models import DEFAULT_ENABLED_MODULES, DEFAULT_PERMISSIONS, DEFAULT_ROLE_TEMPLATES

    # 1. Create default flagship tenant: Anyi Primary School
    school, _ = School.objects.get_or_create(
        slug='anyi',
        defaults={
            'name': 'Anyi Primary School',
            'short_name': 'Anyi Primary',
            'motto': 'Excellence, Discipline & Discovery',
            'contact_email': 'admissions@anyiprimaryschool.ng',
            'contact_phone': '+234 812 691 5872',
            'address': '123, School Road, Lagos',
            'status': 'active',
            'plan': 'enterprise',
        },
    )

    SchoolBranding.objects.get_or_create(
        school=school,
        defaults={
            'platform_name': 'Skulify Academic Portal',
            'hero_title': 'Where curious learners',
            'hero_highlight': 'thrive together.',
            'primary_color': '#2563eb',
            'accent_color': '#10b981',
            'brand_accent_key': 'royal',
            'exam_hall_default': 'Main Assembly Hall (Block A)',
            'exam_time_default': '09:00 AM',
        },
    )

    SchoolSettings.objects.get_or_create(
        school=school,
        defaults={
            'enabled_modules': list(DEFAULT_ENABLED_MODULES),
            'allow_public_enrollment': True,
        },
    )

    # 2. Seed global PermissionCatalog
    perm_map = {}
    for code, name, module, desc in DEFAULT_PERMISSIONS:
        perm, _ = PermissionCatalog.objects.update_or_create(
            code=code,
            defaults={'name': name, 'module': module, 'description': desc},
        )
        perm_map[code] = perm

    # 3. Seed global templates (school=None) and per-school roles for Anyi Primary School
    for target_school in (None, school):
        for tpl in DEFAULT_ROLE_TEMPLATES:
            role, _ = SchoolRole.objects.get_or_create(
                school=target_school,
                slug=tpl['slug'],
                defaults={
                    'name': tpl['name'],
                    'base_role': tpl['base_role'],
                    'description': tpl['description'],
                    'is_system': tpl['is_system'],
                },
            )
            perms = [perm_map[c] for c in tpl['permissions'] if c in perm_map]
            if perms:
                role.permissions.set(perms)

    # 4. Backfill existing records to Anyi Primary School
    User.objects.filter(school__isnull=True).update(school=school)
    User.objects.filter(is_superuser=True).update(is_platform_admin=True)
    EnrollmentRequest.objects.filter(school__isnull=True).update(school=school)
    Notification.objects.filter(school__isnull=True).update(school=school)
    AcademicYear.objects.filter(school__isnull=True).update(school=school)
    ClassLevel.objects.filter(school__isnull=True).update(school=school)
    SchoolClass.objects.filter(school__isnull=True).update(school=school)
    Subject.objects.filter(school__isnull=True).update(school=school)
    FeeType.objects.filter(school__isnull=True).update(school=school)
    StudentFee.objects.filter(school__isnull=True).update(school=school)
    StudentAttendance.objects.filter(school__isnull=True).update(school=school)
    TeacherAttendance.objects.filter(school__isnull=True).update(school=school)


class Migration(migrations.Migration):
    dependencies = [
        ('tenants', '0001_initial'),
        ('accounts', '0017_enrollmentrequest_school_notification_school_and_more'),
        ('academics', '0012_alter_subject_unique_together_academicyear_school_and_more'),
        ('finance', '0006_feetype_school_studentfee_school'),
        ('attendance', '0004_studentattendance_school_teacherattendance_school'),
    ]

    operations = [
        migrations.RunPython(seed_and_backfill, migrations.RunPython.noop),
    ]
