import { Link } from "react-router";
import {
    formatDate,
    formatPrice,
    getOfferStatusLabel,
    PAYMENT_METHOD_LABELS
} from "../constants/orderStatus";

// TODO: włączyć ONLINE po symulacji płatności (WNF-03, WS-06) - adres może się
// ujawnić dopiero po zabezpieczeniu płatności, a tego jeszcze nie ma
const PAYMENT_OPTIONS = [
    { value: "CASH", label: PAYMENT_METHOD_LABELS.CASH },
    { value: "ONLINE", label: `${PAYMENT_METHOD_LABELS.ONLINE} (wkrótce)`, disabled: true }
];

function getOfferStatusVariant(status) {
    if (status === "ACCEPTED") {
        return "waiting";
    }
    if (status === "SUBMITTED") {
        return "active";
    }
    return "done";
}

export function OfferCard({
    offer,
    canAccept,
    isConfirming,
    paymentMethod,
    accepting,
    onStartAccept,
    onCancelAccept,
    onPaymentMethodChange,
    onConfirmAccept
}) {
    const contractorLabel = offer.contractor_name?.trim() || `Wykonawca #${offer.contractor}`;
    const statusLabel = getOfferStatusLabel(offer.status);
    const statusVariant = getOfferStatusVariant(offer.status);

    return (
        <article
            className={`offer-card ${offer.status === "ACCEPTED" ? "offer-card--accepted" : ""}`}
        >
            <div className="offer-card__head">
                <div>
                    <h3 className="offer-card__contractor">{contractorLabel}</h3>
                    <span className={`order-status order-status--${statusVariant}`}>
                        {statusLabel}
                    </span>
                </div>
                <p className="offer-card__price">{formatPrice(offer.price)}</p>
            </div>

            <dl className="offer-card__meta">
                <div>
                    <dt>Proponowany termin</dt>
                    <dd>{formatDate(offer.proposed_date)}</dd>
                </div>
            </dl>

            {offer.comment && <p className="offer-card__comment">{offer.comment}</p>}

            {offer.status === "ACCEPTED" && offer.visit_id && (
                <div className="form-actions">
                    <Link to={`/visits/${offer.visit_id}`} className="btn btn--primary">
                        Zobacz szczegóły wizyty i kod
                    </Link>
                </div>
            )}

            {canAccept && offer.status === "SUBMITTED" && !isConfirming && (
                <div className="form-actions">
                    <button
                        type="button"
                        className="btn btn--primary"
                        onClick={() => onStartAccept(offer.id)}
                        disabled={accepting}
                    >
                        Wybierz
                    </button>
                </div>
            )}

            {canAccept && isConfirming && (
                <div
                    className="confirm-panel"
                    role="region"
                    aria-label="Potwierdzenie wyboru oferty"
                >
                    <fieldset className="confirm-panel__payment">
                        <legend>Wybierz sposób płatności</legend>
                        <div className="confirm-panel__choices">
                            {PAYMENT_OPTIONS.map((option) => (
                                <label key={option.value} className="confirm-panel__choice">
                                    <input
                                        type="radio"
                                        name={`payment-method-${offer.id}`}
                                        value={option.value}
                                        checked={paymentMethod === option.value}
                                        onChange={() => onPaymentMethodChange(option.value)}
                                        disabled={accepting || option.disabled}
                                    />
                                    {option.label}
                                </label>
                            ))}
                        </div>
                    </fieldset>

                    <p className="confirm-panel__note">
                        Po potwierdzeniu wybierzemy tego wykonawcę, pozostałe oferty zostaną
                        odrzucone, a wykonawca zobaczy Twój dokładny adres.
                    </p>

                    <div className="form-actions">
                        <button
                            type="button"
                            className="btn btn--primary"
                            onClick={() => onConfirmAccept(offer.id)}
                            disabled={accepting}
                        >
                            {accepting ? "Zapisywanie..." : "Potwierdź wybór"}
                        </button>
                        <button
                            type="button"
                            className="btn btn--secondary"
                            onClick={onCancelAccept}
                            disabled={accepting}
                        >
                            Wróć
                        </button>
                    </div>
                </div>
            )}
        </article>
    );
}
