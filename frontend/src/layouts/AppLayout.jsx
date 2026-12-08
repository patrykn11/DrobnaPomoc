import { useState } from "react";
import { Link, Outlet, useLocation } from "react-router";
import { isConsultant, isContractor } from "../features/auth/roles";
import { useAuth } from "../features/auth/useAuth";
import { Brand } from "../shared/components/Brand";
import { Icon } from "../shared/components/Icons";
import "./AppLayout.css";

const menuItems = [
    { icon: "home", label: "Strona główna", to: "/" },
    { icon: "list", label: "Moje zlecenia", to: "/orders" },
    { icon: "plus", label: "Złóż zlecenie", to: "/orders/new" }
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
    const location = useLocation();
    const { pathname } = location;
    const [sidebarOpen, setSidebarOpen] = useState(false);

    const isPhoneOrderDetail =
        isConsultant(user) &&
        /^\/orders\/\d+\/?$/.test(pathname) &&
        location.state?.from === "/consultant/phone-orders";

    const navigationItems = [
        ...menuItems,
        // Zweryfikowany wykonawca widzi swoje zakładki, pozostali - formularz zgłoszenia
        ...(isContractor(user)
            ? contractorMenuItems
            : [{ icon: "user", label: "Zostań wykonawcą", to: "/verification" }]),
        ...(isConsultant(user)
            ? [
                  { icon: "phone", label: "Zlecenia telefoniczne", to: "/consultant/phone-orders" },
                  { icon: "list", label: "Weryfikacja zgłoszeń", to: "/consultant/verification" }
              ]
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
                            Konsultant: <strong>[numer infolinii]</strong>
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
                            const active = isPhoneOrderDetail
                                ? item.to === "/consultant/phone-orders"
                                : isMenuItemActive(pathname, item.to);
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
