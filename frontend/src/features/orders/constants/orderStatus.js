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

export const CANCELLABLE_ORDER_STATUSES = new Set([
    "AWAITING_OFFERS",
    "AWAITING_CONTRACTOR"
]);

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

export function formatPrice(value) {
    if (value === null || value === undefined || value === "") {
        return "";
    }
    const number = Number(value);
    if (Number.isNaN(number)) {
        return String(value);
    }
    return Number.isInteger(number) ? `${number} zł` : `${number.toFixed(2).replace(".", ",")} zł`;
}

export function formatPriceRange(minPrice, maxPrice) {
    if (minPrice != null && maxPrice != null) {
        return `${formatPrice(minPrice).replace(" zł", "")}–${formatPrice(maxPrice)}`;
    }
    if (minPrice != null) {
        return `od ${formatPrice(minPrice)}`;
    }
    if (maxPrice != null) {
        return `do ${formatPrice(maxPrice)}`;
    }
    return "wycena indywidualna";
}

export function formatDate(isoDate) {
    if (!isoDate) {
        return "";
    }
    const parts = String(isoDate).slice(0, 10).split("-");
    if (parts.length !== 3) {
        return isoDate;
    }
    return `${parts[2]}.${parts[1]}.${parts[0]}`;
}
