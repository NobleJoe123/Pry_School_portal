import logging
from django.conf import settings
from django.contrib.auth import authenticate, get_user_model
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework import viewsets, status, permissions
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.exceptions import TokenError

from accounts.permissions import IsAdmin
from academics.models import Term
from academics.views import UNIFIED_GRADING_SCALE
from .middleware import get_explicit_tenant_slug
from .models import (
    School,
    SchoolBranding,
    SchoolSettings,
    PermissionCatalog,
    SchoolRole,
    ActivityAuditLog,
    DEFAULT_ENABLED_MODULES,
    seed_permission_catalog,
    seed_default_roles_for_school,
)
from .permissions import IsPlatformAdmin, HasSchoolPermission
from .serializers import (
    SchoolSerializer,
    SchoolBrandingSerializer,
    SchoolSettingsSerializer,
    PermissionCatalogSerializer,
    SchoolRoleSerializer,
    OnboardSchoolAdminSerializer,
    ActivityAuditLogSerializer,
)

logger = logging.getLogger(__name__)
User = get_user_model()

PLATFORM_COOKIE_NAME = 'platform_refresh_token'
PLATFORM_COOKIE_SETTINGS = {
    'httponly': True,
    'secure': not settings.DEBUG,
    'samesite': 'Lax',
    'max_age': 7 * 24 * 60 * 60,
    'path': '/api/platform/auth/',
}


def _resolve_media(request, file_field, fallback_url):
    if file_field:
        try:
            url = file_field.url
            if request and url.startswith('/'):
                return request.build_absolute_uri(url)
            return url
        except Exception:
            pass
    return fallback_url or None


# ─────────────────────────────────────────────────────────────────────────────
# Public & School Tenant Endpoints (/api/tenant/*)
# ─────────────────────────────────────────────────────────────────────────────

@api_view(['GET'])
@permission_classes([permissions.AllowAny])
def tenant_config(request):
    """
    Public pre-login endpoint returning the resolved school's identity,
    branding tokens, active term, enabled modules, and grading scale.
    """
    school = getattr(request, 'tenant', None)
    if not school:
        if get_explicit_tenant_slug(request):
            return Response({'error': 'School not found.'}, status=status.HTTP_404_NOT_FOUND)
        school = (
            School.objects.select_related('branding', 'settings')
            .filter(status__in=['active', 'trial'])
            .order_by('created_at')
            .first()
        )

    if not school:
        return Response({
            'school_id': None,
            'slug': 'skulify',
            'name': 'Skulify Academic Portal',
            'short_name': 'Skulify',
            'motto': 'Excellence, Discipline & Discovery',
            'platform_name': 'Skulify Academic Portal',
            'logo_url': None,
            'spinner_logo_url': None,
            'hero_image_url': None,
            'hero_title': 'Where curious learners',
            'hero_highlight': 'thrive together.',
            'hero_subtitle': (
                'A unified academic workspace connecting Administrators, Teachers, Parents, '
                'and Pupils for attendance, continuous assessment, fee billing, and transparent reporting.'
            ),
            'primary_color': '#2563eb',
            'accent_color': '#10b981',
            'brand_accent_key': 'royal',
            'contact_email': 'admissions@skulify.edu',
            'contact_phone': '+234 800 000 0000',
            'address': 'Lagos, Nigeria',
            'exam_hall_default': 'Main Assembly Hall',
            'exam_time_default': '09:00 AM',
            'enabled_modules': list(DEFAULT_ENABLED_MODULES),
            'active_term': None,
            'grading_scale': UNIFIED_GRADING_SCALE,
        })

    branding, _ = SchoolBranding.objects.get_or_create(school=school)
    school_settings, _ = SchoolSettings.objects.get_or_create(
        school=school,
        defaults={'enabled_modules': list(DEFAULT_ENABLED_MODULES)},
    )

    active_term_obj = (
        Term.objects.select_related('academic_year')
        .filter(academic_year__school=school, is_current=True)
        .first()
    )
    active_term = None
    if active_term_obj:
        active_term = {
            'id': str(active_term_obj.id),
            'name': active_term_obj.name,
            'academic_year': active_term_obj.academic_year.name if active_term_obj.academic_year else '',
        }

    return Response({
        'school_id': str(school.id),
        'slug': school.slug,
        'name': school.name,
        'short_name': school.short_name or school.name,
        'motto': school.motto,
        'status': school.status,
        'plan': school.plan,
        'platform_name': branding.platform_name,
        'logo_url': _resolve_media(request, branding.logo, branding.logo_url),
        'spinner_logo_url': _resolve_media(request, branding.spinner_logo, branding.spinner_logo_url),
        'hero_image_url': _resolve_media(request, branding.hero_image, branding.hero_image_url),
        'hero_title': branding.hero_title,
        'hero_highlight': branding.hero_highlight,
        'hero_subtitle': branding.hero_subtitle,
        'primary_color': branding.primary_color,
        'accent_color': branding.accent_color,
        'brand_accent_key': branding.brand_accent_key,
        'contact_email': school.contact_email,
        'contact_phone': school.contact_phone,
        'address': school.address,
        'exam_hall_default': branding.exam_hall_default,
        'exam_time_default': branding.exam_time_default,
        'enabled_modules': school_settings.enabled_modules or list(DEFAULT_ENABLED_MODULES),
        'allow_public_enrollment': school_settings.allow_public_enrollment,
        'active_term': active_term,
        'grading_scale': school_settings.grading_scale or UNIFIED_GRADING_SCALE,
    })


