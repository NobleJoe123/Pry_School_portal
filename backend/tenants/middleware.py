from django.http import JsonResponse
from tenants.models import School


LOCAL_HOSTS = {'localhost', '127.0.0.1', '0.0.0.0', 'backend', 'testserver'}


def resolve_school_from_request(request):
    """
    Resolve active tenant School from:
      1. X-School-Slug / X-Tenant-Slug header
      2. ?school=<slug> query param
      3. Custom domain or subdomain of Host header
      4. Authenticated user's assigned school
      5. Default first active school (e.g. 'anyi')
    """
    slug = (
        request.headers.get('X-School-Slug')
        or request.headers.get('X-Tenant-Slug')
        or request.GET.get('school')
        or ''
    ).strip().lower()

    if slug:
        school = School.objects.select_related('branding', 'settings').filter(slug=slug).first()
        if school:
            return school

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

    user = getattr(request, 'user', None)
    if user and getattr(user, 'is_authenticated', False) and getattr(user, 'school_id', None):
        user_school = School.objects.select_related('branding', 'settings').filter(id=user.school_id).first()
        if user_school:
            return user_school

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
