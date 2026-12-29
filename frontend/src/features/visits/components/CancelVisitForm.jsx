import { useState } from "react";
import { getErrorMessage, getFieldErrors } from "../../../shared/api/errors";
import { FormField } from "../../../shared/components/FormField";
import OffersApi from "../../offers/api/offersApi";

// SC-01 zgłasza zleceniodawca lub konsultant, SC-02 wykonawca
const KINDS = {
    NO_SHOW: {
        button: "Wykonawca nie przyszedł",
        hint: "Opisz krótko, co się stało. Zlecenie wróci do wyboru wykonawcy."
    },
    CANNOT_BE_DONE: {
        button: "Nie da się wykonać pracy",
        hint: "Napisz, dlaczego pracy nie da się wykonać. Prowizja nie zostanie naliczona."
    }
};

export function CancelVisitForm({ visitId, kind, onCancelled }) {
    const [open, setOpen] = useState(false);
    const [reason, setReason] = useState("");
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);
    const { button, hint } = KINDS[kind];

    async function handleSubmit(event) {
        event.preventDefault();
        setSaving(true);
        setError("");
        try {
            onCancelled(await OffersApi.cancelVisit(visitId, { kind, reason }));
        } catch (requestError) {
            const fieldErrors = getFieldErrors(requestError);
            setError(
                fieldErrors.reason ||
                    getErrorMessage(requestError, "Nie udało się anulować wizyty.")
            );
            setSaving(false);
        }
    }

    if (!open) {
        return (
            <div className="form-actions">
                <button type="button" className="btn btn--secondary" onClick={() => setOpen(true)}>
                    {button}
                </button>
            </div>
        );
    }

    return (
        <form className="visit-actions" onSubmit={handleSubmit} noValidate>
            <h2>{button}</h2>
            {error && (
                <div className="form-alert" role="alert">
                    {error}
                </div>
            )}
            <FormField
                as="textarea"
                id="cancel-reason"
                label="Powód"
                hint={hint}
                rows={3}
                maxLength={2000}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
            />
            <div className="form-actions">
                <button type="submit" className="btn btn--primary" disabled={saving}>
                    {saving ? "Zapisywanie..." : "Anuluj wizytę"}
                </button>
                <button
                    type="button"
                    className="btn btn--secondary"
                    disabled={saving}
                    onClick={() => setOpen(false)}
                >
                    Wróć
                </button>
            </div>
        </form>
    );
}
