/** Czy użytkownik ma rolę (kody z backendu: client, contractor, consultant, admin). */
export function hasRole(user, role) {
    return Boolean(user?.roles?.includes(role));
}

/** Zweryfikowany wykonawca - rolę nadaje konsultant po zatwierdzeniu zgłoszenia. */
export function isContractor(user) {
    return hasRole(user, "contractor");
}

/** Konsultant - role nadaje administrator systemu. */
export function isConsultant(user) {
    return Boolean(user?.is_consultant || hasRole(user, "consultant"));
}

/** Administrator systemu. */
export function isAdmin(user) {
    return Boolean(user?.is_admin || hasRole(user, "admin"));
}
