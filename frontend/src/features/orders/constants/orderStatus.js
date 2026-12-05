export { formatDate, formatPrice, formatPriceRange } from "../../../shared/utils/format";

export const ORDER_STATUS_LABELS = {
    AWAITING_OFFERS: "Oczekuje na oferty",
    AWAITING_CONTRACTOR: "Oczekuje na wykonawcę",
    ASSIGNED: "Przypisane",
    IN_PROGRESS: "W trakcie realizacji",
    AWAITING_ACCEPTANCE: "Oczekuje na akceptację",
    UNDER_CLARIFICATION: "Do wyjaśnienia",
    COMPLAINT: "Reklamacja",
    COMPLETED: "Zakończone",
    CANCELLED: "Anulowane"
};

export const CANCELLABLE_ORDER_STATUSES = new Set(["AWAITING_OFFERS", "AWAITING_CONTRACTOR"]);

export const CLOSED_ORDER_STATUSES = new Set(["COMPLETED", "CANCELLED"]);

export const OFFER_STATUS_LABELS = {
    SUBMITTED: "Złożona",
    WITHDRAWN: "Wycofana",
    REJECTED: "Odrzucona",
    ACCEPTED: "Zaakceptowana"
};

export const PAYMENT_METHOD_LABELS = {
    CASH: "Gotówka",
    ONLINE: "Płatność online"
};

export function getOrderStatusLabel(status) {
    return ORDER_STATUS_LABELS[status] || status;
}

export function getOfferStatusLabel(status) {
    return OFFER_STATUS_LABELS[status] || status;
}

export function canCancelOrder(status) {
    return CANCELLABLE_ORDER_STATUSES.has(status);
}

export function isClosedOrder(status) {
    return CLOSED_ORDER_STATUSES.has(status);
}

export function formatOffersCount(count) {
    const num = Number(count) || 0;
    if (num === 1) {
        return "1 oferta";
    }
    const mod10 = num % 10;
    const mod100 = num % 100;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
        return `${num} oferty`;
    }
    return `${num} ofert`;
}
