import { useState } from "react";
import { Link, Outlet, useLocation } from "react-router";
import { isAdmin, isConsultant, isContractor } from "../features/auth/roles";
import { useAuth } from "../features/auth/useAuth";
import { Brand } from "../shared/components/Brand";
import { Icon } from "../shared/components/Icons";
import { CONSULTANT_PHONE, CONSULTANT_PHONE_HREF } from "../shared/config/contact";
import "./AppLayout.css";

const menuItems = [
    { icon: "home", label: "Strona główna", to: "/" },
    { icon: "list", label: "Moje zlecenia", to: "/orders" },
    { icon: "plus", label: "Złóż zlecenie", to: "/orders/new" },
    { icon: "user", label: "Moje konto", to: "/account" }
];

const contractorMenuItems = [
    { icon: "search", label: "Otwarte zlecenia", to: "/offers/open" },
    { icon: "tag", label: "Moje oferty", to: "/offers/my" }
];

function isMenuItemActive(pathname, to) {
    if (to === "/") {
        return pathname === "/";
    }
    if (to === "/orders/new") {
        return pathname === "/orders/new";
    }
    if (to === "/orders") {
        return (
            pathname === "/orders" ||
            (pathname.startsWith("/orders/") && pathname !== "/orders/new")
        );
    }
    if (to === "/consultant/phone-orders") {
        return pathname === to || pathname.startsWith(`${to}/`);
    }
    return pathname === to;
}

function initials(user) {
    const firstLetter = user?.first_name?.[0] || "";
    const lastLetter = user?.last_name?.[0] || "";
    const nameInitials = `${firstLetter}${lastLetter}`.toUpperCase();

    return nameInitials || user?.username?.slice(0, 2).toUpperCase() || "U";
}

function displayName(user) {
    const fullName = [user?.first_name, user?.last_name].filter(Boolean).join(" ");

    return fullName || user?.username;
}

export function AppLayout({ children }) {
    const { user, logout } = useAuth();
    const { pathname } = useLocation();
    const [sidebarOpen, setSidebarOpen] = useState(false);

    const navigationItems = [
        ...menuItems,
        // Zweryfikowany wykonawca widzi swoje zakładki, pozostali - formularz zgłoszenia
        ...(isContractor(user)
            ? contractorMenuItems
            : [{ icon: "user", label: "Zostań wykonawcą", to: "/verification" }]),
        ...(isConsultant(user)
            ? [
                  { icon: "list", label: "Wszystkie zlecenia", to: "/consultant/orders" },
                  { icon: "phone", label: "Zlecenia telefoniczne", to: "/consultant/phone-orders" },
                  { icon: "phone", label: "Brak odpowiedzi", to: "/consultant/no-response" },
                  { icon: "list", label: "Weryfikacja zgłoszeń", to: "/consultant/verification" }
              ]
            : []),
        ...(isAdmin(user)
            ? [{ icon: "list", label: "Panel administratora", to: "/admin" }]
            : [])
    ];

    return (
        <div className="app-shell">
            <header className="topbar">
                <button
                    className="mobile-menu"
                    type="button"
                    onClick={() => setSidebarOpen(true)}
                    aria-label="Otwórz menu"
                >
                    <Icon name="menu" />
                </button>

                <Link to="/" className="brand-link" onClick={() => setSidebarOpen(false)}>
                    <Brand />
                </Link>

                <div className="topbar__actions">
                    <div className="helpline">
                        <Icon name="phone" />
                        <span>
                            Konsultant:{" "}
                            <a href={CONSULTANT_PHONE_HREF}>
                                <strong>{CONSULTANT_PHONE}</strong>
                            </a>
                        </span>
                    </div>

                    <div className="user-summary">
                        <span className="avatar">{initials(user)}</span>
                        <strong>{displayName(user)}</strong>
                    </div>

                    <button className="logout-button" type="button" onClick={logout}>
                        Wyloguj
                    </button>
                </div>
            </header>

            <div className="app-shell__body">
                {sidebarOpen && (
                    <button
                        className="sidebar-backdrop"
                        aria-label="Zamknij menu"
                        onClick={() => setSidebarOpen(false)}
                    />
                )}

                <aside className={`sidebar ${sidebarOpen ? "sidebar--open" : ""}`}>
                    <div className="sidebar__mobile-heading">
                        <Brand />
                        <button
                            type="button"
                            onClick={() => setSidebarOpen(false)}
                            aria-label="Zamknij menu"
                        >
                            <Icon name="close" />
                        </button>
                    </div>

                    <nav aria-label="Menu główne">
                        {navigationItems.map((item) => {
                            const active = isMenuItemActive(pathname, item.to);
                            return (
                                <Link
                                    key={item.to}
                                    to={item.to}
                                    className={`nav-item ${active ? "nav-item--active" : ""}`}
                                    aria-current={active ? "page" : undefined}
                                    onClick={() => setSidebarOpen(false)}
                                >
                                    <Icon name={item.icon} />
                                    <span>{item.label}</span>
                                </Link>
                            );
                        })}
                    </nav>

                    <button className="sidebar__logout" type="button" onClick={logout}>
                        Wyloguj
                    </button>
                </aside>

                <main className="page-canvas">{children ?? <Outlet />}</main>
            </div>
        </div>
    );
}
