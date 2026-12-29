import { Link } from "react-router";
import {
    formatOffersCount,
    formatOrderSchedule,
    OFFERABLE_ORDER_STATUSES
} from "../constants/orderStatus";
import { OrderStatusBadge } from "./OrderStatusBadge";

export function OrderListItem({ order }) {
    const offersCount = Number(order.offers_count) || 0;
    const hasOffersToChoose = OFFERABLE_ORDER_STATUSES.has(order.status) && offersCount > 0;
    const needsConfirmation = order.status === "AWAITING_ACCEPTANCE";
    const highlightFooter = hasOffersToChoose || needsConfirmation;
    const footerText = needsConfirmation
        ? "Potwierdź wykonanie pracy"
        : hasOffersToChoose
          ? `${formatOffersCount(offersCount)} do wyboru`
          : formatOffersCount(offersCount);

    return (
        <article className={`order-item ${needsConfirmation ? "order-item--action" : ""}`}>
            <div className="order-item__head">
                <h2 className="order-item__title">{order.category_name}</h2>
                <OrderStatusBadge status={order.status} />
            </div>

            {order.description && <p className="order-item__description">{order.description}</p>}

            <dl className="order-item__meta">
                <div>
                    <dt>Termin</dt>
                    <dd>{formatOrderSchedule(order)}</dd>
                </div>
                <div>
                    <dt>Miasto</dt>
                    <dd>{order.city}</dd>
                </div>
                {order.recipient_name && (
                    <div>
                        <dt>Dla bliskiej osoby</dt>
                        <dd>{order.recipient_name}</dd>
                    </div>
                )}
            </dl>

            <div className="order-item__footer">
                <p
                    className={`order-item__offers ${highlightFooter ? "order-item__offers--ready" : ""}`}
                >
                    {footerText}
                </p>

                <Link
                    to={`/orders/${order.id}`}
                    className={`btn ${needsConfirmation ? "btn--primary" : "btn--secondary"}`}
                >
                    Zobacz szczegóły
                </Link>
            </div>
        </article>
    );
}
