import uuid
from django.db import models
from django.contrib.auth.models import AbstractBaseUser, PermissionsMixin, BaseUserManager
from django.core.validators import RegexValidator
from django.utils import timezone

# Custom User Manager
class CustomUserManager(BaseUserManager):
    def create_user(self, email, password=None, **extra_fields):
        if not email:
            raise ValueError('Email is required')
        email = self.normalize_email(email)
        user = self.model(email=email, **extra_fields)
        user.set_password(password)
        user.save(using=self._db)
        return user
    
    def create_superuser(self, email, password=None, **extra_fields):
        extra_fields.setdefault('is_staff', True)
        extra_fields.setdefault('is_superuser', True)
        extra_fields.setdefault('role', 'admin')
        return self.create_user(email, password, **extra_fields)

# User Model
class User(AbstractBaseUser, PermissionsMixin):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    username = models.CharField(max_length=150, unique=True)
    email = models.EmailField(unique=True)
    first_name = models.CharField(max_length=150)
    middle_name = models.CharField(max_length=150, blank=True, null=True)
    last_name = models.CharField(max_length=150)

    ROLE_CHOICES = [
        ('admin', 'Admin'),
        ('teacher', 'Teacher'),
        ('parent', 'Parent'),
        ('student', 'Student'),
    ]
    role = models.CharField(max_length=10, choices=ROLE_CHOICES, default='student')
    
    phone_regex = RegexValidator(
        regex=r'^\+?1?\d{9,15}$',
        message="Phone number must be entered in the format: '+999999999'. Up to 15 digits allowed."
    )
    phone = models.CharField(validators=[phone_regex], max_length=17, blank=True, null=True)
    date_of_birth = models.DateField(blank=True, null=True)
    address = models.TextField(blank=True, null=True)
    
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    date_joined = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    last_login = models.DateTimeField(blank=True, null=True)
    profile_photo = models.ImageField(upload_to='profiles/', null=True, blank=True)
    
    first_login_completed = models.BooleanField(default=False)
    last_seen = models.DateTimeField(blank=True, null=True)

    # Multi-tenancy & Dynamic RBAC
    school = models.ForeignKey(
        'tenants.School',
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='users',
    )
    school_role = models.ForeignKey(
        'tenants.SchoolRole',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='users',
    )
    is_platform_admin = models.BooleanField(
        default=False,
        help_text='Grants access to the isolated Skulify Super Admin Console (port 5174).',
    )

    def get_effective_permissions(self):
        """Return the list of RBAC permission codes granted to this user."""
        from tenants.models import DEFAULT_PERMISSIONS
        if self.is_platform_admin or self.is_superuser:
            return [code for code, *_ in DEFAULT_PERMISSIONS]
        if self.school_role_id:
            return list(self.school_role.permissions.values_list('code', flat=True))
        # Sensible backwards-compatible defaults when no custom SchoolRole is assigned yet
        if self.role == 'admin' or self.is_staff:
            return [code for code, *_ in DEFAULT_PERMISSIONS]
        if self.role == 'teacher':
            return ['students.view', 'scores.enter', 'reports.view', 'attendance.mark']
        if self.role == 'parent':
            return ['reports.view', 'finance.view']
        return ['reports.view']

    def has_school_permission(self, permission_code: str) -> bool:
        if self.is_platform_admin or self.is_superuser:
            return True
        return permission_code in self.get_effective_permissions()

    @property
    def is_online(self):
        if self.last_seen:
            from django.utils import timezone
            from datetime import timedelta
            return timezone.now() - self.last_seen < timedelta(minutes=5)
        return False

    USERNAME_FIELD = 'email'
    REQUIRED_FIELDS = ['username', 'first_name', 'last_name']

    objects = CustomUserManager()

    class Meta:
        ordering = ['-date_joined']
        indexes = [
            models.Index(fields=['email']),
            models.Index(fields=['role']),
        ]

    def __str__(self):
        return f"{self.first_name} {self.last_name} ({self.email})"
    
    @property
    def full_name(self):
        return f"{self.first_name} {self.last_name}"

