import { useEffect, useState } from "react";
import { Link } from "react-router";
import api from "../../../shared/api/api";
import { getErrorMessage } from "../../../shared/api/errors";
import "./OrdersListPage.css";
import "./ConsultantOrdersPage.css";

const STEP_LABELS = {
    P1: "czy praca została wykonana (P1)",
    P2: "czy praca została wykonana prawidłowo (P2)"
};

function waitingFor(since) {
    const hours = Math.floor((Date.now() - new Date(since).getTime()) / 3_600_000);
    if (hours < 48) {
        return `${hours} godz.`;
    }
    return `${Math.floor(hours / 24)} dni`;
}

function ContactLine({ order }) {
    // Przy zleceniu telefonicznym created_by to konsultant, który je przyjął -
    // dzwonimy do osoby dzwoniącej (odbiorcy), nie do niego
    const isPhone = order.channel === "PHONE";
    const name = isPhone ? order.recipient_name : order.client_name;
    const phone = isPhone ? order.recipient_phone : order.client_phone;

    return (
        <p className="no-response__phone">
            {isPhone && "Zgłaszający telefonicznie: "}
            {name} {phone ? <a href={`tel:${phone}`}>{phone}</a> : "Brak numeru telefonu"}
        </p>
    );
}

/** Kolejka zleceń bez odpowiedzi na P1/P2 (WF-12, WU-30). */
export function ConsultantNoResponsePage() {
    const [orders, setOrders] = useState(null);
    const [error, setError] = useState("");
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let active = true;
        api.get("/consultant/no-response/")
            .then(({ data }) => {
                if (active) {
                    setOrders(data);
                    setError("");
                }
            })
            .catch((err) => {
                if (active) {
                    setError(getErrorMessage(err, "Nie udało się pobrać kolejki."));
                }
            });
        return () => {
            active = false;
        };
    }, [attempt]);

    return (
        <section className="orders-page consultant-orders">
            <h1>Brak odpowiedzi</h1>
            <p>
                Zleceniodawcy, którzy od ponad 2 dni nie potwierdzili wykonania pracy. Zadzwoń i
                zapisz próbę kontaktu w szczegółach zlecenia.
            </p>
            {error ? (
                <div role="alert">
                    {error}
                    <button
                        className="btn btn--secondary"
                        onClick={() => setAttempt((current) => current + 1)}
                    >
                        Spróbuj ponownie
                    </button>
                </div>
            ) : orders === null ? (
                <p role="status">Ładowanie kolejki...</p>
            ) : orders.length === 0 ? (
                <p>Wszyscy zleceniodawcy odpowiedzieli. Kolejka jest pusta.</p>
            ) : (
                <ul className="orders-list">
                    {orders.map((order) => (
                        <li className="orders-box no-response" key={order.id}>
                            <Link to={`/consultant/orders/${order.id}`}>
                                <strong>
                                    #{order.id} · {order.category_name} · {order.city}
                                </strong>
                            </Link>
                            <p>
                                Czeka od {waitingFor(order.waiting_since)} na odpowiedź:{" "}
                                {STEP_LABELS[order.awaiting_step]}
                            </p>
                            <ContactLine order={order} />
                            {order.channel !== "PHONE" && order.recipient_phone && (
                                <p>
                                    Odbiorca: {order.recipient_name}{" "}
                                    <a href={`tel:${order.recipient_phone}`}>
                                        {order.recipient_phone}
                                    </a>
                                </p>
                            )}
                            <p>
                                Próby kontaktu: {order.attempts_count}
                                {order.last_attempt_at &&
                                    ` · ostatnia ${new Date(order.last_attempt_at).toLocaleString("pl-PL")}`}
                            </p>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}
