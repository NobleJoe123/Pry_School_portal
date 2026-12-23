from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    PlatformLoginView,
    PlatformRefreshView,
    PlatformLogoutView,
    platform_overview,
    permission_catalog_list,
    PlatformSchoolViewSet,
    PlatformRoleViewSet,
    PlatformAuditLogViewSet,
)

router = DefaultRouter()
router.register(r'schools', PlatformSchoolViewSet, basename='platform-school')
router.register(r'roles', PlatformRoleViewSet, basename='platform-role')
router.register(r'audit-logs', PlatformAuditLogViewSet, basename='platform-audit-log')

app_name = 'platform'

urlpatterns = [
    path('auth/login/', PlatformLoginView.as_view(), name='platform_login'),
    path('auth/refresh/', PlatformRefreshView.as_view(), name='platform_refresh'),
    path('auth/logout/', PlatformLogoutView.as_view(), name='platform_logout'),
    path('overview/', platform_overview, name='platform_overview'),
    path('permissions/', permission_catalog_list, name='platform_permissions'),
    path('', include(router.urls)),
]
