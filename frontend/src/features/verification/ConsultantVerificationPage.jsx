import { useEffect, useState } from "react";
import api from "../../shared/api/api";
import { root, errorMessage } from "./verification";
import { ApplicationCard } from "./ApplicationCard";
import { VerificationFeedback, VerificationPagination } from "./VerificationFeedback";
import "../../shared/components/Form.css";
import "./VerificationPage.css";
import { useAuth } from "../auth/useAuth";
import { FormField } from "../../shared/components/FormField";
import { labels } from "./verification";

export function ConsultantVerificationPage() {
    const { user } = useAuth();
    const [applications, setApplications] = useState([]);
    const [filter, setFilter] = useState("PENDING");
    const [page, setPage] = useState(1);
    const [pagination, setPagination] = useState({ next: null, previous: null });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [busy, setBusy] = useState(false);
    const [notes, setNotes] = useState({});
    const [reload, setReload] = useState(0);
    const allowed = Boolean(user?.is_consultant || user?.roles?.includes("consultant"));
    useEffect(() => {
        if (!allowed) return;
        let cancelled = false;
        api.get(`${root}applications/`, { params: { page, ...(filter ? { status: filter } : {}) } })
            .then(({ data }) => {
                if (cancelled) return;
                setApplications(data.results);
                setPagination({ next: data.next, previous: data.previous });
            })
            .catch((failure) => {
                if (!cancelled) setError(errorMessage(failure));
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [filter, page, reload, allowed]);
    function refresh() {
        setLoading(true);
        setError("");
        setReload((value) => value + 1);
    }

    function changePage(nextPage) {
        setLoading(true);
        setError("");
        setPage(nextPage);
    }

    async function review(application, status) {
        setBusy(true);
        setError("");
        setSuccess("");
        try {
            await api.patch(`${root}applications/${application.id}/review/`, {
                status,
                review_note: notes[application.id] || ""
            });
            setPage(1);
            refresh();
            setSuccess(
                status === "APPROVED"
                    ? "Zgłoszenie zaakceptowane. Użytkownik otrzymał rolę wykonawcy."
                    : "Zgłoszenie odrzucone."
            );
        } catch (failure) {
            setError(errorMessage(failure));
        } finally {
            setBusy(false);
        }
    }

    async function revoke(event, application) {
        event.preventDefault();
        setBusy(true);
        setError("");
        setSuccess("");
        try {
            await api.patch(`${root}applications/${application.id}/revoke/`, {
                revocation_note: notes[application.id]?.trim()
            });
            setPage(1);
            refresh();
            setSuccess("Zatwierdzenie cofnięte. Użytkownik utracił rolę wykonawcy.");
        } catch (failure) {
            setError(errorMessage(failure));
        } finally {
            setBusy(false);
        }
    }

    if (!allowed) return <p role="alert">Ten widok jest dostępny tylko dla konsultantów.</p>;
    return (
        <div className="verification-page">
            <header>
                <h1>Weryfikacja wykonawców</h1>
                <p>Sprawdź odpowiedzi kandydatów i podejmij decyzję o przyznaniu roli wykonawcy.</p>
            </header>
            <VerificationFeedback {...{ success, error, busy, loading, refresh }} />
            <div className="verification-filter">
                <FormField
                    as="select"
                    id="application-status"
                    label="Status zgłoszenia"
                    value={filter}
                    disabled={busy}
                    onChange={(event) => {
                        setLoading(true);
                        setError("");
                        setFilter(event.target.value);
                        setPage(1);
                    }}
                >
                    <option value="">Wszystkie</option>
                    {Object.entries(labels).map(([value, label]) => (
                        <option key={value} value={value}>
                            {label}
                        </option>
                    ))}
                </FormField>
            </div>
            {loading ? (
                <p role="status">Ładowanie zgłoszeń…</p>
            ) : (
                <section aria-label="Lista zgłoszeń">
                    <h2>Zgłoszenia</h2>
                    {!applications.length && (
                        <p>Brak zgłoszeń{filter ? " o wybranym statusie" : ""}.</p>
                    )}
                    {applications.map((application) => (
                        <ApplicationCard
                            key={application.id}
                            application={application}
                            title={application.contractor_name || application.contractor_email}
                        >
                            <p>
                                <a href={`mailto:${application.contractor_email}`}>
                                    {application.contractor_email}
                                </a>
                            </p>
                            {application.status === "APPROVED" && (
                                <form
                                    className="verification-review"
                                    onSubmit={(event) => revoke(event, application)}
                                >
                                    <p>
                                        Cofnięcie odbierze użytkownikowi rolę wykonawcy. Profil i
                                        historia pozostaną zapisane.
                                    </p>
                                    <FormField
                                        as="textarea"
                                        id={`revoke-${application.id}`}
                                        label="Powód cofnięcia (wymagany)"
                                        required
                                        maxLength={5000}
                                        rows={3}
                                        disabled={busy}
                                        value={notes[application.id] || ""}
                                        onChange={(event) =>
                                            setNotes({
                                                ...notes,
                                                [application.id]: event.target.value
                                            })
                                        }
                                    />
                                    <button
                                        className="btn btn--secondary"
                                        type="submit"
                                        disabled={busy}
                                    >
                                        Cofnij zatwierdzenie
                                    </button>
                                </form>
                            )}
                            {application.status === "REVOKED" && (
                                <div className="verification-review">
                                    <p>
                                        Ponowna akceptacja przywróci użytkownikowi rolę wykonawcy.
                                    </p>
                                    <button
                                        type="button"
                                        className="btn btn--primary"
                                        disabled={busy}
                                        onClick={() => review(application, "APPROVED")}
                                    >
                                        Zaakceptuj ponownie
                                    </button>
                                </div>
                            )}
                            {application.status === "PENDING" && (
                                <div className="verification-review">
                                    <FormField
                                        as="textarea"
                                        id={`note-${application.id}`}
                                        label="Uwagi dla zgłaszającego (opcjonalne)"
                                        rows={3}
                                        disabled={busy}
                                        value={notes[application.id] || ""}
                                        onChange={(event) =>
                                            setNotes({
                                                ...notes,
                                                [application.id]: event.target.value
                                            })
                                        }
                                    />
                                    <div className="verification-actions">
                                        <button
                                            type="button"
                                            className="btn btn--primary"
                                            disabled={busy}
                                            onClick={() => review(application, "APPROVED")}
                                        >
                                            Zaakceptuj
                                        </button>
                                        <button
                                            type="button"
                                            className="btn btn--secondary"
                                            disabled={busy}
                                            onClick={() => review(application, "REJECTED")}
                                        >
                                            Odrzuć
                                        </button>
                                    </div>
                                </div>
                            )}
                        </ApplicationCard>
                    ))}
                    <VerificationPagination {...{ pagination, busy, page, changePage }} />
                </section>
            )}
        </div>
    );
}
