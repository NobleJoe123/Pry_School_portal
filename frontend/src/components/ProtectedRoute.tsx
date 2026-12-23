import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

// Types

interface ProtectedRouteProps { allowedRoles?: string[]; }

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

function UnauthorizedPage() {
    return (
        <div className="min-h-screen flex items-center justify-center bg-background">
            <div className="text-center">
                <p className="text-6xl font-black text-slate-700 mb-4">403</p>
                <p className="text-foreground font-semibold text-xl mb-2">Access Denied</p>
                <p className="text-muted-foreground text-sm mb-6">You do not have permission to access this page.</p>
                <a href="/login" className="text-amber-400 text-sm hover:text-amber-300 transition-colors"> Back to Login </a>
            </div>
        </div>
    );
}

// Protected Route Component

export default function ProtectedRoute({ allowedRoles}: ProtectedRouteProps) {
    const { isAuthenticated, isLoading, user } = useAuth();
    const location = useLocation();

    if(isLoading) return <LoadingScreen />;

    if(!isAuthenticated) {
        return <Navigate to="/login" state={{ from: location}} replace />;
    }

    if (allowedRoles && user && !allowedRoles.includes(user.role)) {
        return <UnauthorizedPage />;

    }

    return <Outlet />;
}









