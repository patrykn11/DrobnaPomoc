import { todayIso } from "../../shared/utils/date";

export const EMPTY_ORDER = {
    forSomeone: false,
    recipient_name: "",
    recipient_phone: "",
    recipient_consent: false,
    // Zapis odbiorcy idzie osobnym żądaniem po wysłaniu zlecenia (WU-16)
    save_recipient: false,
    category: "",
    description: "",
    photo: null,
    requested_date: "",
    is_flexible_date: false,
    preferred_time_of_day: "",
    street: "",
    building_number: "",
    apartment_number: "",
    postal_code: "",
    city: ""
};

// Kolejność pól na ekranie - do ustawienia fokusu na pierwszym błędzie
export const ORDER_FIELDS = [
    "recipient_name",
    "recipient_phone",
    "recipient_consent",
    "category",
    "description",
    "photo",
    "requested_date",
    "is_flexible_date",
    "preferred_time_of_day",
    "street",
    "building_number",
    "apartment_number",
    "postal_code",
    "city"
];

const REQUIRED_MESSAGES = {
    category: "Wybierz kategorię usługi.",
    description: "Opisz, w czym potrzebna jest pomoc.",
    requested_date: "Wybierz termin.",
    street: "Podaj ulicę.",
    building_number: "Podaj numer budynku.",
    postal_code: "Podaj kod pocztowy.",
    city: "Podaj miasto."
};

const RECIPIENT_REQUIRED_MESSAGES = {
    recipient_name: "Podaj imię i nazwisko odbiorcy.",
    recipient_phone: "Podaj numer telefonu odbiorcy.",
    recipient_consent: "Zgoda odbiorcy jest wymagana."
};

function isBlank(value) {
    return typeof value === "string" ? value.trim() === "" : !value;
}

export function formatPostalCode(value) {
    const digits = value.replace(/\D/g, "").slice(0, 5);
    return digits.length > 2 ? `${digits.slice(0, 2)}-${digits.slice(2)}` : digits;
}

export function validateOrder(values) {
    const required = values.forSomeone
        ? { ...RECIPIENT_REQUIRED_MESSAGES, ...REQUIRED_MESSAGES }
        : REQUIRED_MESSAGES;
    const errors = {};

    for (const [field, message] of Object.entries(required)) {
        if (field === "requested_date" && values.is_flexible_date) {
            continue;
        }
        if (isBlank(values[field])) {
            errors[field] = message;
        }
    }

    if (!errors.requested_date && values.requested_date && values.requested_date < todayIso()) {
        errors.requested_date = "Termin nie może być w przeszłości.";
    }
    if (!errors.postal_code && !/^\d{2}-\d{3}$/.test(values.postal_code)) {
        errors.postal_code = "Wpisz kod w formacie 00-000.";
    }
    if (
        values.forSomeone &&
        !errors.recipient_phone &&
        values.recipient_phone.replace(/\D/g, "").length < 9
    ) {
        errors.recipient_phone = "Numer telefonu musi mieć co najmniej 9 cyfr.";
    }

    return errors;
}

// Pola zlecenia, które trafiają do zapisanego odbiorcy (bez zgody - ta jest przy każdym zleceniu)
const RECIPIENT_ADDRESS_FIELDS = [
    "street",
    "building_number",
    "apartment_number",
    "postal_code",
    "city"
];

export function recipientToOrderValues(recipient) {
    return {
        recipient_name: recipient.name,
        recipient_phone: recipient.phone,
        ...Object.fromEntries(RECIPIENT_ADDRESS_FIELDS.map((field) => [field, recipient[field]]))
    };
}

export function buildRecipientPayload(values) {
    return {
        name: values.recipient_name.trim(),
        phone: values.recipient_phone.replace(/[\s-]/g, ""),
        ...Object.fromEntries(
            RECIPIENT_ADDRESS_FIELDS.map((field) => [field, values[field].trim()])
        )
    };
}

export function buildOrderPayload(values) {
    const payload = {
        category: Number(values.category),
        description: values.description.trim(),
        requested_date: values.requested_date || null,
        is_flexible_date: Boolean(values.is_flexible_date),
        preferred_time_of_day: values.preferred_time_of_day || "",
        street: values.street.trim(),
        building_number: values.building_number.trim(),
        apartment_number: values.apartment_number.trim(),
        postal_code: values.postal_code,
        city: values.city.trim()
    };

    if (values.forSomeone) {
        payload.recipient_name = values.recipient_name.trim();
        payload.recipient_phone = values.recipient_phone.trim();
        payload.recipient_consent = values.recipient_consent;
    }

    if (!values.photo) {
        return payload;
    }

    const formData = new FormData();
    Object.entries(payload).forEach(([field, value]) => {
        if (value !== null) {
            formData.append(field, value);
        }
    });
    formData.append("photo", values.photo);
    return formData;
}
