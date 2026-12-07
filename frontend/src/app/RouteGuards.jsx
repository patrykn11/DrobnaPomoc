import { Navigate, Outlet, useLocation } from "react-router";
import { useAuth } from "../features/auth/useAuth";

function Loader() {
    return (
        <div className="app-loader" role="status">
            Ładowanie...
        </div>
    );
}

export function ProtectedRoute() {
    const { isAuthenticated, isLoading } = useAuth();
    const location = useLocation();

    if (isLoading) {
        return <Loader />;
    }

    if (!isAuthenticated) {
        return <Navigate to="/login" replace state={{ from: location }} />;
    }

    return <Outlet />;
}

export function GuestRoute() {
    const { isAuthenticated, isLoading } = useAuth();
    const location = useLocation();

    if (isLoading) {
        return <Loader />;
    }

    if (isAuthenticated) {
        const from = location.state?.from;
        const target = from ? `${from.pathname}${from.search || ""}` : "/";
        return <Navigate to={target} replace />;
    }

    return <Outlet />;
}
