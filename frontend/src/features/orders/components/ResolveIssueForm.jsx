import { useState } from "react";
import api from "../../../shared/api/api";
import { getErrorMessage, getFieldErrors } from "../../../shared/api/errors";
import { FormField } from "../../../shared/components/FormField";
import { todayIso } from "../../../shared/utils/date";

const DECISIONS = [
    ["CLOSED", "Zamknij zlecenie"],
    ["REWORK", "Zleć poprawkę"],
    ["PARTIAL", "Wykonano częściowo"]
];

/** Konsultant rozpatruje wyjaśnienie (P1 = Nie) albo reklamację (P2 = Nie). */
export function ResolveIssueForm({ orderId, onResolved }) {
    const [decision, setDecision] = useState("CLOSED");
    const [note, setNote] = useState("");
    const [reworkDate, setReworkDate] = useState("");
    const [agreedAmount, setAgreedAmount] = useState("");
    const [errors, setErrors] = useState({});
    const [formError, setFormError] = useState("");
    const [submitting, setSubmitting] = useState(false);

    async function handleSubmit(event) {
        event.preventDefault();
        setSubmitting(true);
        setErrors({});
        setFormError("");
        const payload = { decision, note };
        // Pusty string dałby ogólny błąd formatu daty z DRF zamiast "Podaj termin poprawki."
        if (decision === "REWORK" && reworkDate) payload.rework_date = reworkDate;
        if (decision === "PARTIAL" && agreedAmount) payload.agreed_amount = agreedAmount;
        try {
            await api.post(`/consultant/orders/${orderId}/resolve/`, payload);
            onResolved();
        } catch (err) {
            const fieldErrors = getFieldErrors(err);
            setErrors(fieldErrors);
            if (Object.keys(fieldErrors).length === 0) {
                setFormError(getErrorMessage(err, "Nie udało się zapisać decyzji."));
            }
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <form className="orders-box resolve-issue" onSubmit={handleSubmit} noValidate>
            <h2>Rozstrzygnij sprawę</h2>
            {formError && (
                <p className="form-alert" role="alert">
                    {formError}
                </p>
            )}
            <fieldset className="resolve-issue__choices">
                <legend>Decyzja</legend>
                {DECISIONS.map(([value, label]) => (
                    <label key={value}>
                        <input
                            type="radio"
                            name="decision"
                            checked={decision === value}
                            onChange={() => setDecision(value)}
                        />
                        {label}
                    </label>
                ))}
            </fieldset>
            {decision === "PARTIAL" && (
                <FormField
                    id="agreed-amount"
                    label="Uzgodniona kwota (zł)"
                    hint="Mniej niż cena oferty. Obniżka zapisze się jako korekta rozliczenia, prowizja się nie zmienia."
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={agreedAmount}
                    onChange={(event) => setAgreedAmount(event.target.value)}
                    error={errors.agreed_amount}
                />
            )}
            {decision === "REWORK" && (
                <FormField
                    id="rework-date"
                    label="Termin poprawki"
                    hint="Wykonawca dostanie nową wizytę z nowym kodem."
                    type="date"
                    min={todayIso()}
                    value={reworkDate}
                    onChange={(event) => setReworkDate(event.target.value)}
                    error={errors.rework_date}
                />
            )}
            <FormField
                as="textarea"
                id="resolution-note"
                label="Notatka z rozstrzygnięcia"
                hint={
                    decision === "PARTIAL"
                        ? "Opisz, jaki zakres pracy został wykonany."
                        : "Opisz, co ustalono ze zleceniodawcą i wykonawcą."
                }
                rows={4}
                maxLength={2000}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                error={errors.note || errors.decision}
            />
            <div className="form-actions">
                <button type="submit" className="btn btn--primary" disabled={submitting}>
                    {submitting ? "Zapisywanie..." : "Zapisz decyzję"}
                </button>
            </div>
        </form>
    );
}
