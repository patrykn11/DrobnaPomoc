export const labels = {
    pending: "Oczekuje na weryfikację",
    approved: "Zaakceptowane",
    rejected: "Odrzucone",
    revoked: "Zatwierdzenie cofnięte"
};
export const root = "/contractor-verification/";

export function errorMessage(error) {
    const data = error.response?.data;
    if (!data) return "Nie udało się połączyć z serwerem. Spróbuj ponownie.";
    const messages = (value) =>
        typeof value === "string"
            ? [value]
            : value && typeof value === "object"
              ? Object.values(value).flatMap(messages)
              : [];
    return messages(data).join(" ") || "Nie udało się wykonać operacji.";
}
