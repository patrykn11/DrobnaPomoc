import { labels } from "./verification";

export function ApplicationCard({ application, title, children }) {
    return (
        <article className="verification-card">
            <div className="verification-card-heading">
                <h3>{title}</h3>
                <span className={`verification-badge verification-badge--${application.status.toLowerCase()}`}>
                    {labels[application.status]}
                </span>
            </div>
            <p className="verification-muted">
                Wysłano: {new Date(application.submitted_at).toLocaleString("pl-PL")}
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
                    Rozpatrzono: {new Date(application.reviewed_at).toLocaleString("pl-PL")}
                    {application.reviewed_by ? ` · ${application.reviewed_by}` : ""}
                </p>
            )}
            {application.review_note && (
                <p className="verification-note">Uwagi konsultanta: {application.review_note}</p>
            )}
            {application.revoked_at && (
                <p className="verification-note">
                    Zatwierdzenie cofnięte:{" "}
                    {new Date(application.revoked_at).toLocaleString("pl-PL")}. Powód:{" "}
                    {application.revocation_note}
                </p>
            )}
            {children}
        </article>
    );
}
