import { useEffect, useState } from "react";
import api from "../../shared/api/api";
import { useAuth } from "../auth/useAuth";
import "./VerificationPage.css";

const labels = {
    PENDING: "Oczekuje na weryfikację",
    APPROVED: "Zaakceptowane",
    REJECTED: "Odrzucone",
    REVOKED: "Zatwierdzenie cofnięte"
};
const root = "/contractor-verification/";

function errorMessage(error) {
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

export function VerificationPage({ consultant = false }) {
    const { user } = useAuth();
    const [questions, setQuestions] = useState([]);
    const [categories, setCategories] = useState([]);
    const [selectedCategories, setSelectedCategories] = useState([]);
    const [categoryError, setCategoryError] = useState("");
    const [isContractor, setIsContractor] = useState(false);
    const [answers, setAnswers] = useState({});
    const [profile, setProfile] = useState({ city: "", service_radius_km: "", description: "" });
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
    const canReview = Boolean(user?.is_consultant || user?.roles?.includes("consultant"));
    const allowed = !consultant || canReview;

    useEffect(() => {
        if (!allowed) return;
        let cancelled = false;
        const params = { page, ...(consultant && filter ? { status: filter } : {}) };
        Promise.all([
            api.get(`${root}applications/${consultant ? "" : "me/"}`, { params }),
            consultant ? Promise.resolve({ data: [] }) : api.get(`${root}questions/`),
            consultant ? Promise.resolve({ data: {} }) : api.get("/accounts/me/"),
            api.get("/categories/")
        ])
            .then(([response, questionResponse, userResponse, categoryResponse]) => {
                if (cancelled) return;
                setApplications(response.data.results);
                setPagination({ next: response.data.next, previous: response.data.previous });
                setQuestions(questionResponse.data);
                setCategories(
                    Array.isArray(categoryResponse.data)
                        ? categoryResponse.data
                        : categoryResponse.data.results
                );
                setIsContractor(
                    Boolean(
                        userResponse.data.is_contractor ||
                        userResponse.data.roles?.includes("contractor")
                    )
                );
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
    }, [consultant, filter, page, reload, allowed]);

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

    function toggleCategory(id) {
        setSelectedCategories((previous) =>
            previous.includes(id) ? previous.filter((value) => value !== id) : [...previous, id]
        );
        setCategoryError("");
    }

    async function submit(event) {
        event.preventDefault();
        if (!selectedCategories.length) {
            setCategoryError("Wybierz co najmniej jedną kategorię usług.");
            return;
        }
        setBusy(true);
        setError("");
        setSuccess("");
        try {
            await api.post(`${root}applications/me/`, {
                ...profile,
                service_categories: selectedCategories,
                city: profile.city.trim(),
                description: profile.description.trim(),
                service_radius_km: Number(profile.service_radius_km),
                answers: questions
                    .filter((question) => answers[question.id]?.trim())
                    .map((question) => ({
                        question: question.id,
                        answer: answers[question.id].trim()
                    }))
            });
            setAnswers({});
            setSelectedCategories([]);
            setCategoryError("");
            setPage(1);
            refresh();
            setSuccess("Zgłoszenie zostało wysłane. Konsultant sprawdzi Twoje odpowiedzi.");
        } catch (failure) {
            setError(errorMessage(failure));
        } finally {
            setBusy(false);
        }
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
    const pending = applications.some((application) => application.status === "PENDING");
    const approved =
        isContractor || applications.some((application) => application.status === "APPROVED");

    return (
        <div className="verification-page">
            <header>
                <h1>{consultant ? "Weryfikacja wykonawców" : "Zostań wykonawcą"}</h1>
                <p>
                    {consultant
                        ? "Sprawdź odpowiedzi kandydatów i podejmij decyzję o przyznaniu roli wykonawcy."
                        : "Odpowiedz na pytania i wyślij zgłoszenie do konsultanta. Tutaj sprawdzisz również jego status."}
                </p>
            </header>
            {success && (
                <p className="verification-success" role="status">
                    {success}
                </p>
            )}
            {error && (
                <div className="verification-error" role="alert">
                    {error}{" "}
                    <button type="button" disabled={busy || loading} onClick={refresh}>
                        Odśwież dane
                    </button>
                </div>
            )}
            {consultant && (
                <label className="verification-filter">
                    Status zgłoszenia
                    <select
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
                    </select>
                </label>
            )}
            {loading ? (
                <p role="status">Ładowanie zgłoszeń…</p>
            ) : (
                <>
                    {!consultant && page === 1 && (
                        <section className="verification-card">
                            <h2>Twoje zgłoszenie</h2>
                            {approved ? (
                                <p>
                                    Twoje zgłoszenie zostało zaakceptowane. Masz już rolę wykonawcy.
                                </p>
                            ) : pending ? (
                                <p>
                                    Twoje zgłoszenie oczekuje na ocenę konsultanta. Kolejne
                                    zgłoszenie możesz wysłać po rozpatrzeniu obecnego.
                                </p>
                            ) : (
                                <form onSubmit={submit}>
                                    <h3>Dane profilu wykonawcy</h3>
                                    <p>Po akceptacji te dane zostaną zapisane w Twoim profilu.</p>
                                    <fieldset
                                        className="verification-categories"
                                        aria-describedby="category-help category-error"
                                        aria-invalid={Boolean(categoryError)}
                                    >
                                        <legend>Kategorie usług (wymagane)</legend>
                                        <p id="category-help" className="verification-muted">
                                            Wybierz co najmniej jedną kategorię. Możesz zaznaczyć
                                            kilka.
                                        </p>
                                        <div className="verification-category-grid">
                                            {categories.map((category) => {
                                                const selected = selectedCategories.includes(
                                                    category.id
                                                );
                                                return (
                                                    <button
                                                        key={category.id}
                                                        type="button"
                                                        aria-pressed={selected}
                                                        className={`verification-category ${selected ? "verification-category--selected" : ""}`}
                                                        disabled={busy}
                                                        onClick={() => toggleCategory(category.id)}
                                                    >
                                                        <span>{category.name}</span>
                                                        <span
                                                            className="verification-category-check"
                                                            aria-hidden="true"
                                                        >
                                                            {selected ? "✓" : "+"}
                                                        </span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                        {!categories.length && (
                                            <p>
                                                Brak dostępnych kategorii usług. Spróbuj ponownie
                                                później.
                                            </p>
                                        )}
                                        <p
                                            id="category-error"
                                            className="verification-category-error"
                                            role={categoryError ? "alert" : undefined}
                                        >
                                            {categoryError}
                                        </p>
                                    </fieldset>
                                    <label>
                                        Miasto (wymagane)
                                        <input
                                            required
                                            maxLength={100}
                                            disabled={busy}
                                            value={profile.city}
                                            onChange={(event) =>
                                                setProfile({ ...profile, city: event.target.value })
                                            }
                                        />
                                    </label>
                                    <label>
                                        Promień dojazdu w km (wymagane)
                                        <span className="verification-muted">
                                            Jak daleko od wskazanego miasta możesz dojechać?
                                        </span>
                                        <input
                                            type="number"
                                            min="1"
                                            max="2147483647"
                                            step="1"
                                            required
                                            disabled={busy}
                                            value={profile.service_radius_km}
                                            onChange={(event) =>
                                                setProfile({
                                                    ...profile,
                                                    service_radius_km: event.target.value
                                                })
                                            }
                                        />
                                    </label>
                                    <label>
                                        Opis usług (wymagane)
                                        <textarea
                                            rows={4}
                                            maxLength={5000}
                                            required
                                            disabled={busy}
                                            value={profile.description}
                                            onChange={(event) =>
                                                setProfile({
                                                    ...profile,
                                                    description: event.target.value
                                                })
                                            }
                                        />
                                    </label>
                                    {questions.length > 0 && <h3>Pytania weryfikacyjne</h3>}
                                    {questions.map((question) => (
                                        <label key={question.id}>
                                            {question.text}{" "}
                                            <span className="verification-muted">
                                                {question.is_required
                                                    ? "(wymagane)"
                                                    : "(opcjonalne)"}
                                            </span>
                                            <textarea
                                                required={question.is_required}
                                                disabled={busy}
                                                rows={4}
                                                value={answers[question.id] || ""}
                                                onChange={(event) =>
                                                    setAnswers({
                                                        ...answers,
                                                        [question.id]: event.target.value
                                                    })
                                                }
                                            />
                                        </label>
                                    ))}
                                    <button
                                        className="verification-primary"
                                        disabled={busy || !categories.length}
                                        type="submit"
                                    >
                                        {busy ? "Wysyłanie…" : "Wyślij zgłoszenie"}
                                    </button>
                                </form>
                            )}
                        </section>
                    )}
                    <section aria-label={consultant ? "Lista zgłoszeń" : "Historia zgłoszeń"}>
                        <h2>{consultant ? "Zgłoszenia" : "Historia zgłoszeń"}</h2>
                        {!applications.length && (
                            <p>
                                Brak zgłoszeń{consultant && filter ? " o wybranym statusie" : ""}.
                            </p>
                        )}
                        {applications.map((application) => (
                            <article className="verification-card" key={application.id}>
                                <div className="verification-card-heading">
                                    <h3>
                                        {consultant
                                            ? application.contractor_name ||
                                              application.contractor_email
                                            : `Zgłoszenie #${application.id}`}
                                    </h3>
                                    <span
                                        className={`verification-badge verification-badge--${application.status}`}
                                    >
                                        {labels[application.status]}
                                    </span>
                                </div>
                                {consultant && (
                                    <p>
                                        <a href={`mailto:${application.contractor_email}`}>
                                            {application.contractor_email}
                                        </a>
                                    </p>
                                )}
                                <p className="verification-muted">
                                    Wysłano:{" "}
                                    {new Date(application.submitted_at).toLocaleString("pl-PL")}
                                </p>
                                <dl>
                                    <dt>Miasto</dt>
                                    <dd>{application.city || "Nie podano"}</dd>
                                    <dt>Promień dojazdu</dt>
                                    <dd>
                                        {application.service_radius_km
                                            ? `${application.service_radius_km} km`
                                            : "Nie podano"}
                                    </dd>
                                    <dt>Kategorie usług</dt>
                                    <dd>
                                        {application.service_categories?.length
                                            ? application.service_categories
                                                  .map(
                                                      (id) =>
                                                          categories.find(
                                                              (category) => category.id === id
                                                          )?.name || `Kategoria #${id}`
                                                  )
                                                  .join(", ")
                                            : "Nie podano"}
                                    </dd>
                                    <dt>Opis usług</dt>
                                    <dd>{application.description || "Nie podano"}</dd>
                                </dl>
                                <details>
                                    <summary>Odpowiedzi ({application.answers.length})</summary>
                                    <dl>
                                        {application.answers.map((answer) => (
                                            <div key={answer.id}>
                                                <dt>{answer.question_text}</dt>
                                                <dd>{answer.answer}</dd>
                                            </div>
                                        ))}
                                    </dl>
                                </details>
                                {application.reviewed_at && (
                                    <p className="verification-muted">
                                        Rozpatrzono:{" "}
                                        {new Date(application.reviewed_at).toLocaleString("pl-PL")}
                                        {application.reviewed_by
                                            ? ` · ${application.reviewed_by}`
                                            : ""}
                                    </p>
                                )}
                                {application.review_note && (
                                    <p className="verification-note">
                                        Uwagi konsultanta: {application.review_note}
                                    </p>
                                )}
                                {application.revoked_at && (
                                    <p className="verification-note">
                                        Zatwierdzenie cofnięte:{" "}
                                        {new Date(application.revoked_at).toLocaleString("pl-PL")}.
                                        Powód: {application.revocation_note}
                                    </p>
                                )}
                                {consultant && application.status === "APPROVED" && (
                                    <form
                                        className="verification-review"
                                        onSubmit={(event) => revoke(event, application)}
                                    >
                                        <p>
                                            Cofnięcie odbierze użytkownikowi rolę wykonawcy. Profil
                                            i historia pozostaną zapisane.
                                        </p>
                                        <label htmlFor={`revoke-${application.id}`}>
                                            Powód cofnięcia (wymagany)
                                        </label>
                                        <textarea
                                            id={`revoke-${application.id}`}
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
                                            className="verification-reject"
                                            type="submit"
                                            disabled={busy}
                                        >
                                            Cofnij zatwierdzenie
                                        </button>
                                    </form>
                                )}
                                {consultant && application.status === "REVOKED" && (
                                    <div className="verification-review">
                                        <p>
                                            Ponowna akceptacja przywróci użytkownikowi rolę
                                            wykonawcy.
                                        </p>
                                        <button
                                            type="button"
                                            className="verification-primary"
                                            disabled={busy}
                                            onClick={() => review(application, "APPROVED")}
                                        >
                                            Zaakceptuj ponownie
                                        </button>
                                    </div>
                                )}
                                {consultant && application.status === "PENDING" && (
                                    <div className="verification-review">
                                        <label htmlFor={`note-${application.id}`}>
                                            Uwagi dla zgłaszającego (opcjonalne)
                                        </label>
                                        <textarea
                                            id={`note-${application.id}`}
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
                                                className="verification-primary"
                                                disabled={busy}
                                                onClick={() => review(application, "APPROVED")}
                                            >
                                                Zaakceptuj
                                            </button>
                                            <button
                                                type="button"
                                                className="verification-reject"
                                                disabled={busy}
                                                onClick={() => review(application, "REJECTED")}
                                            >
                                                Odrzuć
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </article>
                        ))}
                        {(pagination.next || pagination.previous) && (
                            <nav className="verification-actions" aria-label="Strony zgłoszeń">
                                <button
                                    disabled={!pagination.previous || busy}
                                    onClick={() => changePage(page - 1)}
                                >
                                    Poprzednia
                                </button>
                                <span>Strona {page}</span>
                                <button
                                    disabled={!pagination.next || busy}
                                    onClick={() => changePage(page + 1)}
                                >
                                    Następna
                                </button>
                            </nav>
                        )}
                    </section>
                </>
            )}
        </div>
    );
}
