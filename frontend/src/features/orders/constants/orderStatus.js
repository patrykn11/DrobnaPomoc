import { formatDate } from "../../../shared/utils/format";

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

// Zlecenie telefoniczne startuje jako AWAITING_CONTRACTOR i też przyjmuje oferty
export const OFFERABLE_ORDER_STATUSES = new Set(["AWAITING_OFFERS", "AWAITING_CONTRACTOR"]);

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

export const TIME_OF_DAY_OPTIONS = [
    { value: "", label: "Dowolna pora dnia" },
    { value: "MORNING", label: "Rano (8:00–12:00)" },
    { value: "AFTERNOON", label: "Popołudnie (12:00–17:00)" },
    { value: "EVENING", label: "Wieczór (17:00–21:00)" }
];

export const TIME_OF_DAY_LABELS = {
    MORNING: "Rano (8:00–12:00)",
    AFTERNOON: "Popołudnie (12:00–17:00)",
    EVENING: "Wieczór (17:00–21:00)"
};

export function formatOrderSchedule({
    requested_date: requestedDate,
    is_flexible_date: isFlexibleDate,
    preferred_time_of_day: preferredTimeOfDay
}) {
    let datePart = "";
    if (requestedDate) {
        datePart = formatDate(requestedDate);
        if (isFlexibleDate) {
            datePart = `${datePart} (termin elastyczny)`;
        }
    } else if (isFlexibleDate) {
        datePart = "Termin elastyczny";
    }

    const timePart = preferredTimeOfDay
        ? TIME_OF_DAY_LABELS[preferredTimeOfDay] || preferredTimeOfDay
        : "";

    if (datePart && timePart) {
        return `${datePart}, ${timePart}`;
    }
    return datePart || timePart || "—";
}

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
