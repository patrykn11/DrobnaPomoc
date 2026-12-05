import { formatDate } from "../../../shared/utils/format";

export function OpenOrderCard({ order }) {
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
                    <dd>{formatDate(order.requested_date)}</dd>
                </div>
                <div>
                    <dt>Dodano</dt>
                    <dd>{formatDate(order.created_at)}</dd>
                </div>
            </dl>
        </article>
    );
}
