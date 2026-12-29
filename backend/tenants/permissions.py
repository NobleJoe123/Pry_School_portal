from rest_framework import permissions


class IsPlatformAdmin(permissions.BasePermission):
    """Allows access strictly to Skulify Platform Super Admins."""

    message = 'Platform Super Admin privileges are required.'

    def has_permission(self, request, view):
        user = getattr(request, 'user', None)
        return bool(
            user
            and user.is_authenticated
            and (getattr(user, 'is_platform_admin', False) or user.is_superuser)
        )


class HasSchoolPermission(permissions.BasePermission):
    """
    Dynamic RBAC permission checker.
    Views can specify `required_permission = 'finance.confirm_payment'`
    or `required_permissions_by_action = {'create': 'students.manage', ...}`.
    """

    def has_permission(self, request, view):
        user = getattr(request, 'user', None)
        if not (user and user.is_authenticated):
            return False

        if getattr(user, 'is_platform_admin', False) or user.is_superuser:
            return True

        action = getattr(view, 'action', None)
        action_map = getattr(view, 'required_permissions_by_action', None) or {}
        perm_code = action_map.get(action) or getattr(view, 'required_permission', None)
        if not perm_code:
            return True

        if hasattr(user, 'has_school_permission'):
            return user.has_school_permission(perm_code)
        return getattr(user, 'role', None) == 'admin' or user.is_staff


class HasSchoolPermissionOrReadOnly(permissions.BasePermission):
    """
    Authenticated users may perform SAFE_METHODS (GET, HEAD, OPTIONS).
    All mutating requests require the view's `required_permissions_by_action[action]`,
    `write_permission`, or `required_permission` via dynamic SchoolRole RBAC.
    """

    allow_anonymous_read = False

    def has_permission(self, request, view):
        user = getattr(request, 'user', None)
        is_auth = bool(user and user.is_authenticated)

        if request.method in permissions.SAFE_METHODS:
            return True if self.allow_anonymous_read else is_auth

        if not is_auth:
            return False

        if getattr(user, 'is_platform_admin', False) or user.is_superuser:
            return True

        action = getattr(view, 'action', None)
        action_map = getattr(view, 'required_permissions_by_action', None) or {}
        perm_code = (
            action_map.get(action)
            or getattr(view, 'write_permission', None)
            or getattr(view, 'required_permission', None)
        )
        if not perm_code:
            return getattr(user, 'role', None) == 'admin' or user.is_staff

        if hasattr(user, 'has_school_permission'):
            return user.has_school_permission(perm_code)
        return getattr(user, 'role', None) == 'admin' or user.is_staff


class HasSchoolPermissionOrReadOnlyAllowAny(HasSchoolPermissionOrReadOnly):
    """
    Allows public read-only access (for public enrollment/landing views),
    while enforcing dynamic SchoolRole RBAC on all mutating requests.
    """

    allow_anonymous_read = True
