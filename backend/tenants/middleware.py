import logging
import time
from django.http import JsonResponse
from tenants.models import School, ActivityAuditLog

logger = logging.getLogger(__name__)

LOCAL_HOSTS = {'localhost', '127.0.0.1', '0.0.0.0', 'backend', 'testserver'}


def get_explicit_tenant_slug(request):
    return (
        request.headers.get('X-School-Slug')
        or request.headers.get('X-Tenant-Slug')
        or request.GET.get('school')
        or ''
    ).strip().lower()


def resolve_school_from_request(request):
    """
    Resolve active tenant School securely:
      1. Authenticated non-platform user bound to a school is ALWAYS locked to user.school
         (prevents X-School-Slug / ?school= spoofing and suspension bypass).
      2. Explicit X-School-Slug / X-Tenant-Slug header or ?school=<slug> query param.
         If supplied and unknown, returns None (fail closed, no silent fallback).
      3. Custom domain or subdomain of Host header.
      4. Default first active/trial school ONLY when no explicit slug/host was requested
         (supports pre-login localhost browsing).
    """
    user = getattr(request, 'user', None)
    is_auth = bool(user and getattr(user, 'is_authenticated', False))
    is_platform = is_auth and (getattr(user, 'is_platform_admin', False) or getattr(user, 'is_superuser', False))

    if is_auth and not is_platform and getattr(user, 'school_id', None):
        return School.objects.select_related('branding', 'settings').filter(id=user.school_id).first()

    slug = get_explicit_tenant_slug(request)
    if slug:
        return School.objects.select_related('branding', 'settings').filter(slug=slug).first()

    host = (request.get_host() or '').split(':')[0].lower()
    if host and host not in LOCAL_HOSTS:
        by_domain = School.objects.select_related('branding', 'settings').filter(custom_domain__iexact=host).first()
        if by_domain:
            return by_domain
        parts = host.split('.')
        if len(parts) >= 3 and parts[0] not in {'www', 'api', 'superadmin', 'admin'}:
            by_sub = School.objects.select_related('branding', 'settings').filter(slug=parts[0]).first()
            if by_sub:
                return by_sub
        # Unrecognized non-local domain: do not silently leak another school
        return None

    return (
        School.objects.select_related('branding', 'settings')
        .filter(status__in=['active', 'trial'])
        .order_by('created_at')
        .first()
    )


class TenantMiddleware:
    """
    Attaches `request.tenant` (School instance) to every incoming request
    and blocks tenant API traffic if the resolved school is suspended.
    """

    EXEMPT_PREFIXES = ('/api/platform/', '/admin/', '/api/auth/health', '/static/', '/media/')

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        path = request.path or ''
        try:
            school = resolve_school_from_request(request)
        except Exception:
            logger.exception('Tenant resolution failed for path=%s', path)
            school = None

        request.tenant = school

        if (
            school
            and school.status == 'suspended'
            and not any(path.startswith(prefix) for prefix in self.EXEMPT_PREFIXES)
        ):
            user = getattr(request, 'user', None)
            if not (user and getattr(user, 'is_authenticated', False) and (getattr(user, 'is_platform_admin', False) or user.is_superuser)):
                return JsonResponse(
                    {
                        'error': 'School portal suspended',
                        'detail': f'{school.name} is currently suspended. Please contact Skulify support.',
                        'school_slug': school.slug,
                    },
                    status=403,
                )

        return self.get_response(request)


SENSITIVE_KEYS = {'password', 'old_password', 'new_password', 'confirm_password', 'token', 'refresh', 'access', 'secret'}


def _extract_module(path: str) -> str:
    parts = [p for p in (path or '').strip('/').split('/') if p]
    if len(parts) >= 2 and parts[0] == 'api':
        seg = parts[1].lower()
        if seg in {'auth', 'students', 'teachers', 'parents', 'tickets', 'notifications'}:
            return 'accounts'
        if seg in {'academics', 'reports'}:
            return 'academics'
        if seg in {'attendance'}:
            return 'attendance'
        if seg in {'finance', 'payroll', 'fees'}:
            return 'finance'
        if seg in {'platform', 'tenant', 'tenants'}:
            return 'tenants'
        return seg[:32]
    return 'general'


def _derive_action(method: str, path: str) -> str:
    lower = (path or '').lower()
    if '/login' in lower:
        return 'LOGIN'
    if '/logout' in lower:
        return 'LOGOUT'
    if '/approve' in lower:
        return 'APPROVE'
    if '/deny' in lower or '/reject' in lower:
        return 'DENY'
    if '/set_current' in lower or '/activate' in lower:
        return 'ACTIVATE'
    if '/reopen' in lower:
        return 'REOPEN'
    if '/lock' in lower:
        return 'LOCK'
    return {
        'POST': 'CREATE',
        'PUT': 'UPDATE',
        'PATCH': 'UPDATE',
        'DELETE': 'DELETE',
    }.get(method.upper(), method.upper()[:16])


def _get_client_ip(request) -> str:
    xff = request.META.get('HTTP_X_FORWARDED_FOR')
    if xff:
        return xff.split(',')[0].strip()[:64]
    return (request.META.get('REMOTE_ADDR') or '')[:64]


class AuditLogMiddleware:
    """
    Captures timestamped audit logs for every mutation (POST/PUT/PATCH/DELETE)
    across all API endpoints and dashboards, feeding Super Admin's Audit Logs view.
    """

    TRACKED_METHODS = {'POST', 'PUT', 'PATCH', 'DELETE'}
    SKIP_PREFIXES = ('/api/auth/token/refresh', '/api/auth/refresh', '/api/platform/auth/refresh', '/static/', '/media/')

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        path = request.path or ''
        method = (request.method or 'GET').upper()

        if method not in self.TRACKED_METHODS or not path.startswith('/api/') or any(path.startswith(p) for p in self.SKIP_PREFIXES):
            return self.get_response(request)

        start = time.monotonic()
        response = self.get_response(request)
        duration_ms = int((time.monotonic() - start) * 1000)

        try:
            user = getattr(request, 'user', None)
            is_auth = bool(user and getattr(user, 'is_authenticated', False))
            # Skip unauthenticated failed probes except login/enrollment
            if not is_auth and '/login' not in path and '/enrollment' not in path:
                return response

            actor = user if is_auth else None
            actor_role = 'platform_admin' if (actor and (getattr(actor, 'is_platform_admin', False) or actor.is_superuser)) else (getattr(actor, 'role', None) or 'anonymous')
            actor_name = getattr(actor, 'full_name', '') if actor else ''
            actor_email = getattr(actor, 'email', '') if actor else ''
            school = getattr(actor, 'school', None) or getattr(request, 'tenant', None)

            action = _derive_action(method, path)
            module = _extract_module(path)
            summary = f'{action} {path}'[:255]

            extra_meta = getattr(request, '_audit_metadata', None)
            metadata = {
                'query': dict(request.GET.items()) if request.GET else {},
            }
            if isinstance(extra_meta, dict):
                metadata.update(extra_meta)

            ActivityAuditLog.objects.create(
                school=school,
                actor=actor,
                actor_name=actor_name[:160],
                actor_email=actor_email[:160],
                actor_role=str(actor_role)[:40],
                action=action,
                method=method[:10],
                module=module,
                path=path[:255],
                status_code=getattr(response, 'status_code', 200),
                duration_ms=duration_ms,
                ip_address=_get_client_ip(request),
                summary=summary,
                metadata=metadata,
            )
        except Exception:
            # Never break primary API responses due to audit logging errors
            logger.exception('Audit logging failed for %s %s', method, path)

        return response
