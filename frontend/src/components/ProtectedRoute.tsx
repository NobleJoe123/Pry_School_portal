import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { usePermission } from '../hooks/usePermission';

// Types

interface ProtectedRouteProps {
    allowedRoles?: string[];
    requiredPermission?: string | string[];
}

//Spinner

function LoadingScreen() {
    return (
        <div className="min-h-screen flex items-center justify-center bg-background">
            <div className="flex flex-col items-center gap-4">
                <div className="premium-spinner" />
                <p className="text-muted-foreground text-sm font-semibold tracking-wide animate-pulse">
                    Loading Portal...
                </p>
            </div>
        </div>
    );
}

// Unauthorized Page {403}

function UnauthorizedPage({ isAuthenticated }: { isAuthenticated: boolean }) {
    return (
        <div className="min-h-screen flex items-center justify-center bg-background">
            <div className="text-center">
                <p className="text-6xl font-black text-slate-700 mb-4">403</p>
                <p className="text-foreground font-semibold text-xl mb-2">Access Denied</p>
                <p className="text-muted-foreground text-sm mb-6">
                    You do not have permission to access this page.
                </p>
                <Link
                    to={isAuthenticated ? '/dashboard' : '/login'}
                    className="text-amber-400 text-sm hover:text-amber-300 transition-colors"
                >
                    {isAuthenticated ? 'Back to Dashboard' : 'Back to Login'}
                </Link>
            </div>
        </div>
    );
}

// Protected Route Component

export default function ProtectedRoute({ allowedRoles, requiredPermission }: ProtectedRouteProps) {
    const { isAuthenticated, isLoading, user } = useAuth();
    const { hasPermission, hasAnyPermission } = usePermission();
    const location = useLocation();

    if (isLoading) return <LoadingScreen />;

    if (!isAuthenticated || !user) {
        return <Navigate to="/login" state={{ from: location }} replace />;
    }

    if (allowedRoles && !allowedRoles.includes(user.role)) {
        return <UnauthorizedPage isAuthenticated={true} />;
    }

    if (requiredPermission) {
        const permitted = Array.isArray(requiredPermission)
            ? hasAnyPermission(requiredPermission)
            : hasPermission(requiredPermission);
        if (!permitted) {
            return <UnauthorizedPage isAuthenticated={true} />;
        }
    }

    return <Outlet />;
}









