import { FormField } from "../../shared/components/FormField";

export function ApplicationForm({
    questions,
    profile,
    setProfile,
    answers,
    setAnswers,
    busy,
    submit,
    fieldErrors
}) {
    return (
        <form className="verification-form" onSubmit={submit}>
            <h3>Dane profilu wykonawcy</h3>
            <p>Po akceptacji te dane zostaną zapisane w Twoim profilu.</p>
            <FormField
                id="contractor-city"
                label="Miasto (wymagane)"
                error={fieldErrors.city}
                required
                maxLength={100}
                disabled={busy}
                value={profile.city}
                onChange={(event) => setProfile({ ...profile, city: event.target.value })}
            />
            <FormField
                id="contractor-radius"
                label="Promień dojazdu w km (wymagane)"
                error={fieldErrors.service_radius_km}
                hint="Jak daleko od wskazanego miasta możesz dojechać?"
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
            <FormField
                id="contractor-description"
                label="Opis usług (wymagane)"
                error={fieldErrors.description}
                as="textarea"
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
            {questions.length > 0 && <h3>Pytania weryfikacyjne</h3>}
            {questions.map((question) => (
                <FormField
                    key={question.id}
                    id={`question-${question.id}`}
                    label={question.text}
                    optional={!question.is_required}
                    error={fieldErrors.answers}
                    as="textarea"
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
            ))}
            <button className="btn btn--primary" disabled={busy} type="submit">
                {busy ? "Wysyłanie…" : "Wyślij zgłoszenie"}
            </button>
        </form>
    );
}