@api_view(['GET'])
@permission_classes([permissions.IsAuthenticated])
def permission_catalog_list(request):
    """Returns all available RBAC permissions."""
    if PermissionCatalog.objects.count() == 0:
        seed_permission_catalog()
    perms = PermissionCatalog.objects.all()
    return Response(PermissionCatalogSerializer(perms, many=True).data)


class SchoolRoleViewSet(viewsets.ModelViewSet):
    """
    Per-school RBAC Role management for school administrators (/api/tenant/roles/).
    """
    serializer_class = SchoolRoleSerializer
    permission_classes = [permissions.IsAuthenticated, IsAdmin, HasSchoolPermission]
    required_permissions_by_action = {
        'create': 'roles.manage',
        'update': 'roles.manage',
        'partial_update': 'roles.manage',
        'destroy': 'roles.manage',
        'assign_role': 'roles.manage',
    }

    def _get_school(self):
        user = self.request.user
        if getattr(user, 'school', None) and not (getattr(user, 'is_platform_admin', False) or user.is_superuser):
            return user.school
        return getattr(self.request, 'tenant', None)

    def get_queryset(self):
        school = self._get_school()
        if not school:
            return SchoolRole.objects.none()
        if not SchoolRole.objects.filter(school=school).exists():
            seed_default_roles_for_school(school)
        return SchoolRole.objects.filter(school=school).prefetch_related('permissions')

    def perform_create(self, serializer):
        school = self._get_school()
        serializer.save(school=school, is_system=False)

    @action(detail=False, methods=['post'], url_path='assign')
    def assign_role(self, request):
        """Assign a SchoolRole to a user inside the same school."""
        user_id = request.data.get('user_id')
        role_id = request.data.get('role_id')
        school = self._get_school()
        if not user_id or not school:
            return Response({'error': 'user_id and active school are required.'}, status=status.HTTP_400_BAD_REQUEST)

        target_user = User.objects.filter(id=user_id, school=school).first()
        if not target_user:
            return Response({'error': 'User not found in this school.'}, status=status.HTTP_404_NOT_FOUND)

        if not role_id:
            target_user.school_role = None
            target_user.save(update_fields=['school_role'])
            return Response({'message': 'Custom role cleared.', 'user_id': str(target_user.id), 'school_role': None})

        role = SchoolRole.objects.filter(id=role_id, school=school).first()
        if not role:
            return Response({'error': 'Role not found in this school.'}, status=status.HTTP_404_NOT_FOUND)

        target_user.school_role = role
        target_user.save(update_fields=['school_role'])
        return Response({
            'message': f'Assigned {role.name} to {target_user.full_name}.',
            'user_id': str(target_user.id),
            'school_role': SchoolRoleSerializer(role).data,
        })


# ─────────────────────────────────────────────────────────────────────────────
# Super Admin Platform Auth (/api/platform/auth/*)
# ─────────────────────────────────────────────────────────────────────────────

class PlatformLoginThrottle(ScopedRateThrottle):
    scope = 'login'


