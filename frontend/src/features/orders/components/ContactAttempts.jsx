import { useState } from "react";
import api from "../../../shared/api/api";
import { getErrorMessage, getFieldErrors } from "../../../shared/api/errors";
import { FormField } from "../../../shared/components/FormField";

const OUTCOMES = [
    ["NO_ANSWER", "Nie odebrał"],
    ["REACHED", "Rozmowa - zleceniodawca odpowie w aplikacji"],
    ["OTHER", "Inne"]
];

/** Próby kontaktu przy braku odpowiedzi na P1/P2 (WU-30): formularz i historia. */
export function ContactAttempts({ order, onSaved }) {
    const [outcome, setOutcome] = useState("NO_ANSWER");
    const [note, setNote] = useState("");
    const [errors, setErrors] = useState({});
    const [formError, setFormError] = useState("");
    const [saving, setSaving] = useState(false);
    const canRecord = order.status === "AWAITING_ACCEPTANCE";
    const attempts = order.contact_attempts || [];

    if (!canRecord && attempts.length === 0) {
        return null;
    }

    async function handleSubmit(event) {
        event.preventDefault();
        setSaving(true);
        setErrors({});
        setFormError("");
        try {
            await api.post(`/consultant/orders/${order.id}/contact-attempts/`, {
                outcome,
                note
            });
            setNote("");
            onSaved();
        } catch (err) {
            const fieldErrors = getFieldErrors(err);
            setErrors(fieldErrors);
            if (Object.keys(fieldErrors).length === 0) {
                setFormError(getErrorMessage(err, "Nie udało się zapisać próby kontaktu."));
            }
        } finally {
            setSaving(false);
        }
    }

    return (
        <section className="orders-box">
            <h2>Próby kontaktu</h2>
            {canRecord && (
                <form onSubmit={handleSubmit} noValidate>
                    {formError && (
                        <p className="form-alert" role="alert">
                            {formError}
                        </p>
                    )}
                    <fieldset className="resolve-issue__choices">
                        <legend>Wynik</legend>
                        {OUTCOMES.map(([value, label]) => (
                            <label key={value}>
                                <input
                                    type="radio"
                                    name="contact-outcome"
                                    checked={outcome === value}
                                    onChange={() => setOutcome(value)}
                                />
                                {label}
                            </label>
                        ))}
                    </fieldset>
                    <FormField
                        as="textarea"
                        id="contact-note"
                        label="Notatka z próby kontaktu"
                        rows={3}
                        maxLength={2000}
                        value={note}
                        onChange={(event) => setNote(event.target.value)}
                        error={errors.note || errors.outcome}
                    />
                    <div className="form-actions">
                        <button type="submit" className="btn btn--primary" disabled={saving}>
                            {saving ? "Zapisywanie..." : "Zapisz próbę kontaktu"}
                        </button>
                    </div>
                </form>
            )}
            {attempts.length === 0 ? (
                <p>Brak zapisanych prób kontaktu.</p>
            ) : (
                <ul className="contact-attempts">
                    {attempts.map((attempt) => (
                        <li key={attempt.id}>
                            <strong>{attempt.outcome_label}</strong>
                            <p>{attempt.note}</p>
                            <small>
                                {new Date(attempt.created_at).toLocaleString("pl-PL")}
                                {attempt.consultant_name && ` · ${attempt.consultant_name}`}
                            </small>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}
