import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useMatch, useParams } from "react-router";
import { getErrorMessage } from "../../../shared/api/errors";
import "../../../shared/components/Form.css";
import { isConsultant } from "../../auth/roles";
import { useAuth } from "../../auth/useAuth";
import OrdersApi from "../api/ordersApi";
import { OfferCard } from "../components/OfferCard";
import { OrderStatusBadge } from "../components/OrderStatusBadge";
import {
    canCancelOrder,
    formatOrderSchedule,
    OFFERABLE_ORDER_STATUSES,
    PAYMENT_METHOD_LABELS
} from "../constants/orderStatus";
import { VisitReviewCard } from "../../visits/components/VisitReviewCard";
import "./OrderDetailPage.css";

function getVisitBanner(order) {
    switch (order.status) {
        case "IN_PROGRESS":
            return {
                variant: "active",
                text: order.contractor_name
                    ? `Wykonawca (${order.contractor_name}) jest na miejscu — wizyta trwa.`
                    : "Wizyta trwa — wykonawca jest na miejscu.",
                cta: "Zobacz wizytę"
            };
        case "AWAITING_ACCEPTANCE":
            return {
                variant: "attention",
                text: "Wykonawca zakończył pracę. Potwierdź wykonanie pracy, aby zamknąć zlecenie.",
                cta: "Potwierdź wykonanie pracy"
            };
        case "COMPLETED":
            return {
                variant: "completed",
                text: "Zlecenie zostało zakończone.",
                cta: "Zobacz wizytę"
            };
        case "UNDER_CLARIFICATION":
            return {
                variant: "warning",
                text: "Zlecenie zostało przekazane konsultantowi do wyjaśnienia. Skontaktuje się z Tobą.",
                cta: "Zobacz wizytę"
            };
        case "COMPLAINT":
            return {
                variant: "danger",
                text: "Zgłoszono reklamację. Konsultant ją rozpatrzy i skontaktuje się z Tobą.",
                cta: "Zobacz wizytę"
            };
        default:
            return {
                variant: "default",
                text: order.contractor_name
                    ? `Wybrano wykonawcę: ${order.contractor_name}. Wizyta została zaplanowana.`
                    : "Oferta została zaakceptowana i wizyta została zaplanowana.",
                cta: "Przejdź do wizyty"
            };
    }
}

function formatAddress(order) {
    const building = order.apartment_number?.trim()
        ? `${order.building_number}/${order.apartment_number}`
        : order.building_number;
    return `${order.street} ${building}, ${order.postal_code} ${order.city}`;
}

// URL zdjęcia z backendu jest absolutny i zawiera host widziany przez proxy
// (w Dockerze http://backend:8000). Zostawiamy samą ścieżkę /media/..., którą proxuje Vite.
function mediaPath(url) {
    return new URL(url, window.location.origin).pathname;
}

// key={id} czyści cały stan przy przejściu do innego zlecenia
export function OrderDetailPage() {
    const { id } = useParams();
    return <OrderDetail key={id} id={id} />;
}