class PlatformLoginView(APIView):
    """
    Isolated login endpoint for the Skulify Super Admin Console (port 5174).
    Rejects regular school admins, teachers, parents, and students.
    """
    permission_classes = [permissions.AllowAny]
    throttle_classes = [PlatformLoginThrottle]

    def post(self, request):
        identifier = (request.data.get('email') or request.data.get('username') or '').strip()
        password = request.data.get('password') or ''

        if not identifier or not password:
            return Response({'error': 'Email and password are required.'}, status=status.HTTP_400_BAD_REQUEST)

        user = None
        if '@' in identifier:
            user = authenticate(request, username=identifier, password=password)
        else:
            candidate = User.objects.filter(username__iexact=identifier).first()
            if candidate and candidate.check_password(password):
                user = candidate

        if not user:
            return Response({'error': 'Invalid platform credentials.'}, status=status.HTTP_401_UNAUTHORIZED)

        if not user.is_active:
            return Response({'error': 'Account is disabled.'}, status=status.HTTP_403_FORBIDDEN)

        if not (getattr(user, 'is_platform_admin', False) or user.is_superuser):
            return Response(
                {'error': 'Access denied. Skulify Platform Super Admin privileges required.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        refresh = RefreshToken.for_user(user)
        refresh['scope'] = 'platform_admin'
        user.last_login = timezone.now()
        user.save(update_fields=['last_login'])

        # Ensure AuditLogMiddleware records the authenticated platform admin actor
        request.user = user
        if hasattr(request, '_request'):
            request._request.user = user

        response = Response({
            'access': str(refresh.access_token),
            'user': {
                'id': str(user.id),
                'email': user.email,
                'username': user.username,
                'first_name': user.first_name,
                'last_name': user.last_name,
                'full_name': user.full_name,
                'is_platform_admin': True,
                'is_superuser': user.is_superuser,
            },
        })
        response.set_cookie(PLATFORM_COOKIE_NAME, str(refresh), **PLATFORM_COOKIE_SETTINGS)
        return response


class PlatformRefreshView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [PlatformLoginThrottle]

    def post(self, request):
        raw_refresh = request.COOKIES.get(PLATFORM_COOKIE_NAME)
        if not raw_refresh:
            return Response({'error': 'No platform refresh token.'}, status=status.HTTP_401_UNAUTHORIZED)

        try:
            old_token = RefreshToken(raw_refresh)
            if old_token.get('scope') != 'platform_admin':
                return Response({'error': 'Invalid platform token scope.'}, status=status.HTTP_403_FORBIDDEN)
            user_id = old_token['user_id']
            user = User.objects.filter(id=user_id, is_active=True).first()
            if not user or not (getattr(user, 'is_platform_admin', False) or user.is_superuser):
                return Response({'error': 'Not authorized as platform admin.'}, status=status.HTTP_403_FORBIDDEN)

            new_refresh = RefreshToken.for_user(user)
            new_refresh['scope'] = 'platform_admin'
            try:
                old_token.blacklist()
            except Exception as exc:
                logger.warning('Failed to blacklist rotated platform refresh token: %s', exc)

            response = Response({
                'access': str(new_refresh.access_token),
                'user': {
                    'id': str(user.id),
                    'email': user.email,
                    'username': user.username,
                    'first_name': user.first_name,
                    'last_name': user.last_name,
                    'full_name': user.full_name,
                    'is_platform_admin': True,
                    'is_superuser': user.is_superuser,
                },
            })
            response.set_cookie(PLATFORM_COOKIE_NAME, str(new_refresh), **PLATFORM_COOKIE_SETTINGS)
            return response
        except TokenError:
            return Response({'error': 'Invalid or expired platform token.'}, status=status.HTTP_401_UNAUTHORIZED)


class PlatformLogoutView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        raw_refresh = request.COOKIES.get(PLATFORM_COOKIE_NAME)
        if raw_refresh:
            try:
                RefreshToken(raw_refresh).blacklist()
            except Exception:
                pass
        response = Response({'message': 'Signed out of Skulify Super Admin Console.'})
        response.delete_cookie(PLATFORM_COOKIE_NAME, path='/api/platform/auth/', samesite='Lax')
        return response


# ─────────────────────────────────────────────────────────────────────────────
# Super Admin Platform Management APIs (/api/platform/*)
# ─────────────────────────────────────────────────────────────────────────────

@api_view(['GET'])
@permission_classes([IsPlatformAdmin])
def platform_overview(request):
    schools = School.objects.all()
    recent_schools = SchoolSerializer(schools.order_by('-created_at')[:6], many=True, context={'request': request}).data
    return Response({
        'total_schools': schools.count(),
        'active_schools': schools.filter(status='active').count(),
        'trial_schools': schools.filter(status='trial').count(),
        'suspended_schools': schools.filter(status='suspended').count(),
        'total_users': User.objects.count(),
        'total_students': User.objects.filter(role='student').count(),
        'total_teachers': User.objects.filter(role='teacher').count(),
        'total_parents': User.objects.filter(role='parent').count(),
        'total_roles': SchoolRole.objects.count(),
        'recent_schools': recent_schools,
    })


class PlatformSchoolViewSet(viewsets.ModelViewSet):
    """
    Super Admin CRUD for schools, UI/UX branding customization, module toggles, and admin onboarding.
    """
    queryset = School.objects.select_related('branding', 'settings').all()
    serializer_class = SchoolSerializer
    permission_classes = [IsPlatformAdmin]

    @action(detail=True, methods=['patch', 'put'], url_path='branding', parser_classes=[MultiPartParser, FormParser, JSONParser])
    def update_branding(self, request, pk=None):
        school = self.get_object()
        branding, _ = SchoolBranding.objects.get_or_create(school=school)
        serializer = SchoolBrandingSerializer(branding, data=request.data, partial=True, context={'request': request})
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)

    @action(detail=True, methods=['patch', 'put'], url_path='settings')
    def update_settings(self, request, pk=None):
        school = self.get_object()
        school_settings, _ = SchoolSettings.objects.get_or_create(
            school=school,
            defaults={'enabled_modules': list(DEFAULT_ENABLED_MODULES)},
        )
        serializer = SchoolSettingsSerializer(school_settings, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)

    @action(detail=True, methods=['patch'], url_path='status')
    def update_status(self, request, pk=None):
        school = self.get_object()
        new_status = request.data.get('status')
        if new_status not in {'active', 'trial', 'suspended'}:
            return Response({'error': 'Invalid status. Must be active, trial, or suspended.'}, status=status.HTTP_400_BAD_REQUEST)
        school.status = new_status
        school.save(update_fields=['status', 'updated_at'])
        return Response(SchoolSerializer(school, context={'request': request}).data)

    @action(detail=True, methods=['post'], url_path='onboard-admin')
    def onboard_admin(self, request, pk=None):
        """Provision a Headmaster / School Manager account for an onboarded school."""
        school = self.get_object()
        serializer = OnboardSchoolAdminSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        with transaction.atomic():
            if not SchoolRole.objects.filter(school=school).exists():
                seed_default_roles_for_school(school)

            role_slug = data.get('role_slug') or 'headmaster'
            school_role = SchoolRole.objects.filter(school=school, slug=role_slug).first()

            username = (data.get('username') or '').strip()
            if not username:
                base = f"{school.slug}_{data['first_name'].lower()}"
                username = base
                counter = 1
                while User.objects.filter(username__iexact=username).exists():
                    counter += 1
                    username = f'{base}{counter}'

            admin_user = User.objects.create_user(
                email=data['email'],
                username=username,
                first_name=data['first_name'],
                last_name=data['last_name'],
                password=data['password'],
                phone=data.get('phone') or None,
                role='admin',
                is_staff=True,
                first_login_completed=True,
                school=school,
                school_role=school_role,
            )

        return Response({
            'message': f'School administrator {admin_user.full_name} onboarded for {school.name}.',
            'user': {
                'id': str(admin_user.id),
                'email': admin_user.email,
                'username': admin_user.username,
                'full_name': admin_user.full_name,
                'role': admin_user.role,
                'school_role': school_role.name if school_role else None,
            },
        }, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['get'], url_path='admins')
    def list_admins(self, request, pk=None):
        school = self.get_object()
        admins = User.objects.filter(school=school, role='admin').select_related('school_role')
        return Response([
            {
                'id': str(u.id),
                'email': u.email,
                'username': u.username,
                'full_name': u.full_name,
                'is_active': u.is_active,
                'school_role': u.school_role.name if u.school_role else 'Headmaster',
                'date_joined': u.date_joined,
            }
            for u in admins
        ])


class PlatformRoleViewSet(viewsets.ModelViewSet):
    """
    Super Admin RBAC manager for global role templates (`school=null`) and per-school roles.
    """
    serializer_class = SchoolRoleSerializer
    permission_classes = [IsPlatformAdmin]

    def get_queryset(self):
        qs = SchoolRole.objects.select_related('school').prefetch_related('permissions').all()
        school_id = self.request.query_params.get('school')
        if school_id == 'global':
            return qs.filter(school__isnull=True)
        if school_id:
            return qs.filter(school_id=school_id)
        return qs


class PlatformAuditLogViewSet(viewsets.ReadOnlyModelViewSet):
    """
    Super Admin global activity & timestamp audit trail across all schools and dashboards.
    Supports filtering by school, role, module, action, date_from, date_to, and search.
    """
    serializer_class = ActivityAuditLogSerializer
    permission_classes = [IsPlatformAdmin]

    def get_queryset(self):
        qs = ActivityAuditLog.objects.select_related('school', 'actor').all()
        params = self.request.query_params
        if params.get('school'):
            qs = qs.filter(school_id=params['school'])
        if params.get('role'):
            qs = qs.filter(actor_role=params['role'])
        if params.get('module'):
            qs = qs.filter(module=params['module'])
        if params.get('action'):
            qs = qs.filter(action__iexact=params['action'])
        if params.get('date_from'):
            qs = qs.filter(timestamp__date__gte=params['date_from'])
        if params.get('date_to'):
            qs = qs.filter(timestamp__date__lte=params['date_to'])
        search = (params.get('search') or '').strip()
        if search:
            qs = qs.filter(
                Q(actor_email__icontains=search)
                | Q(actor_name__icontains=search)
                | Q(path__icontains=search)
                | Q(summary__icontains=search)
                | Q(ip_address__icontains=search)
            )
        return qs


@api_view(['GET'])
@permission_classes([permissions.AllowAny])
def private_media_download(request):
    """
    Serve private local-storage files only with a valid, unexpired HMAC-signed
    TimestampSigner token generated by an authorized endpoint.
    """
    import os
    from django.core.signing import BadSignature, SignatureExpired
    from django.http import FileResponse
    from portal.media import verify_signed_media_token, token_matches_file

    token = (request.query_params.get('token') or '').strip()
    if not token:
        return Response({'error': 'Download token is required.'}, status=status.HTTP_403_FORBIDDEN)

    try:
        claims = verify_signed_media_token(token)
    except SignatureExpired:
        return Response({'error': 'Download link has expired.'}, status=status.HTTP_403_FORBIDDEN)
    except BadSignature:
        return Response({'error': 'Invalid download link.'}, status=status.HTTP_403_FORBIDDEN)

    resource_type = claims['resource_type']
    object_id = claims['object_id']
    field_name = claims['field_name']
    school_id = claims['school_id']

    field_file = None
    if resource_type == 'lesson_material' and field_name == 'file':
        from academics.models import LessonMaterial
        qs = LessonMaterial.objects.select_related('school_class').filter(id=object_id)
        if school_id:
            qs = qs.filter(school_class__school_id=school_id)
        obj = qs.first()
        if obj:
            field_file = obj.file
    elif resource_type == 'parent_profile' and field_name in ('id_document', 'passport_photo'):
        from accounts.models import ParentProfile
        qs = ParentProfile.objects.select_related('user').filter(user_id=object_id)
        if school_id:
            qs = qs.filter(user__school_id=school_id)
        obj = qs.first()
        if obj:
            field_file = getattr(obj, field_name, None)
    else:
        return Response({'error': 'Unsupported media resource.'}, status=status.HTTP_403_FORBIDDEN)

    if not field_file or not getattr(field_file, 'name', None):
        return Response({'error': 'File not found.'}, status=status.HTTP_404_NOT_FOUND)

    if not token_matches_file(claims, field_file.name):
        return Response({'error': 'Download link is no longer valid for this file.'}, status=status.HTTP_403_FORBIDDEN)

    storage = field_file.storage
    if not storage.exists(field_file.name):
        return Response({'error': 'Stored file is no longer available.'}, status=status.HTTP_404_NOT_FOUND)

    fh = storage.open(field_file.name, 'rb')
    response = FileResponse(fh, as_attachment=True, filename=os.path.basename(field_file.name))
    response['X-Content-Type-Options'] = 'nosniff'
    response['Cache-Control'] = 'private, no-store'
    return response
