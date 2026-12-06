import { Link } from "react-router";
import { formatDate, formatOffersCount } from "../constants/orderStatus";
import { OrderStatusBadge } from "./OrderStatusBadge";

export function OrderListItem({ order }) {
    const offersCount = Number(order.offers_count) || 0;
    const hasOffersToChoose = order.status === "AWAITING_OFFERS" && offersCount > 0;
    const offersText = hasOffersToChoose
        ? `${formatOffersCount(offersCount)} do wyboru`
        : formatOffersCount(offersCount);

    return (
        <article className="order-item">
            <div className="order-item__head">
                <h2 className="order-item__title">{order.category_name}</h2>
                <OrderStatusBadge status={order.status} />
            </div>

            {order.description && <p className="order-item__description">{order.description}</p>}

            <dl className="order-item__meta">
                <div>
                    <dt>Termin</dt>
                    <dd>{formatDate(order.requested_date)}</dd>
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
                    className={`order-item__offers ${hasOffersToChoose ? "order-item__offers--ready" : ""}`}
                >
                    {offersText}
                </p>

                <Link to={`/orders/${order.id}`} className="btn btn--secondary">
                    Zobacz szczegóły
                </Link>
            </div>
        </article>
    );
}
