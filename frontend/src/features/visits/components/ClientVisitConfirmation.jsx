import { useState } from "react";
import { getErrorMessage, getFieldErrors } from "../../../shared/api/errors";
import { FormField } from "../../../shared/components/FormField";
import OffersApi from "../../offers/api/offersApi";

const QUESTIONS = {
    P1: "Czy praca została wykonana?",
    P2: "Czy praca została wykonana prawidłowo i nie wymaga poprawek?"
};

const REJECTION_COPY = {
    P1: {
        title: "Przekazanie sprawy do wyjaśnienia",
        intro: "Opisz, co się stało, żeby konsultant mógł szybko wyjaśnić sprawę. Możesz też dodać zdjęcie.",
        label: "Opis sytuacji",
        hint: "Opisz krótko, dlaczego praca nie została wykonana.",
        emptyError: "Opisz, co się stało.",
        submitLabel: "Wyślij do wyjaśnienia",
        photoAlt: "Zdjęcie dołączone do zgłoszenia"
    },
    P2: {
        title: "Zgłoszenie reklamacji",
        intro: "Opisz problem, żeby ułatwić konsultantowi ocenę. Możesz też dodać zdjęcie.",
        label: "Opis reklamacji",
        hint: "Opisz krótko, co wymaga poprawy.",
        emptyError: "Opisz powód reklamacji.",
        submitLabel: "Zgłoś reklamację",
        photoAlt: "Zdjęcie dołączone do reklamacji"
    }
};

function mediaPath(url) {
    return new URL(url, window.location.origin).pathname;
}

// Wynik zgodnie z SC-04: "Nie" na P1 - wyjaśnienie, "Nie" na P2 - reklamacja
function getOutcome(visit) {
    if (visit.p1_answer === false) {
        return "Przekazaliśmy zlecenie konsultantowi do wyjaśnienia. Skontaktuje się z Tobą.";
    }
    if (visit.p2_answer === false) {
        return "Zgłosiliśmy reklamację. Konsultant ją rozpatrzy i skontaktuje się z Tobą.";
    }
    if (visit.p2_answer === true) {
        return "Dziękujemy za potwierdzenie. Zlecenie jest zakończone.";
    }
    return null;
}