# Student Profile
class StudentProfile(models.Model):
    GENDER_CHOICES = [
        ('M', 'Male'),
        ('F', 'Female'),
    ]
    
    STATUS_CHOICES = [
        ('active', 'Active'),
        ('graduated', 'Graduated'),
        ('transferred', 'Transferred'),
        ('suspended', 'Suspended'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='student_profile')
    admission_number = models.CharField(max_length=20, unique=True)
    state_of_origin = models.CharField(max_length=100, blank=True, null=True)
    place_of_birth = models.CharField(max_length=100, blank=True, null=True)
    
    # We'll link to Class model in academics app
    current_class = models.ForeignKey(
        'academics.SchoolClass',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='students'
    )
    
    gender = models.CharField(max_length=1, choices=GENDER_CHOICES, default='M')
    blood_group = models.CharField(max_length=5, blank=True, null=True)
    
    # Parent/Guardian Information
    parent = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='children',
        limit_choices_to={'role': 'parent'}
    )
    
    # Emergency Contact
    emergency_contact_name = models.CharField(max_length=150, blank=True, null=True)
    emergency_contact_phone = models.CharField(max_length=17, blank=True, null=True)
    emergency_contact_relationship = models.CharField(max_length=50, blank=True, null=True)
    
    # Medical Information
    medical_conditions = models.TextField(blank=True, null=True, help_text="Any known medical conditions or allergies")
    
    # Academic Info
    admission_date = models.DateField(default=timezone.now)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='active')
    linking_pin = models.CharField(max_length=12, blank=True, null=True)
    
    # Timestamps
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['admission_number']
        indexes = [
            models.Index(fields=['admission_number']),
            models.Index(fields=['status']),
        ]

    def save(self, *args, **kwargs):
        if not self.linking_pin:
            import secrets
            alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
            self.linking_pin = ''.join(secrets.choice(alphabet) for _ in range(6))
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.user.full_name} - {self.admission_number}"

# Teacher Profile
class TeacherProfile(models.Model):
    EMPLOYMENT_STATUS_CHOICES = [
        ('full_time', 'Full Time'),
        ('part_time', 'Part Time'),
        ('contract', 'Contract'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='teacher_profile')
    staff_id = models.CharField(max_length=20, unique=True)
    
    # Employment Details
    employment_status = models.CharField(max_length=20, choices=EMPLOYMENT_STATUS_CHOICES, default='full_time')
    date_of_joining = models.DateField(default=timezone.now)
    
    # Academic Qualifications
    highest_qualification = models.CharField(max_length=100, blank=True, null=True)
    specialization = models.CharField(max_length=100, blank=True, null=True, help_text="Subject specialization")
    years_of_experience = models.IntegerField(default=0)
    
    # Subjects taught - we'll make this a ManyToMany later when we create Subject model
    subjects_taught = models.TextField(blank=True, null=True, help_text="Temporary: List subjects separated by commas")
    
    # Salary Information (encrypted in production)
    monthly_salary = models.DecimalField(max_digits=10, decimal_places=2, blank=True, null=True)
    
    # Additional Info
    is_class_teacher = models.BooleanField(default=False)
    
    TITLE_CHOICES = [
        ('Mr', 'Mr.'),
        ('Mrs', 'Mrs.'),
        ('Ms', 'Ms.'),
        ('Dr', 'Dr.'),
    ]
    title = models.CharField(max_length=10, choices=TITLE_CHOICES, default='Mr')

    
    # Emergency Contact
    emergency_contact_name = models.CharField(max_length=150, blank=True, null=True)
    emergency_contact_phone = models.CharField(max_length=17, blank=True, null=True)
    
    # Timestamps
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['staff_id']
        indexes = [
            models.Index(fields=['staff_id']),
            models.Index(fields=['employment_status']),
        ]

    def __str__(self):
        return f"{self.user.full_name} - {self.staff_id}"

# Parent Profile
class ParentProfile(models.Model):
    RELATIONSHIP_CHOICES = [
        ('father', 'Father'),
        ('mother', 'Mother'),
        ('guardian', 'Guardian'),
        ('other', 'Other'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='parent_profile')
    
    relationship_to_student = models.CharField(max_length=20, choices=RELATIONSHIP_CHOICES, default='father')
    occupation = models.CharField(max_length=100, blank=True, null=True)
    employer = models.CharField(max_length=150, blank=True, null=True)
    office_address = models.TextField(blank=True, null=True)
    office_phone = models.CharField(max_length=17, blank=True, null=True)
    
    # Alternate Contact
    alternate_phone = models.CharField(max_length=17, blank=True, null=True)

    # Profile completion tracking
    completed_profile = models.BooleanField(default=False)
    passport_photo = models.ImageField(upload_to='parent_passports/', null=True, blank=True)
    id_document = models.FileField(upload_to='parent_documents/', null=True, blank=True)

    # Timestamps
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['user__last_name']

    def __str__(self):
        return f"{self.user.full_name} - Parent"
    
    @property
    def children_count(self):
        return self.user.children.count()


# Enrollment Request Model
class EnrollmentRequest(models.Model):
    STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('approved', 'Approved'),
        ('denied', 'Denied'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    school = models.ForeignKey(
        'tenants.School',
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='enrollment_requests',
    )
    parent_first_name = models.CharField(max_length=150)
    parent_last_name = models.CharField(max_length=150)
    parent_email = models.EmailField()
    parent_phone = models.CharField(max_length=17)
    parent_address = models.TextField()
    relationship_to_student = models.CharField(max_length=50)
    employment_details = models.TextField(blank=True, null=True)
    password = models.CharField(max_length=128, blank=True, default='')
    students_data = models.JSONField(default=list)
    parent_profile_photo = models.TextField(blank=True, null=True)
    exam_date = models.DateField(null=True, blank=True)
    exam_time = models.CharField(max_length=30, default='09:00 AM')
    exam_hall = models.CharField(max_length=150, default='Anyi Primary School Main Examination Hall (Block A)')
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='pending')
    parent_user = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='enrollment_requests'
    )
    approval_date = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"Enrollment Request from {self.parent_first_name} {self.parent_last_name} ({self.status})"


class Notification(models.Model):
    CATEGORY_CHOICES = [
        ('general', 'General'),
        ('attendance', 'Attendance'),
        ('finance', 'Finance'),
        ('academics', 'Academics'),
        ('enrollment', 'Enrollment'),
    ]

    AUDIENCE_CHOICES = [
        ('selected', 'Selected Users'),
        ('all_teachers', 'All Teachers'),
        ('all_parents', 'All Parents'),
        ('all_students', 'All Students'),
        ('all_staff', 'All Staff'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    school = models.ForeignKey(
        'tenants.School',
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='notifications',
    )
    sender = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='sent_notifications'
    )
    recipient = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='notifications'
    )
    title = models.CharField(max_length=180)
    message = models.TextField()
    category = models.CharField(max_length=20, choices=CATEGORY_CHOICES, default='general')
    audience = models.CharField(max_length=20, choices=AUDIENCE_CHOICES, default='selected')
    is_read = models.BooleanField(default=False)
    created_at = models.DateTimeField(default=timezone.now)
    read_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['recipient', 'is_read']),
            models.Index(fields=['category']),
            models.Index(fields=['created_at']),
        ]

    def __str__(self):
        return f"{self.title} -> {self.recipient.full_name}"


