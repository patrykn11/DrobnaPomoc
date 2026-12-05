import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { AuthProvider } from "../features/auth/AuthContext";
import { AuthPage } from "../features/auth/pages/AuthPage";
import { HomePage } from "../features/home/pages/HomePage";
import { MyOffersPage } from "../features/offers/pages/MyOffersPage";
import { OpenOrdersPage } from "../features/offers/pages/OpenOrdersPage";
import { NewOrderPage } from "../features/orders/pages/NewOrderPage";
import { OrderDetailPage } from "../features/orders/pages/OrderDetailPage";
import { OrdersListPage } from "../features/orders/pages/OrdersListPage";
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
                    <Route path="/orders" element={<OrdersListPage />} />
                    <Route path="/orders/new" element={<NewOrderPage />} />
                    <Route path="/orders/:id" element={<OrderDetailPage />} />
                    {/* TODO: trasy /offers tylko dla zweryfikowanych wykonawców (feat/roles) */}
                    <Route path="/offers/open" element={<OpenOrdersPage />} />
                    <Route path="/offers/my" element={<MyOffersPage />} />
                    <Route
                        path="/visits/:id"
                        element={<PlaceholderPage title="Szczegóły wizyty" />}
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
