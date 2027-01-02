import { useState } from "react";
import { Navigate, Outlet, useLocation } from "react-router";
import { isAdmin, isConsultant, isContractor } from "../features/auth/roles";
import { useAuth } from "../features/auth/useAuth";
import api from "../shared/api/api";
import { getErrorMessage, getFieldErrors } from "../shared/api/errors";
import { FormField } from "../shared/components/FormField";
import "../shared/components/Form.css";
import { CONSULTANT_PHONE, CONSULTANT_PHONE_HREF } from "../shared/config/contact";

function Loader() {
    return (
        <div className="app-loader" role="status">
            Ładowanie...
        </div>
    );
}

function BlockedAccountScreen({ user, onLogout, onDeleted }) {
    const [showDelete, setShowDelete] = useState(false);
    const [password, setPassword] = useState("");
    const [errors, setErrors] = useState({});
    const [formError, setFormError] = useState("");
    const [deleting, setDeleting] = useState(false);

    async function handleDelete(event) {
        event.preventDefault();
        setDeleting(true);
        setErrors({});
        setFormError("");
        try {
            await api.delete("/accounts/me/", { data: { password } });
            onDeleted();
        } catch (err) {
            const fieldErrors = getFieldErrors(err);
            setErrors(fieldErrors);
            if (Object.keys(fieldErrors).length === 0) {
                setFormError(getErrorMessage(err, "Nie udało się usunąć konta."));
            }
        } finally {
            setDeleting(false);
        }
    }

    return (
        <main className="blocked-screen">
            <section className="blocked-card" role="alert">
                <h1>Konto zostało zablokowane</h1>
                <p>
                    Twoje konto zostało zablokowane przez administratora. Nie masz dostępu do
                    funkcji serwisu.
                </p>
                {user.blocked_reason && (
                    <p className="blocked-card__reason">
                        <strong>Powód blokady:</strong> {user.blocked_reason}
                    </p>
                )}
                <p>
                    W celu wyjaśnienia sprawy zadzwoń do konsultanta:{" "}
                    <a href={CONSULTANT_PHONE_HREF}>
                        <strong>{CONSULTANT_PHONE}</strong>
                    </a>
                </p>
                <div className="form-actions">
                    <button type="button" className="btn btn--primary" onClick={onLogout}>
                        Wyloguj się
                    </button>
                    {!showDelete && (
                        <button
                            type="button"
                            className="btn btn--secondary"
                            onClick={() => setShowDelete(true)}
                        >
                            Usuń konto
                        </button>
                    )}
                </div>
                {showDelete && (
                    <form onSubmit={handleDelete} noValidate>
                        {formError && <p className="form-alert">{formError}</p>}
                        <FormField
                            id="blocked-delete-password"
                            label="Podaj hasło, aby usunąć konto"
                            type="password"
                            autoComplete="current-password"
                            value={password}
                            onChange={(event) => setPassword(event.target.value)}
                            error={errors.password}
                        />
                        <div className="form-actions" style={{ marginTop: "12px" }}>
                            <button
                                type="submit"
                                className="btn btn--primary"
                                disabled={deleting}
                            >
                                {deleting ? "Usuwanie..." : "Potwierdź usunięcie konta"}
                            </button>
                        </div>
                    </form>
                )}
            </section>
        </main>
    );
}

export function ProtectedRoute() {
    const { isAuthenticated, isLoading, user, logout, endSession } = useAuth();
    const location = useLocation();

    if (isLoading) {
        return <Loader />;
    }

    if (!isAuthenticated) {
        return <Navigate to="/login" replace state={{ from: location }} />;
    }

    if (user?.is_blocked) {
        return (
            <BlockedAccountScreen
                user={user}
                onLogout={logout}
                onDeleted={endSession}
            />
        );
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