class PasswordResetToken(models.Model):
    """Short-lived 6-digit OTP for password reset."""
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='reset_tokens')
    token = models.CharField(max_length=6)
    created_at = models.DateTimeField(auto_now_add=True)
    is_used = models.BooleanField(default=False)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"ResetToken({self.user.email}, used={self.is_used})"

    def is_valid(self):
        from datetime import timedelta
        return (
            not self.is_used and
            (timezone.now() - self.created_at) < timedelta(minutes=15)
        )


# Support Ticket Models
class SupportTicket(models.Model):
    STATUS_CHOICES = [
        ('open', 'Open'),
        ('in_progress', 'In Progress'),
        ('resolved', 'Resolved'),
        ('closed', 'Closed'),
    ]
    PRIORITY_CHOICES = [
        ('low', 'Low'),
        ('normal', 'Normal'),
        ('high', 'High'),
        ('urgent', 'Urgent'),
    ]
    CATEGORY_CHOICES = [
        ('Fees & Finance', 'Fees & Finance'),
        ('Academics', 'Academics'),
        ('Attendance', 'Attendance'),
        ('Health & Medical', 'Health & Medical'),
        ('Discipline', 'Discipline'),
        ('Admission', 'Admission'),
        ('General Inquiry', 'General Inquiry'),
        ('Other', 'Other'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    school = models.ForeignKey(
        'tenants.School',
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='support_tickets',
    )
    parent = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='support_tickets',
        limit_choices_to={'role': 'parent'},
    )
    subject = models.CharField(max_length=255)
    category = models.CharField(max_length=50, choices=CATEGORY_CHOICES, default='General Inquiry')
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='open')
    priority = models.CharField(max_length=10, choices=PRIORITY_CHOICES, default='normal')
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-updated_at']
        indexes = [
            models.Index(fields=['parent', 'status']),
            models.Index(fields=['status']),
            models.Index(fields=['priority']),
        ]

    def __str__(self):
        return f"[{self.status.upper()}] {self.subject} – {self.parent.full_name}"

    @property
    def unread_admin_count(self):
        """Messages sent by parent that admin hasn't marked read yet."""
        return self.ticket_messages.filter(
            sender__role='parent', is_read_by_admin=False
        ).count()


class TicketMessage(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    ticket = models.ForeignKey(
        SupportTicket,
        on_delete=models.CASCADE,
        related_name='ticket_messages',
    )
    sender = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='ticket_messages_sent',
    )
    body = models.TextField()
    is_read_by_admin = models.BooleanField(default=False)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ['created_at']

    def __str__(self):
        return f"Msg by {self.sender.full_name} on ticket {self.ticket.subject[:30]}"

