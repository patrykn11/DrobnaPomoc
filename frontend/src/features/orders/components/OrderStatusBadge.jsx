import { getOrderStatusLabel } from "../constants/orderStatus";
import "./OrderStatusBadge.css";

function getStatusVariant(status) {
    if (status === "AWAITING_OFFERS" || status === "AWAITING_CONTRACTOR") {
        return "waiting";
    }
    if (status === "ASSIGNED" || status === "IN_PROGRESS" || status === "AWAITING_ACCEPTANCE") {
        return "active";
    }
    if (status === "UNDER_CLARIFICATION" || status === "COMPLAINT") {
        return "warning";
    }
    if (status === "COMPLETED") {
        return "done";
    }
    return "cancelled";
}

export function OrderStatusBadge({ status }) {
    const label = getOrderStatusLabel(status);
    const variant = getStatusVariant(status);

    return <span className={`order-status order-status--${variant}`}>{label}</span>;
}
