from rest_framework import permissions



class IsAdminOrReadOnly(permissions.BasePermission):
    """
    Custom permission to allow only admin to edit
    """

    def has_permission(self, request, view):
        if not (request.user and request.user.is_authenticated):
            return False
        if request.method in permissions.SAFE_METHODS:
            return True
        return getattr(request.user, 'role', None) == 'admin' or request.user.is_staff


class IsAdmin(permissions.BasePermission):
    """
    Custom permission to allow only admin users.
    """

    def has_permission(self, request, view):
        return bool(
            request.user and
            request.user.is_authenticated and
            (getattr(request.user, 'role', None) == 'admin' or request.user.is_staff)
        )


class IsTeacherOrAdminWrite(permissions.BasePermission):
    """
    Authenticated users can read (filtered per role in get_queryset).
    Only teachers or admins can create, update, or delete.
    """

    def has_permission(self, request, view):
        if not (request.user and request.user.is_authenticated):
            return False
        if request.method in permissions.SAFE_METHODS:
            return True
        return getattr(request.user, 'role', None) in ('admin', 'teacher') or request.user.is_staff