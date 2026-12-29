from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import tenant_config, permission_catalog_list, SchoolRoleViewSet, private_media_download

router = DefaultRouter()
router.register(r'roles', SchoolRoleViewSet, basename='school-role')

app_name = 'tenants'

urlpatterns = [
    path('config/', tenant_config, name='tenant_config'),
    path('permissions/', permission_catalog_list, name='permission_catalog'),
    path('media/download/', private_media_download, name='private_media_download'),
    path('', include(router.urls)),
]
