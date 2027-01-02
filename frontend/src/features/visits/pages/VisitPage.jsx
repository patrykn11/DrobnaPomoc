import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { getErrorMessage } from "../../../shared/api/errors";
import "../../../shared/components/Form.css";
import { todayIso } from "../../../shared/utils/date";
import { formatDate, formatPrice } from "../../../shared/utils/format";
import { isConsultant } from "../../auth/roles";
import { useAuth } from "../../auth/useAuth";
import OffersApi from "../../offers/api/offersApi";
import { CancelVisitForm } from "../components/CancelVisitForm";
import { ClientVisitConfirmation } from "../components/ClientVisitConfirmation";
import { ContractorVisitActions } from "../components/ContractorVisitActions";
import { PaymentsList } from "../components/PaymentsList";
import { VisitReviewCard } from "../components/VisitReviewCard";
import "./VisitPage.css";

const VISIT_STATUS_LABELS = {
    SCHEDULED: "Zaplanowana",
    IN_PROGRESS: "W trakcie",
    COMPLETED: "Zakończona",
    CANCELLED: "Anulowana"
};

function formatAddress(visit) {
    // Po anulowaniu API ukrywa adres przed wykonawcą (SC-01, SC-02)
    if (!visit.street && visit.status === "CANCELLED") {
        return visit.city;
    }
    // Przy gotówce API ukrywa adres przed wykonawcą do wpłaty prowizji (WU-21)
    if (!visit.street) {
        return `${visit.city} - pełny adres zobaczysz po wpłacie prowizji`;
    }
    const number = visit.apartment_number
        ? `${visit.building_number}/${visit.apartment_number}`
        : visit.building_number;
    return `${visit.street} ${number}, ${visit.postal_code} ${visit.city}`;
}

// Po rozpoczęciu wizyty kod nie jest już potrzebny, więc zamiast niego pokazujemy stan
const VISIT_STATE_MESSAGES = {
    IN_PROGRESS: "Wizyta trwa. Kod został już porównany przy drzwiach.",
    CANCELLED:
        "Ta wizyta została anulowana, a kod jest już nieaktualny. Zlecenie wróciło do wyboru wykonawcy.",
    COMPLETED: "Ta wizyta została zakończona. Kod nie jest już potrzebny."
};

// Wykonawca po zakończonej wizycie widzi, co dalej dzieje się ze zleceniem (P1/P2, SC-04)
const CONTRACTOR_OUTCOME_MESSAGES = {
    AWAITING_ACCEPTANCE: { text: "Czekamy, aż zleceniodawca potwierdzi wykonanie pracy." },
    UNDER_CLARIFICATION: {
        text: "Zleceniodawca zgłosił, że praca nie została wykonana. Sprawę wyjaśni konsultant.",
        warning: true
    },
    COMPLAINT: {
        text: "Zleceniodawca złożył reklamację jakości pracy. Sprawę wyjaśni konsultant.",
        warning: true
    },
    COMPLETED: { text: "Zleceniodawca potwierdził wykonanie. Zlecenie jest zakończone." }
};

function getStateMessage(visit, isContractor) {
    const outcome = CONTRACTOR_OUTCOME_MESSAGES[visit.order_status];
    if (isContractor && visit.status === "COMPLETED" && outcome) {
        return outcome;
    }
    const text = VISIT_STATE_MESSAGES[visit.status];
    return text ? { text } : null;
}

// SC-02: wykonawca przed wizytą lub w trakcie. SC-01: zleceniodawca/konsultant
// najwcześniej w dniu wizyty - wcześniej wykonawca jeszcze nie mógł się spóźnić.
function getCancelKind(visit, isContractor) {
    if (isContractor) {
        return ["SCHEDULED", "IN_PROGRESS"].includes(visit.status) ? "CANNOT_BE_DONE" : null;
    }
    return visit.status === "SCHEDULED" && visit.scheduled_date <= todayIso() ? "NO_SHOW" : null;
}

