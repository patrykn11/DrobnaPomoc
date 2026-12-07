import { useEffect, useState } from "react";
import { Link } from "react-router";
import { getErrorMessage } from "../../../shared/api/errors";
import "../../../shared/components/Form.css";
import OrdersApi from "../api/ordersApi";
import { OrderListItem } from "../components/OrderListItem";
import { isClosedOrder } from "../constants/orderStatus";
import "./OrdersListPage.css";

const FILTERS = [
    { id: "all", label: "Wszystkie" },
    { id: "active", label: "Aktywne" },
    { id: "closed", label: "Zakończone" }
];

export function OrdersListPage() {
    const [orders, setOrders] = useState(null);
    const [error, setError] = useState("");
    const [filter, setFilter] = useState("all");
    const [loadAttempt, setLoadAttempt] = useState(0);

    useEffect(() => {
        let active = true;

        OrdersApi.getMyOrders()
            .then((data) => {
                if (active) {
                    setOrders(data);
                    setError("");
                }
            })
            .catch((requestError) => {
                if (active) {
                    setError(getErrorMessage(requestError, "Nie udało się pobrać listy zleceń."));
                }
            });

        return () => {
            active = false;
        };
    }, [loadAttempt]);

    function handleRetry() {
        setError("");
        setOrders(null);
        setLoadAttempt((attempt) => attempt + 1);
    }

    function renderContent() {
        if (error) {
            return (
                <div className="orders-box">
                    <div className="form-alert" role="alert">
                        {error}
                    </div>
                    <div className="form-actions">
                        <button type="button" className="btn btn--primary" onClick={handleRetry}>
                            Spróbuj ponownie
                        </button>
                    </div>
                </div>
            );
        }

        if (orders === null) {
            return (
                <div className="orders-box">
                    <p role="status">Ładowanie zleceń...</p>
                </div>
            );
        }

        if (orders.length === 0) {
            return (
                <div className="orders-box">
                    <p>
                        Nie masz jeszcze żadnych zleceń. Gdy złożysz zlecenie, wykonawcy z Twojej
                        okolicy prześlą oferty.
                    </p>
                    <div className="form-actions">
                        <Link to="/orders/new" className="btn btn--primary">
                            Złóż pierwsze zlecenie
                        </Link>
                    </div>
                </div>
            );
        }

        const activeOrders = orders.filter((order) => !isClosedOrder(order.status));
        const closedOrders = orders.filter((order) => isClosedOrder(order.status));
        const counts = {
            all: orders.length,
            active: activeOrders.length,
            closed: closedOrders.length
        };
        const visibleOrders =
            filter === "active" ? activeOrders : filter === "closed" ? closedOrders : orders;

        return (
            <>
                <div className="orders-filters" role="group" aria-label="Filtruj zlecenia">
                    {FILTERS.map((item) => {
                        const selected = filter === item.id;
                        return (
                            <button
                                key={item.id}
                                type="button"
                                className={`orders-filter ${selected ? "orders-filter--active" : ""}`}
                                aria-pressed={selected}
                                onClick={() => setFilter(item.id)}
                            >
                                {item.label} ({counts[item.id]})
                            </button>
                        );
                    })}
                </div>

                {visibleOrders.length === 0 ? (
                    <div className="orders-box">
                        <p>Brak zleceń w tej grupie.</p>
                        <div className="form-actions">
                            <button
                                type="button"
                                className="btn btn--secondary"
                                onClick={() => setFilter("all")}
                            >
                                Pokaż wszystkie
                            </button>
                        </div>
                    </div>
                ) : (
                    <ul className="orders-list">
                        {visibleOrders.map((order) => (
                            <li key={order.id}>
                                <OrderListItem order={order} />
                            </li>
                        ))}
                    </ul>
                )}
            </>
        );
    }

    return (
        <section className="orders-page">
            <header className="orders-page__header">
                <h1>Moje zlecenia</h1>
                <Link to="/orders/new" className="btn btn--primary">
                    Złóż nowe zlecenie
                </Link>
            </header>

            {renderContent()}
        </section>
    );
}
