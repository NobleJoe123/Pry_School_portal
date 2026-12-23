import uuid
from django.db import models
from django.utils.text import slugify


def tenant_branding_upload_to(instance, filename):
    slug = getattr(getattr(instance, 'school', None), 'slug', None) or 'default'
    return f'skulify/{slug}/branding/{filename}'


DEFAULT_ENABLED_MODULES = [
    'academics',
    'attendance',
    'finance',
    'reports',
    'enrollment',
    'tickets',
    'notifications',
    'payroll',
]


class School(models.Model):
    STATUS_CHOICES = [
        ('active', 'Active'),
        ('trial', 'Trial'),
        ('suspended', 'Suspended'),
    ]
    PLAN_CHOICES = [
        ('starter', 'Starter'),
        ('growth', 'Growth'),
        ('enterprise', 'Enterprise'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=200)
    short_name = models.CharField(max_length=80, blank=True)
    slug = models.SlugField(max_length=80, unique=True)
    custom_domain = models.CharField(max_length=255, unique=True, blank=True, null=True)
    motto = models.CharField(max_length=255, default='Excellence, Discipline & Discovery')
    contact_email = models.EmailField(blank=True, default='admissions@skulify.edu')
    contact_phone = models.CharField(max_length=40, blank=True, default='+234 800 000 0000')
    address = models.TextField(blank=True, default='Lagos, Nigeria')
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='active')
    plan = models.CharField(max_length=20, choices=PLAN_CHOICES, default='growth')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name']
        indexes = [
            models.Index(fields=['slug']),
            models.Index(fields=['status']),
        ]

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = slugify(self.name)[:80] or str(self.id)[:8]
        if not self.short_name:
            self.short_name = self.name[:80]
        if self.custom_domain == '':
            self.custom_domain = None
        super().save(*args, **kwargs)

    def __str__(self):
        return f'{self.name} ({self.slug})'


