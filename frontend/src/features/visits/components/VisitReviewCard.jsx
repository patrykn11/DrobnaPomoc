import { useState } from "react";
import { getErrorMessage } from "../../../shared/api/errors";
import { FormField } from "../../../shared/components/FormField";
import OffersApi from "../../offers/api/offersApi";
import "./VisitReviewCard.css";

const RATINGS = [
    { value: 1, label: "1 – Bardzo słabo" },
    { value: 2, label: "2 – Słabo" },
    { value: 3, label: "3 – W porządku" },
    { value: 4, label: "4 – Dobrze" },
    { value: 5, label: "5 – Świetnie" }
];

export function VisitReviewCard({
    visitId,
    review,
    contractorName,
    readOnly = false,
    onReviewed
}) {
    const [rating, setRating] = useState(0);
    const [comment, setComment] = useState("");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    if (review) {
        const stars = "★".repeat(review.rating) + "☆".repeat(5 - review.rating);
        return (
            <section className="visit-review visit-review--done" aria-label="Ocena wykonawcy">
                <h2 className="visit-review__title">
                    {readOnly ? "Ocena od zleceniodawcy" : "Twoja ocena wykonawcy"}
                </h2>
                <p className="visit-review__score">
                    <span className="visit-review__stars" aria-hidden="true">
                        {stars}
                    </span>{" "}
                    <strong>{review.rating}/5</strong>
                </p>
                {review.comment && <p className="visit-review__comment">{review.comment}</p>}
            </section>
        );
    }

    if (readOnly || !visitId) {
        return null;
    }

    async function handleSubmit(event) {
        event.preventDefault();
        if (!rating) {
            setError("Wybierz ocenę od 1 do 5.");
            return;
        }

        setSaving(true);
        setError("");
        try {
            const updatedVisit = await OffersApi.reviewVisit(visitId, {
                rating,
                comment: comment.trim()
            });
            onReviewed?.(updatedVisit);
        } catch (requestError) {
            setError(getErrorMessage(requestError, "Nie udało się zapisać oceny."));
            setSaving(false);
        }
    }

    const headingId = `visit-review-heading-${visitId}`;

    return (
        <section className="visit-review" aria-labelledby={headingId}>
            <h2 className="visit-review__title" id={headingId}>
                {contractorName ? `Oceń wykonawcę: ${contractorName}` : "Oceń wykonawcę"}
            </h2>
            <p className="visit-review__hint">
                Twoja ocena pomoże innym osobom wybrać sprawdzonego wykonawcę.
            </p>

            {error && (
                <div className="form-alert" role="alert">
                    {error}
                </div>
            )}

            <form className="visit-review__form" onSubmit={handleSubmit} noValidate>
                <fieldset className="visit-review__fieldset">
                    <legend>Wybierz ocenę (od 1 do 5)</legend>
                    <div className="visit-review__choices">
                        {RATINGS.map((option) => (
                            <label
                                key={option.value}
                                className={`visit-review__choice ${rating === option.value ? "visit-review__choice--selected" : ""}`}
                            >
                                <input
                                    type="radio"
                                    name={`visit-rating-${visitId}`}
                                    value={option.value}
                                    checked={rating === option.value}
                                    disabled={saving}
                                    onChange={() => {
                                        setRating(option.value);
                                        if (error) {
                                            setError("");
                                        }
                                    }}
                                />
                                <span>{option.label}</span>
                            </label>
                        ))}
                    </div>
                </fieldset>

                <FormField
                    as="textarea"
                    id={`visit-review-comment-${visitId}`}
                    label="Komentarz"
                    optional
                    maxLength={1000}
                    hint="Możesz napisać kilka słów o współpracy z wykonawcą."
                    value={comment}
                    disabled={saving}
                    onChange={(event) => setComment(event.target.value)}
                />

                <div className="form-actions">
                    <button type="submit" className="btn btn--primary" disabled={saving}>
                        {saving ? "Wysyłanie..." : "Wyślij ocenę"}
                    </button>
                </div>
            </form>
        </section>
    );
}
