from django.core.exceptions import FieldDoesNotExist
from django.db.models import Q


class TenantScopedViewSetMixin:
    """
    Scopes DRF ViewSet querysets and object creation to the active school tenant.

    - Users bound to a school (`user.school_id` is set) are strictly isolated to
      `{tenant_field: user.school}` even if they spoof `X-School-Slug`.
    - Platform Super Admins (`is_platform_admin` / `is_superuser`) can scope
      via `X-School-Slug` / `request.tenant`.
    - Legacy/test users with `school_id=None` and no explicit header see their
      default school plus unscoped rows (`school__isnull=True`).
    """

    tenant_field = 'school'

    def get_active_school(self):
        user = getattr(self.request, 'user', None)
        if user and getattr(user, 'is_authenticated', False):
            if getattr(user, 'school_id', None) and not (getattr(user, 'is_platform_admin', False) or user.is_superuser):
                return user.school
        return getattr(self.request, 'tenant', None)

    def _model_has_direct_school_field(self, model):
        try:
            model._meta.get_field('school')
            return True
        except FieldDoesNotExist:
            return False

    def filter_queryset_by_tenant(self, qs):
        school = self.get_active_school()
        if not school:
            return qs
        field = self.tenant_field
        if field == 'school' and not self._model_has_direct_school_field(qs.model):
            return qs

        user = getattr(self.request, 'user', None)
        explicit_header = bool(
            self.request.headers.get('X-School-Slug')
            or self.request.headers.get('X-Tenant-Slug')
            or self.request.GET.get('school')
        )
        if (user and getattr(user, 'school_id', None)) or explicit_header:
            return qs.filter(**{field: school})

        return qs.filter(Q(**{field: school}) | Q(**{f'{field}__isnull': True}))

    def get_queryset(self):
        qs = super().get_queryset()
        return self.filter_queryset_by_tenant(qs)

    def perform_create(self, serializer):
        school = self.get_active_school()
        model = getattr(getattr(serializer, 'Meta', None), 'model', None)
        if school and model and self._model_has_direct_school_field(model):
            serializer.save(school=school)
        else:
            serializer.save()