class SchoolBranding(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    school = models.OneToOneField(School, on_delete=models.CASCADE, related_name='branding')
    platform_name = models.CharField(max_length=120, default='Skulify Academic Portal')

    logo = models.ImageField(upload_to=tenant_branding_upload_to, null=True, blank=True)
    logo_url = models.URLField(max_length=500, blank=True, default='')
    spinner_logo = models.ImageField(upload_to=tenant_branding_upload_to, null=True, blank=True)
    spinner_logo_url = models.URLField(max_length=500, blank=True, default='')
    hero_image = models.ImageField(upload_to=tenant_branding_upload_to, null=True, blank=True)
    hero_image_url = models.URLField(max_length=500, blank=True, default='')

    hero_title = models.CharField(max_length=160, default='Where curious learners')
    hero_highlight = models.CharField(max_length=120, default='thrive together.')
    hero_subtitle = models.TextField(
        default=(
            'A unified academic workspace connecting Administrators, Teachers, Parents, '
            'and Pupils for attendance, continuous assessment, fee billing, and transparent reporting.'
        )
    )

    primary_color = models.CharField(max_length=20, default='#2563eb')
    accent_color = models.CharField(max_length=20, default='#10b981')
    brand_accent_key = models.CharField(max_length=32, default='royal')

    exam_hall_default = models.CharField(max_length=120, default='Main Assembly Hall')
    exam_time_default = models.CharField(max_length=40, default='09:00 AM')
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f'Branding for {self.school.name}'


class SchoolSettings(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    school = models.OneToOneField(School, on_delete=models.CASCADE, related_name='settings')
    enabled_modules = models.JSONField(default=list, blank=True)
    grading_scale = models.JSONField(default=list, blank=True)
    paystack_public_key = models.CharField(max_length=255, blank=True, default='')
    paystack_secret_key = models.CharField(max_length=255, blank=True, default='')
    allow_public_enrollment = models.BooleanField(default=True)
    updated_at = models.DateTimeField(auto_now=True)

    def save(self, *args, **kwargs):
        if not self.enabled_modules:
            self.enabled_modules = list(DEFAULT_ENABLED_MODULES)
        super().save(*args, **kwargs)

    def __str__(self):
        return f'Settings for {self.school.name}'


class PermissionCatalog(models.Model):
    MODULE_CHOICES = [
        ('accounts', 'Users & Admissions'),
        ('academics', 'Academics & Grading'),
        ('attendance', 'Attendance'),
        ('finance', 'Finance & Payroll'),
        ('reports', 'Reports & Analytics'),
        ('communications', 'Notices & Tickets'),
        ('system', 'Roles & Settings'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=80, unique=True)
    name = models.CharField(max_length=120)
    module = models.CharField(max_length=32, choices=MODULE_CHOICES, default='system')
    description = models.TextField(blank=True, default='')

    class Meta:
        ordering = ['module', 'code']

    def __str__(self):
        return f'{self.code} ({self.name})'


class SchoolRole(models.Model):
    BASE_ROLE_CHOICES = [
        ('admin', 'Admin / Management'),
        ('teacher', 'Teacher'),
        ('parent', 'Parent / Guardian'),
        ('student', 'Student / Pupil'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    school = models.ForeignKey(
        School,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='roles',
        help_text='Null indicates a global Skulify RBAC template managed by Super Admin.',
    )
    name = models.CharField(max_length=80)
    slug = models.SlugField(max_length=80)
    base_role = models.CharField(max_length=16, choices=BASE_ROLE_CHOICES, default='admin')
    description = models.TextField(blank=True, default='')
    is_system = models.BooleanField(default=False)
    permissions = models.ManyToManyField(PermissionCatalog, blank=True, related_name='roles')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['base_role', 'name']
        unique_together = ('school', 'slug')

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = slugify(self.name)[:80]
        super().save(*args, **kwargs)

    def __str__(self):
        scope = self.school.slug if self.school else 'global-template'
        return f'{self.name} [{scope}]'


DEFAULT_PERMISSIONS = [
    ('students.view', 'View Pupils', 'accounts', 'View pupil profiles and class rosters'),
    ('students.manage', 'Manage Pupils', 'accounts', 'Create, update, promote, or deactivate pupils'),
    ('teachers.manage', 'Manage Teachers', 'accounts', 'Onboard, edit, and assign teachers'),
    ('parents.manage', 'Manage Parents', 'accounts', 'Manage parent accounts and child links'),
    ('enrollments.approve', 'Approve Enrollments', 'accounts', 'Review, schedule exams, and approve/decline enrollment applications'),
    ('academics.manage', 'Manage Academics', 'academics', 'Configure academic years, terms, classes, subjects, and assessments'),
    ('scores.enter', 'Enter Assessment Scores', 'academics', 'Record and update CA and exam scores'),
    ('reports.view', 'View Report Cards', 'reports', 'Inspect term report cards and academic summaries'),
    ('reports.publish', 'Publish Term Results', 'reports', 'Generate, lock, and publish official term report cards'),
    ('attendance.mark', 'Mark Attendance', 'attendance', 'Record daily class and teacher attendance'),
    ('attendance.reopen', 'Reopen Locked Attendance', 'attendance', 'Override or unlock submitted attendance registers'),
    ('finance.view', 'View Fee Ledger', 'finance', 'View fee structures, student invoices, and payment history'),
    ('finance.manage', 'Manage Fees & Invoices', 'finance', 'Create fee types, auto-bill pupils, and record manual payments'),
    ('finance.confirm_payment', 'Confirm Online Payments', 'finance', 'Approve or reject pending Paystack / bank payments'),
    ('payroll.manage', 'Manage Staff Payroll', 'finance', 'Configure teacher salaries and approve monthly payouts'),
    ('communications.send', 'Send Announcements & Notices', 'communications', 'Broadcast school-wide notices and manage support tickets'),
    ('roles.manage', 'Manage Roles & Permissions', 'system', 'Create and edit school roles and permission assignments'),
    ('settings.manage', 'Manage School Settings', 'system', 'Configure active term, grading scale, and school preferences'),
]

DEFAULT_ROLE_TEMPLATES = [
    {
        'slug': 'headmaster',
        'name': 'Headmaster / Principal',
        'base_role': 'admin',
        'description': 'Full executive authority over academics, admissions, finance, payroll, and school roles.',
        'is_system': True,
        'permissions': [code for code, *_ in DEFAULT_PERMISSIONS],
    },
    {
        'slug': 'school-manager',
        'name': 'School Manager',
        'base_role': 'admin',
        'description': 'Manages day-to-day school operations, admissions, academics, attendance, and notices.',
        'is_system': True,
        'permissions': [
            'students.view', 'students.manage', 'teachers.manage', 'parents.manage',
            'enrollments.approve', 'academics.manage', 'scores.enter',
            'reports.view', 'reports.publish', 'attendance.mark', 'attendance.reopen',
            'finance.view', 'communications.send', 'settings.manage',
        ],
    },
    {
        'slug': 'bursar',
        'name': 'Bursar / Accounts Officer',
        'base_role': 'admin',
        'description': 'Manages student fee billing, payment confirmations, and staff payroll.',
        'is_system': True,
        'permissions': [
            'students.view', 'finance.view', 'finance.manage',
            'finance.confirm_payment', 'payroll.manage', 'communications.send',
        ],
    },
    {
        'slug': 'exam-officer',
        'name': 'Exam Officer',
        'base_role': 'teacher',
        'description': 'Oversees assessments, score entry verification, and term report publishing.',
        'is_system': True,
        'permissions': [
            'students.view', 'academics.manage', 'scores.enter',
            'reports.view', 'reports.publish',
        ],
    },
    {
        'slug': 'class-teacher',
        'name': 'Class Teacher',
        'base_role': 'teacher',
        'description': 'Marks daily attendance, enters assessment scores, and views assigned class reports.',
        'is_system': True,
        'permissions': [
            'students.view', 'scores.enter', 'reports.view', 'attendance.mark',
        ],
    },
    {
        'slug': 'parent',
        'name': 'Parent / Guardian',
        'base_role': 'parent',
        'description': 'Views linked children attendance, published report cards, notices, and pays fees.',
        'is_system': True,
        'permissions': ['reports.view', 'finance.view'],
    },
    {
        'slug': 'student',
        'name': 'Pupil / Student',
        'base_role': 'student',
        'description': 'Read-only access to personal grades, attendance, and school announcements.',
        'is_system': True,
        'permissions': ['reports.view'],
    },
]


def seed_permission_catalog():
    """Idempotently seed the global permission catalog."""
    catalog = {}
    for code, name, module, desc in DEFAULT_PERMISSIONS:
        perm, _ = PermissionCatalog.objects.update_or_create(
            code=code,
            defaults={'name': name, 'module': module, 'description': desc},
        )
        catalog[code] = perm
    return catalog


def seed_default_roles_for_school(school=None):
    """Idempotently seed default SchoolRole entries for a school (or global templates if school=None)."""
    catalog = seed_permission_catalog()
    created_roles = []
    for tpl in DEFAULT_ROLE_TEMPLATES:
        role, _ = SchoolRole.objects.get_or_create(
            school=school,
            slug=tpl['slug'],
            defaults={
                'name': tpl['name'],
                'base_role': tpl['base_role'],
                'description': tpl['description'],
                'is_system': tpl['is_system'],
            },
        )
        perms = [catalog[c] for c in tpl['permissions'] if c in catalog]
        if role.permissions.count() == 0 and perms:
            role.permissions.set(perms)
        created_roles.append(role)
    return created_roles


class ActivityAuditLog(models.Model):
    """
    Platform-wide timestamped audit trail of every activity across all dashboards
    (Admin, Teacher, Parent, Pupil, and Super Admin), viewable in the Super Admin Console.
    """
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    timestamp = models.DateTimeField(auto_now_add=True, db_index=True)
    school = models.ForeignKey(
        School,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='audit_logs',
    )
    actor = models.ForeignKey(
        'accounts.User',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='activity_audit_logs',
    )
    actor_name = models.CharField(max_length=160, blank=True, default='')
    actor_email = models.CharField(max_length=160, blank=True, default='')
    actor_role = models.CharField(max_length=40, blank=True, default='anonymous', db_index=True)
    action = models.CharField(max_length=32, db_index=True)
    method = models.CharField(max_length=10, default='POST')
    module = models.CharField(max_length=40, blank=True, default='general', db_index=True)
    path = models.CharField(max_length=255)
    status_code = models.PositiveSmallIntegerField(default=200)
    duration_ms = models.PositiveIntegerField(default=0)
    ip_address = models.CharField(max_length=64, blank=True, default='')
    summary = models.CharField(max_length=255, blank=True, default='')
    metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ['-timestamp']
        indexes = [
            models.Index(fields=['-timestamp', 'school']),
            models.Index(fields=['actor_role', '-timestamp']),
            models.Index(fields=['module', '-timestamp']),
        ]

    def __str__(self):
        return f'[{self.timestamp}] {self.actor_role}:{self.actor_email} {self.method} {self.path} ({self.status_code})'