function getBackLink(visit, isContractor, isPhoneConsultant) {
    if (isContractor) {
        return { to: "/offers/my", label: "Wróć do moich ofert" };
    }
    if (isPhoneConsultant) {
        return {
            to: `/consultant/phone-orders/${visit.order}`,
            label: "Wróć do zlecenia telefonicznego"
        };
    }
    if (visit) {
        return { to: `/orders/${visit.order}`, label: "Wróć do zlecenia" };
    }
    return { to: "/orders", label: "Wróć do moich zleceń" };
}

export function VisitPage() {
    const { id } = useParams();
    const { user } = useAuth();
    const [attempt, setAttempt] = useState(0);
    const [result, setResult] = useState({ key: null, visit: null, error: "", notFound: false });
    const requestKey = `${id}:${attempt}`;

    useEffect(() => {
        let active = true;
        const key = `${id}:${attempt}`;

        OffersApi.getVisit(id)
            .then((visit) => {
                if (active) {
                    setResult({ key, visit, error: "", notFound: false });
                }
            })
            .catch((requestError) => {
                if (active) {
                    const notFound = requestError.response?.status === 404;
                    const error = notFound
                        ? "Nie znaleziono wizyty albo nie masz do niej dostępu."
                        : getErrorMessage(requestError, "Nie udało się pobrać wizyty.");
                    setResult({ key, visit: null, error, notFound });
                }
            });

        return () => {
            active = false;
        };
    }, [id, attempt]);

    const loading = result.key !== requestKey;
    const { visit, error, notFound } = result;
    const isContractor = visit && user && visit.contractor === user.id;
    // Przy zleceniu telefonicznym stronę ogląda konsultant w imieniu dzwoniącego (UC-05)
    const isPhoneConsultant = Boolean(
        visit && !isContractor && visit.order_channel === "PHONE" && isConsultant(user)
    );
    const backLink = getBackLink(visit, isContractor, isPhoneConsultant);

    function handleUpdated(updated) {
        setResult((current) => ({ ...current, visit: updated }));
    }

    function renderCode() {
        const stateMessage = getStateMessage(visit, isContractor);
        if (stateMessage) {
            const className = stateMessage.warning
                ? "visit-closed visit-closed--warning"
                : "visit-closed";
            return (
                <div className={className} role="status">
                    {stateMessage.text}
                </div>
            );
        }

        // WS-09: kod podaje wykonawca, a zleceniodawca tylko porównuje.
        // Gdyby zleceniodawca podał kod pierwszy, oszust mógłby po prostu potwierdzić.
        return (
            <>
                {isPhoneConsultant && (
                    <div className="visit-warning" role="note" aria-labelledby="visit-phone-title">
                        <p className="visit-warning__title" id="visit-phone-title">
                            Zlecenie telefoniczne
                        </p>
                        <p className="visit-warning__lead">Podyktuj ten kod osobie dzwoniącej.</p>
                        <ol className="visit-warning__steps">
                            <li>Poproś, żeby przy drzwiach to wykonawca podał kod.</li>
                            <li>Niech wpuści wykonawcę tylko wtedy, gdy kod się zgadza.</li>
                            <li>
                                Jeśli kod się nie zgadza, niech nie otwiera drzwi i zadzwoni na
                                infolinię.
                            </li>
                        </ol>
                    </div>
                )}

                {!isContractor && !isPhoneConsultant && (
                    <div
                        className="visit-warning"
                        role="note"
                        aria-labelledby="visit-warning-title"
                    >
                        <p className="visit-warning__title" id="visit-warning-title">
                            Ważne dla Twojego bezpieczeństwa
                        </p>
                        <p className="visit-warning__lead">
                            Nie podawaj nikomu tego kodu. Zapytaj wykonawcę o kod.
                        </p>
                        <ol className="visit-warning__steps">
                            <li>Gdy wykonawca przyjdzie, poproś, żeby to on podał kod.</li>
                            <li>Sprawdź, czy kod jest taki sam jak poniżej.</li>
                            <li>Wpuść wykonawcę tylko wtedy, gdy kod się zgadza.</li>
                        </ol>
                        <p className="visit-warning__lead">
                            Jeśli kod się nie zgadza albo przyszła inna osoba, nie otwieraj drzwi i
                            zadzwoń do konsultanta.
                        </p>
                    </div>
                )}

                <div className="visit-code" aria-labelledby="visit-code-label">
                    <p className="visit-code__label" id="visit-code-label">
                        Kod wizyty
                    </p>
                    <p className="visit-code__value">{visit.code}</p>
                    <p className="visit-code__hint">
                        {isContractor
                            ? "Przy drzwiach podaj ten kod zleceniodawcy. Nie proś go o podanie kodu."
                            : isPhoneConsultant
                              ? "Kod przekazujesz telefonicznie. Przy drzwiach podaje go wykonawca."
                              : "Ten kod musi podać wykonawca."}
                    </p>
                </div>
            </>
        );
    }

    function renderContent() {
        if (loading) {
            return <p role="status">Ładowanie wizyty...</p>;
        }

        if (error) {
            return (
                <>
                    <div className="form-alert" role="alert">
                        {error}
                    </div>
                    {!notFound && (
                        <div className="form-actions">
                            <button
                                type="button"
                                className="btn btn--primary"
                                onClick={() => setAttempt((current) => current + 1)}
                            >
                                Spróbuj ponownie
                            </button>
                        </div>
                    )}
                </>
            );
        }

        const cancelKind = getCancelKind(visit, isContractor);

        return (
            <>
                {renderCode()}

                {isPhoneConsultant && visit.order_status === "AWAITING_ACCEPTANCE" && (
                    <p className="visit-closed" role="note">
                        Zadzwoń do osoby, dla której przyjęto zlecenie, zadaj jej poniższe pytania i
                        wpisz jej odpowiedzi.
                    </p>
                )}

                {isContractor ? (
                    <ContractorVisitActions visit={visit} onUpdated={handleUpdated} />
                ) : (
                    <ClientVisitConfirmation visit={visit} onUpdated={handleUpdated} />
                )}

                {cancelKind && (
                    <CancelVisitForm
                        visitId={visit.id}
                        kind={cancelKind}
                        onCancelled={handleUpdated}
                    />
                )}

                {visit.status === "COMPLETED" && visit.p2_answer === true && (
                    <VisitReviewCard
                        visitId={visit.id}
                        review={visit.review}
                        contractorName={visit.contractor_name}
                        readOnly={Boolean(isContractor)}
                        onReviewed={handleUpdated}
                    />
                )}

                <dl className="visit-details">
                    <div>
                        <dt>Status</dt>
                        <dd>{VISIT_STATUS_LABELS[visit.status] || visit.status}</dd>
                    </div>
                    {visit.cancel_reason && (
                        <div>
                            <dt>Powód anulowania</dt>
                            <dd>{visit.cancel_reason}</dd>
                        </div>
                    )}
                    <div>
                        <dt>Termin</dt>
                        <dd>{formatDate(visit.scheduled_date)}</dd>
                    </div>
                    <div>
                        <dt>Usługa</dt>
                        <dd>{visit.category_name}</dd>
                    </div>
                    <div>
                        <dt>Cena</dt>
                        <dd>{formatPrice(visit.price)}</dd>
                    </div>
                    <div>
                        <dt>Adres</dt>
                        <dd>{formatAddress(visit)}</dd>
                    </div>
                    {!isContractor && (
                        <div>
                            <dt>Wykonawca</dt>
                            <dd>{visit.contractor_name}</dd>
                        </div>
                    )}
                    {visit.recipient_name && (
                        <div>
                            <dt>Odbiorca</dt>
                            <dd>
                                {visit.recipient_name}
                                {visit.recipient_phone && `, tel. ${visit.recipient_phone}`}
                            </dd>
                        </div>
                    )}
                </dl>

                <PaymentsList paymentMethod={visit.payment_method} payments={visit.payments} />
            </>
        );
    }

    return (
        <section className="visit-page">
            <h1>Szczegóły wizyty</h1>
            {renderContent()}
            {!loading && (
                <div className="form-actions">
                    <Link to={backLink.to} className="btn btn--secondary">
                        {backLink.label}
                    </Link>
                </div>
            )}
        </section>
    );
}
