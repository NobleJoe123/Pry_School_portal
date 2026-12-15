import { type ReactNode } from 'react';
import { useAuth } from '../context/AuthContext';

export function usePermission() {
    const { user } = useAuth();
    const permissions: string[] = Array.isArray((user as any)?.permissions)
        ? (user as any).permissions
        : [];

    const hasPermission = (code: string): boolean => {
        if (!user) return false;
        if ((user as any).is_platform_admin || (user as any).is_superuser) return true;
        if (permissions.length > 0) return permissions.includes(code);
        return user.role === 'admin';
    };

    const hasAnyPermission = (codes: string[]): boolean => codes.some(hasPermission);

    return {
        permissions,
        roleName: (user as any)?.school_role_name || user?.role || '',
        hasPermission,
        hasAnyPermission,
    };
}

export function PermissionGate({
    permission,
    fallback = null,
    children,
}: {
    permission: string | string[];
    fallback?: ReactNode;
    children: ReactNode;
}) {
    const { hasPermission, hasAnyPermission } = usePermission();
    const allowed = Array.isArray(permission)
        ? hasAnyPermission(permission)
        : hasPermission(permission);
    return allowed ? <>{children}</> : <>{fallback}</>;
}
