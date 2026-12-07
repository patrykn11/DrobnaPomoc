import { useState } from "react";
import { ConsultantVerificationPage } from "../features/verification/ConsultantVerificationPage";
import { VerificationPage } from "../features/verification/VerificationPage";
import { AuthProvider } from "../features/auth/AuthContext";
import { AuthPage } from "../features/auth/pages/AuthPage";
import { useAuth } from "../features/auth/useAuth";
import { HomePage } from "../features/home/pages/HomePage";
import { AppLayout } from "../layouts/AppLayout";
import "./App.css";

function AppContent() {
    const { isAuthenticated, isLoading } = useAuth();
    const [page, setPage] = useState("home");
    if (isLoading) {
        return (
            <div className="app-loader" role="status">
                Ładowanie...
            </div>
        );
    }
    return isAuthenticated ? (
        <AppLayout page={page} onNavigate={setPage}>
            {page === "verification" ? (
                <VerificationPage />
            ) : page === "consultant" ? (
                <ConsultantVerificationPage />
            ) : (
                <HomePage onVerification={() => setPage("verification")} />
            )}
        </AppLayout>
    ) : (
        <AuthPage />
    );
}

export default function App() {
    return (
        <AuthProvider>
            <AppContent />
        </AuthProvider>
    );
}
