import { useState } from "react";
import { Link } from "react-router";
import { formatDate, formatPrice } from "../../../shared/utils/format";
import { OrderStatusBadge } from "../../orders/components/OrderStatusBadge";
import "../../orders/components/OrderStatusBadge.css";
import { formatOrderSchedule, getOfferStatusLabel } from "../../orders/constants/orderStatus";

const STATUS_VARIANTS = {
    SUBMITTED: "waiting",
    ACCEPTED: "active",
    REJECTED: "cancelled",
    WITHDRAWN: "cancelled"
};

export function MyOfferCard({ offer, onWithdraw }) {
    const [confirming, setConfirming] = useState(false);
    const [withdrawing, setWithdrawing] = useState(false);
    const headingId = `my-offer-${offer.id}`;

    async function handleWithdraw() {
        setWithdrawing(true);
        const done = await onWithdraw(offer);
        if (!done) {
            setWithdrawing(false);
            setConfirming(false);
        }
    }

    return (
        <article className="offers-card" aria-labelledby={headingId}>
            <div className="offers-card__head">
                <h2 className="offers-card__title" id={headingId}>
                    {offer.order_category_name}, {offer.order_city}
                </h2>
                <span className={`order-status order-status--${STATUS_VARIANTS[offer.status]}`}>
                    {getOfferStatusLabel(offer.status)}
                </span>
            </div>

            <dl className="offers-card__meta">
                <div>
                    <dt>Twoja cena</dt>
                    <dd>{formatPrice(offer.price)}</dd>
                </div>
                <div>
                    <dt>Twój termin</dt>
                    <dd>{formatDate(offer.proposed_date)}</dd>
                </div>
                <div>
                    <dt>Termin zleceniodawcy</dt>
                    <dd>
                        {formatOrderSchedule({
                            requested_date: offer.order_requested_date,
                            is_flexible_date: offer.order_is_flexible_date,
                            preferred_time_of_day: offer.order_preferred_time_of_day
                        })}
                    </dd>
                </div>
                {offer.status === "ACCEPTED" && offer.order_status && (
                    <div>
                        <dt>Etap zlecenia</dt>
                        <dd>
                            <OrderStatusBadge status={offer.order_status} />
                        </dd>
                    </div>
                )}
            </dl>

            {offer.comment && <p className="offers-card__description">{offer.comment}</p>}

            {offer.visit_id && (
                <div className="offers-card__footer">
                    <Link to={`/visits/${offer.visit_id}`} className="btn btn--primary">
                        Zobacz wizytę
                    </Link>
                </div>
            )}

            {offer.status === "SUBMITTED" && (
                <div className="offers-card__footer">
                    {confirming ? (
                        <div className="offers-confirm" role="group" aria-label="Potwierdź">
                            <p>Na pewno wycofać ofertę? Nie da się tego cofnąć.</p>
                            <button
                                type="button"
                                className="btn btn--primary"
                                onClick={handleWithdraw}
                                disabled={withdrawing}
                            >
                                {withdrawing ? "Wycofywanie..." : "Tak, wycofaj"}
                            </button>
                            <button
                                type="button"
                                className="btn btn--secondary"
                                onClick={() => setConfirming(false)}
                                disabled={withdrawing}
                            >
                                Nie
                            </button>
                        </div>
                    ) : (
                        <button
                            type="button"
                            className="btn btn--secondary"
                            onClick={() => setConfirming(true)}
                            aria-describedby={headingId}
                        >
                            Wycofaj ofertę
                        </button>
                    )}
                </div>
            )}
        </article>
    );
}
