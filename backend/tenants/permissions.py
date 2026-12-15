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