function OrderDetail({ id }) {
    const { user } = useAuth();
    const phoneOrderMatch = useMatch("/consultant/phone-orders/:id");

    const [order, setOrder] = useState(null);
    const [loadError, setLoadError] = useState("");
    const [notFound, setNotFound] = useState(false);
    const [loadAttempt, setLoadAttempt] = useState(0);

    const [offers, setOffers] = useState(null);
    const [offersError, setOffersError] = useState("");
    const [offersAttempt, setOffersAttempt] = useState(0);

    const [confirmingCancel, setConfirmingCancel] = useState(false);
    const [cancelling, setCancelling] = useState(false);
    const [actionError, setActionError] = useState("");

    const [confirmingOfferId, setConfirmingOfferId] = useState(null);
    const [paymentMethod, setPaymentMethod] = useState("CASH");
    const [accepting, setAccepting] = useState(false);
    const [acceptedVisitId, setAcceptedVisitId] = useState(null);

    const visitBannerRef = useRef(null);

    // Zlecenie z aplikacji prowadzi autor, a telefoniczne - każdy konsultant (UC-05)
    const canManage = Boolean(
        order &&
        user &&
        (order.channel === "PHONE" ? isConsultant(user) : order.created_by === user.id)
    );
    const backToPhoneOrders = Boolean(phoneOrderMatch);
    const backPath = backToPhoneOrders ? "/consultant/phone-orders" : "/orders";
    const backLabel = backToPhoneOrders ? "Wróć do zleceń telefonicznych" : "Wróć do moich zleceń";

    // Po akceptacji baner pojawia się na górze strony, a użytkownik jest przy ofertach
    useEffect(() => {
        if (acceptedVisitId) {
            visitBannerRef.current?.focus();
            visitBannerRef.current?.scrollIntoView?.({ behavior: "smooth", block: "center" });
        }
    }, [acceptedVisitId]);

    useEffect(() => {
        let active = true;

        OrdersApi.getOrder(id)
            .then((data) => {
                if (active) {
                    setOrder(data);
                    setLoadError("");
                    setNotFound(false);
                }
            })
            .catch((error) => {
                if (!active) {
                    return;
                }
                if (error.response?.status === 404) {
                    setNotFound(true);
                } else {
                    setLoadError(
                        getErrorMessage(error, "Nie udało się pobrać szczegółów zlecenia.")
                    );
                }
            });

        return () => {
            active = false;
        };
    }, [id, loadAttempt]);

    useEffect(() => {
        if (!canManage) {
            return undefined;
        }

        let active = true;

        OrdersApi.getOrderOffers(id)
            .then((data) => {
                if (active) {
                    setOffers(data);
                    setOffersError("");
                }
            })
            .catch((error) => {
                if (active) {
                    setOffersError(getErrorMessage(error, "Nie udało się pobrać listy ofert."));
                }
            });

        return () => {
            active = false;
        };
    }, [id, canManage, offersAttempt]);

    function handleRetryOrder() {
        setOrder(null);
        setLoadError("");
        setNotFound(false);
        setLoadAttempt((attempt) => attempt + 1);
    }

    function handleRetryOffers() {
        setOffers(null);
        setOffersError("");
        setOffersAttempt((attempt) => attempt + 1);
    }

    async function handleConfirmCancel() {
        setCancelling(true);
        setActionError("");

        try {
            const updatedOrder = await OrdersApi.cancelOrder(order.id);
            setOrder(updatedOrder);
            setConfirmingCancel(false);
            setConfirmingOfferId(null);
            setOffers((current) =>
                current
                    ? current.map((offer) =>
                          offer.status === "SUBMITTED" ? { ...offer, status: "REJECTED" } : offer
                      )
                    : current
            );
        } catch (error) {
            setActionError(getErrorMessage(error, "Nie udało się anulować zlecenia."));
        } finally {
            setCancelling(false);
        }
    }

    function handleStartAccept(offerId) {
        setActionError("");
        setConfirmingCancel(false);
        setPaymentMethod("CASH");
        setConfirmingOfferId(offerId);
    }

    async function handleConfirmAccept(offerId) {
        setAccepting(true);
        setActionError("");

        let result;
        try {
            result = await OrdersApi.acceptOffer(offerId, paymentMethod);
        } catch (error) {
            setActionError(getErrorMessage(error, "Nie udało się zaakceptować oferty."));
            setAccepting(false);
            return;
        }

        // Oferta jest już zaakceptowana - od razu pokazujemy wynik, a pełne dane
        // dociągamy w tle. Błąd odświeżenia nie może wyglądać jak błąd akceptacji.
        setAcceptedVisitId(result.visit_id);
        setConfirmingOfferId(null);
        setAccepting(false);
        setOrder((current) => ({ ...current, status: "ASSIGNED", payment_method: paymentMethod }));
        setOffers((current) =>
            current?.map((offer) => {
                if (offer.id === offerId) {
                    return { ...offer, status: "ACCEPTED", visit_id: result.visit_id };
                }
                return offer.status === "SUBMITTED" ? { ...offer, status: "REJECTED" } : offer;
            })
        );

        try {
            const [refreshedOrder, refreshedOffers] = await Promise.all([
                OrdersApi.getOrder(order.id),
                OrdersApi.getOrderOffers(order.id)
            ]);
            setOrder(refreshedOrder);
            setOffers(refreshedOffers);
        } catch {
            // Zostają dane ustawione lokalnie powyżej.
        }
    }

    if (order && isConsultant(user)) {
        if (order.channel === "PHONE" && !backToPhoneOrders) {
            return <Navigate to={`/consultant/phone-orders/${id}`} replace />;
        }
        if (order.channel === "WEB" && backToPhoneOrders) {
            return <Navigate to={`/orders/${id}`} replace />;
        }
    }

    if (notFound) {
        return (
            <section className="order-detail">
                <Link to={backPath} className="order-detail__back">
                    ← {backLabel}
                </Link>
                <div className="order-detail__card">
                    <h1>Nie znaleziono zlecenia</h1>
                    <p>To zlecenie nie istnieje lub nie masz do niego dostępu.</p>
                    <div className="form-actions">
                        <Link to={backPath} className="btn btn--primary">
                            {backLabel}
                        </Link>
                    </div>
                </div>
            </section>
        );
    }

    if (loadError) {
        return (
            <section className="order-detail">
                <Link to={backPath} className="order-detail__back">
                    ← {backLabel}
                </Link>
                <div className="order-detail__card">
                    <div className="form-alert" role="alert">
                        {loadError}
                    </div>
                    <div className="form-actions">
                        <button
                            type="button"
                            className="btn btn--primary"
                            onClick={handleRetryOrder}
                        >
                            Spróbuj ponownie
                        </button>
                    </div>
                </div>
            </section>
        );
    }

    if (!order) {
        return (
            <section className="order-detail">
                <Link to={backPath} className="order-detail__back">
                    ← {backLabel}
                </Link>
                <div className="order-detail__card">
                    <p role="status">Ładowanie szczegółów zlecenia...</p>
                </div>
            </section>
        );
    }

    const acceptedOffer = offers?.find((offer) => offer.status === "ACCEPTED");
    const visitId = acceptedVisitId ?? acceptedOffer?.visit_id ?? null;
    const visitBanner = visitId ? getVisitBanner(order) : null;
    const showCancelAction = canManage && canCancelOrder(order.status);
    const canAcceptOffers = canManage && OFFERABLE_ORDER_STATUSES.has(order.status);

    const detailRows = [
        ["Opis", order.description],
        ["Termin", formatOrderSchedule(order)],
        ["Adres", formatAddress(order)],
        order.recipient_name && ["Dla bliskiej osoby", order.recipient_name],
        order.recipient_phone && ["Telefon odbiorcy", order.recipient_phone],
        order.contractor_name && ["Wykonawca", order.contractor_name],
        order.payment_method && [
            "Sposób płatności",
            PAYMENT_METHOD_LABELS[order.payment_method] || order.payment_method
        ]
    ].filter(Boolean);

    return (
        <section className="order-detail">
            <Link to={backPath} className="order-detail__back">
                ← {backLabel}
            </Link>

            <header className="order-detail__header">
                <h1>{order.category_name}</h1>
                <OrderStatusBadge status={order.status} />
            </header>

            {visitBanner && (
                <div
                    className={`visit-banner visit-banner--${visitBanner.variant}`}
                    role="status"
                    aria-label="Status wizyty"
                    tabIndex={-1}
                    ref={visitBannerRef}
                >
                    <p>{visitBanner.text}</p>
                    <Link
                        to={`/visits/${visitId}`}
                        className={`btn ${visitBanner.variant === "completed" ? "btn--secondary" : "btn--primary"}`}
                    >
                        {visitBanner.cta}
                    </Link>
                </div>
            )}

            {/* Formularz oceny tylko po P2 = Tak; po reklamacji zamkniętej przez konsultanta nie */}
            {order.status === "COMPLETED" &&
                (order.review || (canManage && visitId && order.can_review)) && (
                    <VisitReviewCard
                        visitId={visitId}
                        review={order.review}
                        contractorName={order.contractor_name}
                        readOnly={!canManage}
                        onReviewed={(updatedVisit) =>
                            setOrder((current) => ({ ...current, review: updatedVisit.review }))
                        }
                    />
                )}

            {actionError && (
                <div className="form-alert" role="alert">
                    {actionError}
                </div>
            )}

            <div className="order-detail__card">
                <h2>Dane zlecenia</h2>

                <dl className="order-detail__list">
                    {detailRows.map(([label, value]) => (
                        <div key={label} className="order-detail__row">
                            <dt>{label}</dt>
                            <dd>{value}</dd>
                        </div>
                    ))}
                </dl>

                {order.photo && (
                    <div className="order-detail__photo">
                        <img src={mediaPath(order.photo)} alt="Zdjęcie dołączone do zlecenia" />
                        <a href={mediaPath(order.photo)} target="_blank" rel="noreferrer">
                            Otwórz zdjęcie w pełnym rozmiarze
                        </a>
                    </div>
                )}

                {showCancelAction && !confirmingCancel && (
                    <div className="order-detail__cancel-bar">
                        <button
                            type="button"
                            className="btn btn--danger"
                            onClick={() => {
                                setActionError("");
                                setConfirmingOfferId(null);
                                setConfirmingCancel(true);
                            }}
                        >
                            Anuluj zlecenie
                        </button>
                    </div>
                )}

                {showCancelAction && confirmingCancel && (
                    <div
                        className="confirm-panel confirm-panel--danger"
                        role="region"
                        aria-label="Potwierdzenie anulowania zlecenia"
                    >
                        <p className="confirm-panel__note">
                            Czy na pewno chcesz anulować to zlecenie? Otrzymane oferty zostaną
                            odrzucone.
                        </p>
                        <div className="form-actions">
                            <button
                                type="button"
                                className="btn btn--danger-solid"
                                onClick={handleConfirmCancel}
                                disabled={cancelling}
                            >
                                {cancelling ? "Anulowanie..." : "Tak, anuluj zlecenie"}
                            </button>
                            <button
                                type="button"
                                className="btn btn--secondary"
                                onClick={() => setConfirmingCancel(false)}
                                disabled={cancelling}
                            >
                                Nie, zostaw
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {canManage && (
                <section className="order-detail__offers" aria-labelledby="order-offers-heading">
                    <h2 id="order-offers-heading">Oferty wykonawców</h2>

                    {offersError ? (
                        <div className="order-detail__card">
                            <div className="form-alert" role="alert">
                                {offersError}
                            </div>
                            <div className="form-actions">
                                <button
                                    type="button"
                                    className="btn btn--primary"
                                    onClick={handleRetryOffers}
                                >
                                    Spróbuj ponownie
                                </button>
                            </div>
                        </div>
                    ) : offers === null ? (
                        <div className="order-detail__card">
                            <p role="status">Ładowanie ofert...</p>
                        </div>
                    ) : offers.length === 0 ? (
                        <div className="order-detail__card">
                            <p>
                                {order.status === "CANCELLED"
                                    ? "To zlecenie zostało anulowane i nie przyjmuje ofert."
                                    : "Nie ma jeszcze żadnych ofert. Gdy wykonawcy prześlą swoje propozycje, zobaczysz je tutaj."}
                            </p>
                        </div>
                    ) : (
                        <ul className="offers-list">
                            {offers.map((offer) => (
                                <li key={offer.id}>
                                    <OfferCard
                                        offer={offer}
                                        canAccept={canAcceptOffers}
                                        isConfirming={confirmingOfferId === offer.id}
                                        paymentMethod={paymentMethod}
                                        accepting={accepting}
                                        onStartAccept={handleStartAccept}
                                        onCancelAccept={() => setConfirmingOfferId(null)}
                                        onPaymentMethodChange={setPaymentMethod}
                                        onConfirmAccept={handleConfirmAccept}
                                    />
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            )}
        </section>
    );
}
