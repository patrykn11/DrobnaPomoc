import { useState } from "react";
import { getErrorMessage } from "../../../shared/api/errors";
import OffersApi from "../../offers/api/offersApi";

export function ContractorVisitActions({ visit, onUpdated }) {
    const [codeChecked, setCodeChecked] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    async function run(action, fallback) {
        setSaving(true);
        setError("");
        try {
            onUpdated(await action(visit.id));
        } catch (requestError) {
            setError(getErrorMessage(requestError, fallback));
        } finally {
            setSaving(false);
        }
    }

    if (visit.status !== "SCHEDULED" && visit.status !== "IN_PROGRESS") {
        return null;
    }

    return (
        <div className="visit-actions">
            {error && (
                <div className="form-alert" role="alert">
                    {error}
                </div>
            )}

            {visit.status === "SCHEDULED" ? (
                <>
                    <label className="visit-actions__check">
                        <input
                            type="checkbox"
                            checked={codeChecked}
                            disabled={saving}
                            onChange={(event) => setCodeChecked(event.target.checked)}
                        />
                        Kod został porównany ze zleceniodawcą i jest taki sam.
                    </label>
                    <button
                        type="button"
                        className="btn btn--primary"
                        disabled={!codeChecked || saving}
                        onClick={() => run(OffersApi.startVisit, "Nie udało się rozpocząć wizyty.")}
                    >
                        {saving ? "Zapisywanie..." : "Rozpocznij wizytę"}
                    </button>
                </>
            ) : (
                <>
                    <p>Gdy skończysz pracę, kliknij poniżej. Zleceniodawca potwierdzi wykonanie.</p>
                    <button
                        type="button"
                        className="btn btn--primary"
                        disabled={saving}
                        onClick={() =>
                            run(OffersApi.finishVisit, "Nie udało się zakończyć wizyty.")
                        }
                    >
                        {saving ? "Zapisywanie..." : "Zakończ pracę"}
                    </button>
                </>
            )}
        </div>
    );
}
