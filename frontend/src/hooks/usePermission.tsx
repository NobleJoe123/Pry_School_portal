import { type ReactNode } from 'react';
import { useAuth } from '../context/AuthContext';
import {
    evaluatePermission,
    evaluateAnyPermission,
    type PermissionAwareUser,
} from './permissionEvaluator';

export { evaluatePermission, evaluateAnyPermission, type PermissionAwareUser };

export function usePermission() {
    const { user } = useAuth();
    const typedUser = user as PermissionAwareUser | null;
    const permissions: string[] = Array.isArray(typedUser?.permissions)
        ? typedUser.permissions
        : [];

    const hasPermission = (code: string): boolean => evaluatePermission(typedUser, code);
    const hasAnyPermission = (codes: string[]): boolean => evaluateAnyPermission(typedUser, codes);

    return {
        permissions,
        roleName: typedUser?.school_role_name || typedUser?.role || '',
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