export function ClientVisitConfirmation({ visit, onUpdated }) {
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [formOpen, setFormOpen] = useState(false);
    const [description, setDescription] = useState("");
    const [descriptionError, setDescriptionError] = useState("");
    const [photo, setPhoto] = useState(null);
    const [photoError, setPhotoError] = useState("");

    if (visit.status !== "COMPLETED") {
        return null;
    }

    const outcome = getOutcome(visit);
    if (outcome) {
        const rejectedStep =
            visit.p1_answer === false ? "P1" : visit.p2_answer === false ? "P2" : null;
        return (
            <div className="visit-actions" role="status">
                <p>{outcome}</p>
                {rejectedStep && visit.complaint_description && (
                    <p className="visit-complaint__saved">{visit.complaint_description}</p>
                )}
                {rejectedStep && visit.complaint_photo && (
                    <div className="visit-complaint__preview">
                        <img
                            src={mediaPath(visit.complaint_photo)}
                            alt={REJECTION_COPY[rejectedStep].photoAlt}
                        />
                        <a
                            href={mediaPath(visit.complaint_photo)}
                            target="_blank"
                            rel="noreferrer"
                        >
                            Otwórz zdjęcie w pełnym rozmiarze
                        </a>
                    </div>
                )}
            </div>
        );
    }

    const step = visit.p1_answer === true ? "P2" : "P1";
    const copy = REJECTION_COPY[step];

    async function submitAnswer(value, complaintDetails) {
        setSaving(true);
        setError("");
        setDescriptionError("");
        setPhotoError("");
        try {
            onUpdated(await OffersApi.confirmVisit(visit.id, step, value, complaintDetails));
        } catch (requestError) {
            const fieldErrors = getFieldErrors(requestError);
            if (fieldErrors.complaint_description || fieldErrors.complaint_photo) {
                if (fieldErrors.complaint_description) {
                    setDescriptionError(fieldErrors.complaint_description);
                }
                if (fieldErrors.complaint_photo) {
                    setPhotoError("Nie udało się odczytać zdjęcia. Wybierz inny plik.");
                }
            } else {
                setError(getErrorMessage(requestError, "Nie udało się zapisać odpowiedzi."));
            }
        } finally {
            setSaving(false);
        }
    }

    function handleNoClick() {
        setError("");
        setDescriptionError("");
        setPhotoError("");
        setFormOpen(true);
    }

    function handleRejectionSubmit(event) {
        event.preventDefault();
        const trimmedDescription = description.trim();
        if (!trimmedDescription) {
            setDescriptionError(copy.emptyError);
            return;
        }
        submitAnswer(false, {
            complaint_description: trimmedDescription,
            complaint_photo: photo
        });
    }

    if (formOpen) {
        return (
            <form
                className="visit-actions visit-complaint"
                onSubmit={handleRejectionSubmit}
                noValidate
            >
                {error && (
                    <div className="form-alert" role="alert">
                        {error}
                    </div>
                )}
                <p className="visit-actions__question">{copy.title}</p>
                <p>{copy.intro}</p>

                <FormField
                    as="textarea"
                    id="visit-complaint-description"
                    label={copy.label}
                    hint={copy.hint}
                    error={descriptionError}
                    value={description}
                    disabled={saving}
                    onChange={(event) => {
                        setDescription(event.target.value);
                        if (descriptionError) {
                            setDescriptionError("");
                        }
                    }}
                />

                {photo ? (
                    <div className="visit-complaint__photo">
                        <span>
                            Wybrane zdjęcie: <strong>{photo.name}</strong>
                        </span>
                        <button
                            type="button"
                            className="btn btn--secondary"
                            disabled={saving}
                            onClick={() => {
                                setPhoto(null);
                                setPhotoError("");
                            }}
                        >
                            Usuń zdjęcie
                        </button>
                        {photoError && <p className="form-field__error">{photoError}</p>}
                    </div>
                ) : (
                    <FormField
                        id="visit-complaint-photo"
                        label="Zdjęcie"
                        type="file"
                        accept="image/*"
                        optional
                        error={photoError}
                        disabled={saving}
                        onChange={(event) => {
                            setPhoto(event.target.files[0] || null);
                            setPhotoError("");
                        }}
                    />
                )}

                <div className="form-actions">
                    <button type="submit" className="btn btn--primary" disabled={saving}>
                        {saving ? "Wysyłanie..." : copy.submitLabel}
                    </button>
                    <button
                        type="button"
                        className="btn btn--secondary"
                        disabled={saving}
                        onClick={() => {
                            setFormOpen(false);
                            setError("");
                            setDescriptionError("");
                            setPhotoError("");
                        }}
                    >
                        Wróć
                    </button>
                </div>
            </form>
        );
    }

    return (
        <div className="visit-actions" role="group" aria-labelledby="visit-question">
            {error && (
                <div className="form-alert" role="alert">
                    {error}
                </div>
            )}
            <p className="visit-actions__question" id="visit-question">
                {QUESTIONS[step]}
            </p>
            <p>Odpowiedzi nie można później zmienić.</p>
            <div className="form-actions">
                <button
                    type="button"
                    className="btn btn--primary"
                    disabled={saving}
                    onClick={() => submitAnswer(true)}
                >
                    Tak
                </button>
                <button
                    type="button"
                    className="btn btn--secondary"
                    disabled={saving}
                    onClick={handleNoClick}
                >
                    Nie
                </button>
            </div>
            {/* Napisy na przyciskach zostają "Tak"/"Nie", żeby nie mylić, co zostało kliknięte */}
            {saving && <p role="status">Zapisywanie odpowiedzi...</p>}
        </div>
    );
}
