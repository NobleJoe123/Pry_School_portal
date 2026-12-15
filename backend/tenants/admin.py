from django.contrib import admin
from .models import School, SchoolBranding, SchoolSettings, PermissionCatalog, SchoolRole


@admin.register(School)
class SchoolAdmin(admin.ModelAdmin):
    list_display = ['name', 'slug', 'custom_domain', 'status', 'plan', 'created_at']
    list_filter = ['status', 'plan']
    search_fields = ['name', 'slug', 'custom_domain', 'contact_email']


@admin.register(SchoolBranding)
class SchoolBrandingAdmin(admin.ModelAdmin):
    list_display = ['school', 'platform_name', 'primary_color', 'accent_color', 'updated_at']


@admin.register(SchoolSettings)
class SchoolSettingsAdmin(admin.ModelAdmin):
    list_display = ['school', 'allow_public_enrollment', 'updated_at']


@admin.register(PermissionCatalog)
class PermissionCatalogAdmin(admin.ModelAdmin):
    list_display = ['code', 'name', 'module']
    list_filter = ['module']
    search_fields = ['code', 'name']


@admin.register(SchoolRole)
class SchoolRoleAdmin(admin.ModelAdmin):
    list_display = ['name', 'slug', 'school', 'base_role', 'is_system']
    list_filter = ['base_role', 'is_system', 'school']
    filter_horizontal = ['permissions']
