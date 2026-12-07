import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { AuthProvider } from "../features/auth/AuthContext";
import { AuthPage } from "../features/auth/pages/AuthPage";
import { HomePage } from "../features/home/pages/HomePage";
import { ConsultantVerificationPage } from "../features/verification/ConsultantVerificationPage";
import { VerificationPage } from "../features/verification/VerificationPage";
import { AppLayout } from "../layouts/AppLayout";
import { GuestRoute, ProtectedRoute } from "./RouteGuards";
import "./App.css";

function PlaceholderPage({ title }) {
    return (
        <section style={{ padding: "32px" }}>
            <h1>{title}</h1>
            <p>Ten widok jest w przygotowaniu.</p>
        </section>
    );
}

export function AppRoutes() {
    return (
        <Routes>
            <Route element={<GuestRoute />}>
                <Route path="/login" element={<AuthPage mode="login" />} />
                <Route path="/register" element={<AuthPage mode="register" />} />
            </Route>

            <Route element={<ProtectedRoute />}>
                <Route element={<AppLayout />}>
                    <Route path="/" element={<HomePage />} />
                    <Route path="/orders" element={<PlaceholderPage title="Moje zlecenia" />} />
                    <Route path="/orders/new" element={<PlaceholderPage title="Złóż zlecenie" />} />
                    <Route
                        path="/orders/:id"
                        element={<PlaceholderPage title="Szczegóły zlecenia" />}
                    />
                    <Route path="/verification" element={<VerificationPage />} />
                    <Route
                        path="/consultant/verification"
                        element={<ConsultantVerificationPage />}
                    />
                </Route>
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
    );
}

export default function App() {
    return (
        <AuthProvider>
            <BrowserRouter>
                <AppRoutes />
            </BrowserRouter>
        </AuthProvider>
    );
}
