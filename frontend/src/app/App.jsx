import { ConsultantOrdersPage } from "../features/orders/pages/ConsultantOrdersPage";
import { ConsultantNoResponsePage } from "../features/orders/pages/ConsultantNoResponsePage";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { AccountPage } from "../features/account/pages/AccountPage";
import { AdminPage } from "../features/admin/pages/AdminPage";
import { AuthProvider } from "../features/auth/AuthContext";
import { AuthPage } from "../features/auth/pages/AuthPage";
import { HomePage } from "../features/home/pages/HomePage";
import { MyOffersPage } from "../features/offers/pages/MyOffersPage";
import { OpenOrdersPage } from "../features/offers/pages/OpenOrdersPage";
import { NewOrderPage } from "../features/orders/pages/NewOrderPage";
import { OrderDetailPage } from "../features/orders/pages/OrderDetailPage";
import { OrdersListPage } from "../features/orders/pages/OrdersListPage";
import { ConsultantPhoneOrdersPage } from "../features/orders/pages/ConsultantPhoneOrdersPage";
import { ConsultantVerificationPage } from "../features/verification/ConsultantVerificationPage";
import { VerificationPage } from "../features/verification/VerificationPage";
import { VisitPage } from "../features/visits/pages/VisitPage";
import { AppLayout } from "../layouts/AppLayout";
import {
    AdminRoute,
    ConsultantRoute,
    ContractorRoute,
    GuestRoute,
    ProtectedRoute
} from "./RouteGuards";
import "./App.css";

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
                    <Route path="/account" element={<AccountPage />} />
                    <Route element={<ContractorRoute />}>
                        <Route path="/offers/open" element={<OpenOrdersPage />} />
                        <Route path="/offers/my" element={<MyOffersPage />} />
                    </Route>
                    {/* Wizytę widzi i zleceniodawca, i wykonawca - bez ContractorRoute */}
                    <Route path="/visits/:id" element={<VisitPage />} />
                    <Route path="/verification" element={<VerificationPage />} />
                    <Route
                        path="/consultant/verification"
                        element={<ConsultantVerificationPage />}
                    />
                    <Route element={<ConsultantRoute />}>
                        <Route path="/consultant/orders" element={<ConsultantOrdersPage />} />
                        <Route path="/consultant/orders/:id" element={<ConsultantOrdersPage />} />
                        <Route
                            path="/consultant/no-response"
                            element={<ConsultantNoResponsePage />}
                        />
                        <Route
                            path="/consultant/phone-orders"
                            element={<ConsultantPhoneOrdersPage />}
                        />
                        <Route path="/consultant/phone-orders/:id" element={<OrderDetailPage />} />
                    </Route>
                    <Route element={<AdminRoute />}>
                        <Route path="/admin" element={<AdminPage />} />
                    </Route>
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
