import { useEffect, useState } from "react";
import api from "../../shared/api/api";
import { root, errorMessage } from "./verification";
import { ApplicationCard } from "./ApplicationCard";
import { VerificationFeedback, VerificationPagination } from "./VerificationFeedback";
import "../../shared/components/Form.css";
import "./VerificationPage.css";
import { ApplicationForm } from "./ApplicationForm";

export function VerificationPage() {
    const [questions, setQuestions] = useState([]);
    const [isContractor, setIsContractor] = useState(false);
    const [answers, setAnswers] = useState({});
    const [profile, setProfile] = useState({ city: "", service_radius_km: "", description: "" });
    const [applications, setApplications] = useState([]);
    const [page, setPage] = useState(1);
    const [pagination, setPagination] = useState({ next: null, previous: null });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [busy, setBusy] = useState(false);
    const [reload, setReload] = useState(0);
    useEffect(() => {
        let cancelled = false;
        const params = { page };
        Promise.all([
            api.get(`${root}applications/me/`, { params }),
            api.get(`${root}questions/`),
            api.get("/accounts/me/")
        ])
            .then(([response, questionResponse, userResponse]) => {
                if (cancelled) return;
                setApplications(response.data.results);
                setPagination({ next: response.data.next, previous: response.data.previous });
                setQuestions(questionResponse.data);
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
    }, [page, reload]);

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

    const [fieldErrors, setFieldErrors] = useState({});

    async function submit(event) {
        event.preventDefault();
        setBusy(true);
        setFieldErrors({});
        setError("");
        setSuccess("");
        try {
            await api.post(`${root}applications/me/`, {
                ...profile,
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
            setPage(1);
            refresh();
            setSuccess("Zgłoszenie zostało wysłane. Konsultant sprawdzi Twoje odpowiedzi.");
        } catch (failure) {
            const data = failure.response?.data;
            if (data && typeof data === "object") {
                setFieldErrors(
                    Object.fromEntries(
                        Object.entries(data).map(([key, value]) => [
                            key,
                            Array.isArray(value)
                                ? value.join(" ")
                                : typeof value === "string"
                                  ? value
                                  : "Sprawdź odpowiedzi na pytania."
                        ])
                    )
                );
            }
            setError(errorMessage(failure));
        } finally {
            setBusy(false);
        }
    }

    const pending = applications.some((application) => application.status === "pending");
    const approved =
        isContractor || applications.some((application) => application.status === "approved");
    return (
        <div className="verification-page">
            <header>
                <h1>Zostań wykonawcą</h1>
                <p>
                    Odpowiedz na pytania i wyślij zgłoszenie do konsultanta. Tutaj sprawdzisz
                    również jego status.
                </p>
            </header>
            <VerificationFeedback {...{ success, error, busy, loading, refresh }} />
            {loading ? (
                <p role="status">Ładowanie zgłoszeń…</p>
            ) : (
                <>
                    {page === 1 && (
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
                                <ApplicationForm
                                    {...{
                                        questions,
                                        profile,
                                        setProfile,
                                        answers,
                                        setAnswers,
                                        busy,
                                        submit,
                                        fieldErrors
                                    }}
                                />
                            )}
                        </section>
                    )}
                    <section aria-label="Historia zgłoszeń">
                        <h2>Historia zgłoszeń</h2>
                        {!applications.length && <p>Brak zgłoszeń.</p>}
                        {applications.map((application) => (
                            <ApplicationCard
                                key={application.id}
                                application={application}
                                title={`Zgłoszenie #${application.id}`}
                            />
                        ))}
                        <VerificationPagination {...{ pagination, busy, page, changePage }} />
                    </section>
                </>
            )}
        </div>
    );
}
