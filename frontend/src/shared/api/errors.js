function firstMessage(value) {
    return String(Array.isArray(value) ? value[0] : value);
}

/** Błędy walidacji DRF jako { pole: "komunikat" }. */
export function getFieldErrors(error) {
    const data = error.response?.data;

    if (error.response?.status !== 400 || !data || typeof data !== "object") {
        return {};
    }
    if (Array.isArray(data)) {
        return {};
    }

    return Object.fromEntries(
        Object.entries(data).map(([field, value]) => [field, firstMessage(value)])
    );
}

/** Ogólny komunikat błędu, niezwiązany z konkretnym polem. */
export function getErrorMessage(error, fallback) {
    if (!error.response) {
        return "Nie udało się połączyć z serwerem. Spróbuj ponownie.";
    }

    const data = error.response.data;

    if (Array.isArray(data) && data.length > 0) {
        return firstMessage(data);
    }

    const message = data?.detail || data?.non_field_errors;
    return error.response.status < 500 && message ? firstMessage(message) : fallback;
}
