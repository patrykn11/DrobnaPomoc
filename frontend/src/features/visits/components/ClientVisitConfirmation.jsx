import { useState } from "react";
import { getErrorMessage } from "../../../shared/api/errors";
import OffersApi from "../../offers/api/offersApi";

const QUESTIONS = {
    P1: "Czy praca została wykonana?",
    P2: "Czy praca została wykonana prawidłowo i nie wymaga poprawek?"
};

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

    if (visit.status !== "COMPLETED") {
        return null;
    }

    const outcome = getOutcome(visit);
    if (outcome) {
        return (
            <div className="visit-actions" role="status">
                <p>{outcome}</p>
            </div>
        );
    }

    const step = visit.p1_answer === true ? "P2" : "P1";

    async function answer(value) {
        setSaving(true);
        setError("");
        try {
            onUpdated(await OffersApi.confirmVisit(visit.id, step, value));
        } catch (requestError) {
            setError(getErrorMessage(requestError, "Nie udało się zapisać odpowiedzi."));
        } finally {
            setSaving(false);
        }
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
                    onClick={() => answer(true)}
                >
                    Tak
                </button>
                <button
                    type="button"
                    className="btn btn--secondary"
                    disabled={saving}
                    onClick={() => answer(false)}
                >
                    Nie
                </button>
            </div>
            {/* Napisy na przyciskach zostają "Tak"/"Nie", żeby nie mylić, co zostało kliknięte */}
            {saving && <p role="status">Zapisywanie odpowiedzi...</p>}
        </div>
    );
}
