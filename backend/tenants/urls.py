from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import tenant_config, permission_catalog_list, SchoolRoleViewSet

router = DefaultRouter()
router.register(r'roles', SchoolRoleViewSet, basename='school-role')

app_name = 'tenants'

urlpatterns = [
    path('config/', tenant_config, name='tenant_config'),
    path('permissions/', permission_catalog_list, name='permission_catalog'),
    path('', include(router.urls)),
]
