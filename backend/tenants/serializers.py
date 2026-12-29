from rest_framework import serializers
from django.contrib.auth import get_user_model
from .models import (
    School,
    SchoolBranding,
    SchoolSettings,
    PermissionCatalog,
    SchoolRole,
    ActivityAuditLog,
    DEFAULT_ENABLED_MODULES,
    seed_default_roles_for_school,
)

User = get_user_model()


class PermissionCatalogSerializer(serializers.ModelSerializer):
    module_display = serializers.CharField(source='get_module_display', read_only=True)

    class Meta:
        model = PermissionCatalog
        fields = ['id', 'code', 'name', 'module', 'module_display', 'description']


class SchoolRoleSerializer(serializers.ModelSerializer):
    permissions = serializers.SlugRelatedField(
        many=True,
        slug_field='code',
        queryset=PermissionCatalog.objects.all(),
        required=False,
    )
    permission_details = PermissionCatalogSerializer(source='permissions', many=True, read_only=True)
    school_name = serializers.CharField(source='school.name', read_only=True, default='Global Template')
    school_slug = serializers.CharField(source='school.slug', read_only=True, default=None)
    users_count = serializers.SerializerMethodField()

    class Meta:
        model = SchoolRole
        fields = [
            'id', 'school', 'school_name', 'school_slug',
            'name', 'slug', 'base_role', 'description',
            'is_system', 'permissions', 'permission_details',
            'users_count', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']

    def validate_school(self, value):
        request = self.context.get('request')
        user = getattr(request, 'user', None) if request else None
        if user and user.is_authenticated and not (getattr(user, 'is_platform_admin', False) or user.is_superuser):
            if value and getattr(user, 'school_id', None) and value.id != user.school_id:
                raise serializers.ValidationError('Cannot assign a role to another school.')
            return user.school
        return value

    def get_users_count(self, obj):
        return obj.users.count()


class SchoolBrandingSerializer(serializers.ModelSerializer):
    resolved_logo_url = serializers.SerializerMethodField()
    resolved_spinner_logo_url = serializers.SerializerMethodField()
    resolved_hero_image_url = serializers.SerializerMethodField()

    class Meta:
        model = SchoolBranding
        fields = [
            'platform_name',
            'logo', 'logo_url', 'resolved_logo_url',
            'spinner_logo', 'spinner_logo_url', 'resolved_spinner_logo_url',
            'hero_image', 'hero_image_url', 'resolved_hero_image_url',
            'hero_title', 'hero_highlight', 'hero_subtitle',
            'primary_color', 'accent_color', 'brand_accent_key',
            'exam_hall_default', 'exam_time_default',
            'updated_at',
        ]
        read_only_fields = ['updated_at']

    def _build_media_url(self, file_field, fallback_url):
        if file_field:
            try:
                url = file_field.url
                request = self.context.get('request')
                if request and url.startswith('/'):
                    return request.build_absolute_uri(url)
                return url
            except Exception:
                pass
        return fallback_url or None

    def _validate_branding_image(self, value, field_name):
        if not value:
            return value
        from portal.media import validate_image_upload
        slug = getattr(getattr(self.instance, 'school', None), 'slug', None)
        return validate_image_upload(value, field_name=field_name, school_slug=slug)

    def validate_logo(self, value):
        return self._validate_branding_image(value, 'logo')

    def validate_spinner_logo(self, value):
        return self._validate_branding_image(value, 'spinner_logo')

    def validate_hero_image(self, value):
        return self._validate_branding_image(value, 'hero_image')

    def update(self, instance, validated_data):
        from django.db import transaction
        from portal.media import schedule_storage_cleanup
        old_files = {}
        for fname in ('logo', 'spinner_logo', 'hero_image'):
            if fname in validated_data:
                field = getattr(instance, fname, None)
                if field and field.name:
                    old_files[fname] = (field.storage, field.name)

        with transaction.atomic():
            updated = super().update(instance, validated_data)
            for fname, (storage, old_name) in old_files.items():
                new_field = getattr(updated, fname, None)
                new_name = getattr(new_field, 'name', '') or ''
                if old_name and old_name != new_name:
                    schedule_storage_cleanup(storage, old_name)
        return updated

    def get_resolved_logo_url(self, obj):
        return self._build_media_url(obj.logo, obj.logo_url)

    def get_resolved_spinner_logo_url(self, obj):
        return self._build_media_url(obj.spinner_logo, obj.spinner_logo_url)

    def get_resolved_hero_image_url(self, obj):
        return self._build_media_url(obj.hero_image, obj.hero_image_url)


class SchoolSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = SchoolSettings
        fields = [
            'enabled_modules', 'grading_scale',
            'paystack_public_key', 'allow_public_enrollment',
            'updated_at',
        ]
        read_only_fields = ['updated_at']

    def validate_grading_scale(self, value):
        from academics.services import validate_grading_scale
        return validate_grading_scale(value)


class SchoolSerializer(serializers.ModelSerializer):
    branding = SchoolBrandingSerializer(read_only=True)
    settings = SchoolSettingsSerializer(read_only=True)
    users_count = serializers.SerializerMethodField()
    students_count = serializers.SerializerMethodField()
    teachers_count = serializers.SerializerMethodField()

    class Meta:
        model = School
        fields = [
            'id', 'name', 'short_name', 'slug', 'custom_domain',
            'motto', 'contact_email', 'contact_phone', 'address',
            'status', 'plan', 'created_at', 'updated_at',
            'branding', 'settings',
            'users_count', 'students_count', 'teachers_count',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']

    def get_users_count(self, obj):
        return obj.users.count()

    def get_students_count(self, obj):
        return obj.users.filter(role='student').count()

    def get_teachers_count(self, obj):
        return obj.users.filter(role='teacher').count()

    def create(self, validated_data):
        school = super().create(validated_data)
        SchoolBranding.objects.get_or_create(school=school)
        SchoolSettings.objects.get_or_create(
            school=school,
            defaults={'enabled_modules': list(DEFAULT_ENABLED_MODULES)},
        )
        seed_default_roles_for_school(school)
        return school


class OnboardSchoolAdminSerializer(serializers.Serializer):
    email = serializers.EmailField()
    username = serializers.CharField(max_length=150, required=False, allow_blank=True)
    first_name = serializers.CharField(max_length=150)
    last_name = serializers.CharField(max_length=150)
    password = serializers.CharField(min_length=8, write_only=True)
    phone = serializers.CharField(max_length=17, required=False, allow_blank=True)
    role_slug = serializers.CharField(max_length=80, required=False, default='headmaster')

    def validate_email(self, value):
        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError('A user with this email already exists.')
        return value.lower()


class ActivityAuditLogSerializer(serializers.ModelSerializer):
    school_name = serializers.SerializerMethodField()
    school_slug = serializers.SerializerMethodField()

    class Meta:
        model = ActivityAuditLog
        fields = [
            'id', 'timestamp', 'school', 'school_name', 'school_slug',
            'actor', 'actor_name', 'actor_email', 'actor_role',
            'action', 'method', 'module', 'path', 'status_code',
            'duration_ms', 'ip_address', 'summary', 'metadata',
        ]

    def get_school_name(self, obj):
        return obj.school.name if obj.school else 'Platform'

    def get_school_slug(self, obj):
        return obj.school.slug if obj.school else None
