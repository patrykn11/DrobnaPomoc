// Numer infolinii konsultanta widoczny na każdym ekranie (WF-04, WU-05).
// Domyślny numer jest demonstracyjny - docelowy ustawia się w VITE_CONSULTANT_PHONE.
export const CONSULTANT_PHONE = import.meta.env.VITE_CONSULTANT_PHONE || "800 100 200";

export const CONSULTANT_PHONE_HREF = `tel:${CONSULTANT_PHONE.replace(/\s+/g, "")}`;
