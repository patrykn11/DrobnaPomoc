import { Navigate, Outlet, useLocation } from "react-router";
import { isAdmin, isConsultant, isContractor } from "../features/auth/roles";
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

// Używać wewnątrz ProtectedRoute - wtedy użytkownik jest już wczytany.
// Niezweryfikowany użytkownik trafia do formularza zgłoszenia wykonawcy.
export function ContractorRoute() {
    const { user } = useAuth();

    if (!isContractor(user)) {
        return <Navigate to="/verification" replace />;
    }

    return <Outlet />;
}

// Używać wewnątrz ProtectedRoute - dostęp tylko dla konsultantów.
export function ConsultantRoute() {
    const { user } = useAuth();

    if (!isConsultant(user)) {
        return <Navigate to="/" replace />;
    }

    return <Outlet />;
}

// Używać wewnątrz ProtectedRoute - dostęp tylko dla administratorów.
export function AdminRoute() {
    const { user } = useAuth();

    if (!isAdmin(user)) {
        return <Navigate to="/" replace />;
    }

    return <Outlet />;
}
