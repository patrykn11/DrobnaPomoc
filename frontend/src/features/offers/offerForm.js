import { todayIso } from "../../shared/utils/date";

export const EMPTY_OFFER = { price: "", proposed_date: "", comment: "" };

export const OFFER_FIELDS = ["price", "proposed_date", "comment"];

const PRICE_PATTERN = /^\d{1,8}([.,]\d{1,2})?$/;

function normalizePrice(price) {
    return price.trim().replace(",", ".");
}

export function validateOffer(values) {
    const errors = {};
    const price = values.price.trim();

    if (!price) {
        errors.price = "Podaj cenę.";
    } else if (!PRICE_PATTERN.test(price)) {
        errors.price = "Wpisz cenę w złotych, np. 120 albo 99,50.";
    } else if (Number(normalizePrice(price)) <= 0) {
        errors.price = "Cena musi być większa od zera.";
    }

    if (!values.proposed_date) {
        errors.proposed_date = "Podaj termin.";
    } else if (values.proposed_date < todayIso()) {
        errors.proposed_date = "Termin nie może być w przeszłości.";
    }

    return errors;
}

export function buildOfferPayload(values) {
    return {
        price: normalizePrice(values.price),
        proposed_date: values.proposed_date,
        comment: values.comment.trim()
    };
}
