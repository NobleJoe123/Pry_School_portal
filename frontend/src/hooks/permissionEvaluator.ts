export interface PermissionAwareUser {
    role?: string;
    permissions?: string[] | null;
    is_platform_admin?: boolean;
    is_superuser?: boolean;
    school_role_name?: string;
}

/**
 * Pure, fail-closed permission evaluator.
 * - Platform admins and superusers have all permissions.
 * - All other users MUST have the explicit permission code in `user.permissions`.
 * - Empty or missing `user.permissions` ALWAYS fails closed (`false`).
 */
export function evaluatePermission(user: PermissionAwareUser | null | undefined, code: string): boolean {
    if (!user || !code) return false;
    if (user.is_platform_admin || user.is_superuser) return true;
    if (!Array.isArray(user.permissions)) return false;
    return user.permissions.includes(code);
}

export function evaluateAnyPermission(user: PermissionAwareUser | null | undefined, codes: string[]): boolean {
    if (!Array.isArray(codes) || codes.length === 0) return false;
    return codes.some((c) => evaluatePermission(user, c));
}
