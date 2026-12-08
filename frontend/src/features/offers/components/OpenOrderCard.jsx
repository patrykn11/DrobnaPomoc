import { useState } from "react";
import { formatDate } from "../../../shared/utils/format";
import { formatOrderSchedule } from "../../orders/constants/orderStatus";
import { OfferForm } from "./OfferForm";

export function OpenOrderCard({ order, onOfferSubmitted }) {
    const [formOpen, setFormOpen] = useState(false);
    const headingId = `open-order-${order.id}`;

    return (
        <article className="offers-card" aria-labelledby={headingId}>
            <div className="offers-card__head">
                <h2 className="offers-card__title" id={headingId}>
                    {order.category_name}
                </h2>
                <span className="offers-card__city">{order.city}</span>
            </div>

            <p className="offers-card__description">{order.description}</p>

            <dl className="offers-card__meta">
                <div>
                    <dt>Termin</dt>
                    <dd>{formatOrderSchedule(order)}</dd>
                </div>
                <div>
                    <dt>Dodano</dt>
                    <dd>{formatDate(order.created_at)}</dd>
                </div>
            </dl>

            {formOpen ? (
                <OfferForm
                    order={order}
                    onSubmitted={onOfferSubmitted}
                    onCancel={() => setFormOpen(false)}
                />
            ) : (
                <div className="offers-card__footer">
                    <button
                        type="button"
                        className="btn btn--primary"
                        onClick={() => setFormOpen(true)}
                        aria-describedby={headingId}
                    >
                        Złóż ofertę
                    </button>
                </div>
            )}
        </article>
    );
}
