import { Link } from "react-router";
import { LoginForm } from "../components/LoginForm";
import { RegisterForm } from "../components/RegisterForm";
import "./AuthPage.css";

export function AuthPage({ mode = "login" }) {
    const isLogin = mode === "login";

    return (
        <main className="auth-page">
            <section className="auth-card">
                <div className="auth-tabs">
                    <Link
                        to="/login"
                        className={isLogin ? "auth-tab auth-tab--active" : "auth-tab"}
                    >
                        Logowanie
                    </Link>

                    <Link
                        to="/register"
                        className={!isLogin ? "auth-tab auth-tab--active" : "auth-tab"}
                    >
                        Rejestracja
                    </Link>
                </div>

                <h1>{isLogin ? "Zaloguj się" : "Utwórz konto"}</h1>

                {isLogin ? <LoginForm /> : <RegisterForm />}
            </section>
        </main>
    );
}
