import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { getErrorMessage } from "../../../shared/api/errors";
import "../../../shared/components/Form.css";
import OffersApi from "../api/offersApi";
import { OpenOrderCard } from "../components/OpenOrderCard";
import "./OffersPages.css";

export function OpenOrdersPage() {
    const [orders, setOrders] = useState(null);
    const [error, setError] = useState("");
    const [loadAttempt, setLoadAttempt] = useState(0);
    const [submittedOrder, setSubmittedOrder] = useState(null);
    const noticeRef = useRef(null);

    useEffect(() => {
        if (submittedOrder) {
            noticeRef.current?.focus();
        }
    }, [submittedOrder]);

    useEffect(() => {
        let active = true;

        OffersApi.getOpenOrders()
            .then((data) => {
                if (active) {
                    setOrders(data);
                    setError("");
                }
            })
            .catch((requestError) => {
                if (active) {
                    setError(
                        getErrorMessage(requestError, "Nie udało się pobrać otwartych zleceń.")
                    );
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

    function handleOfferSubmitted(order) {
        setOrders((current) => current.filter((item) => item.id !== order.id));
        setSubmittedOrder(order);
    }

    function renderNotice() {
        if (!submittedOrder) {
            return null;
        }
        return (
            <div className="offers-notice" role="status" tabIndex={-1} ref={noticeRef}>
                <p>
                    Oferta na zlecenie „{submittedOrder.category_name}” ({submittedOrder.city})
                    została wysłana. Zleceniodawca zobaczy ją na liście ofert.
                </p>
                <Link to="/offers/my" className="btn btn--secondary">
                    Zobacz moje oferty
                </Link>
            </div>
        );
    }

    function renderContent() {
        if (error) {
            return (
                <div className="offers-box">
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
                <div className="offers-box">
                    <p role="status">Ładowanie zleceń...</p>
                </div>
            );
        }

        if (orders.length === 0) {
            return (
                <div className="offers-box">
                    <p>
                        Nie ma teraz otwartych zleceń, na które możesz złożyć ofertę. Zajrzyj tu
                        później.
                    </p>
                </div>
            );
        }

        return (
            <ul className="offers-list">
                {orders.map((order) => (
                    <li key={order.id}>
                        <OpenOrderCard order={order} onOfferSubmitted={handleOfferSubmitted} />
                    </li>
                ))}
            </ul>
        );
    }

    return (
        <section className="offers-page">
            <header className="offers-page__header">
                <h1>Otwarte zlecenia</h1>
                <p className="offers-page__lead">
                    Zlecenia czekające na oferty. Pełny adres zobaczysz dopiero, gdy zleceniodawca
                    wybierze Twoją ofertę.
                </p>
            </header>

            {renderNotice()}
            {renderContent()}
        </section>
    );
}
