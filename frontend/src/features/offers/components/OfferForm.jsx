import { useEffect, useRef, useState } from "react";
import { getErrorMessage, getFieldErrors } from "../../../shared/api/errors";
import { FormField } from "../../../shared/components/FormField";
import { todayIso } from "../../../shared/utils/date";
import OffersApi from "../api/offersApi";
import { buildOfferPayload, EMPTY_OFFER, OFFER_FIELDS, validateOffer } from "../offerForm";

export function OfferForm({ order, onSubmitted, onCancel }) {
    const [values, setValues] = useState(EMPTY_OFFER);
    const [errors, setErrors] = useState({});
    const [formError, setFormError] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const pendingFocus = useRef("price");
    const formRef = useRef(null);
    const prefix = `offer-${order.id}`;

    // Fokus po otwarciu formularza i na pierwszym błędnym polu po walidacji
    useEffect(() => {
        if (pendingFocus.current) {
            formRef.current?.querySelector(`#${prefix}-${pendingFocus.current}`)?.focus();
            pendingFocus.current = null;
        }
    });

    function fieldProps(name) {
        return {
            id: `${prefix}-${name}`,
            name,
            value: values[name],
            error: errors[name],
            onChange: (event) => {
                const { value } = event.target;
                setValues((current) => ({ ...current, [name]: value }));
                if (errors[name]) {
                    setErrors((current) => ({ ...current, [name]: undefined }));
                }
            }
        };
    }

    function showErrors(nextErrors) {
        setErrors(nextErrors);
        pendingFocus.current = OFFER_FIELDS.find((field) => nextErrors[field]) || null;
    }

    async function handleSubmit(event) {
        event.preventDefault();
        setFormError("");

        const validationErrors = validateOffer(values);
        if (Object.keys(validationErrors).length > 0) {
            showErrors(validationErrors);
            return;
        }

        setErrors({});
        setSubmitting(true);
        try {
            const offer = await OffersApi.submitOffer(order.id, buildOfferPayload(values));
            onSubmitted(order, offer);
        } catch (requestError) {
            const fieldErrors = getFieldErrors(requestError);
            const knownErrors = Object.fromEntries(
                OFFER_FIELDS.filter((field) => fieldErrors[field]).map((field) => [
                    field,
                    fieldErrors[field]
                ])
            );
            showErrors(knownErrors);
            if (Object.keys(knownErrors).length === 0) {
                setFormError(getErrorMessage(requestError, "Nie udało się złożyć oferty."));
            }
            setSubmitting(false);
        }
    }

    return (
        <form
            ref={formRef}
            className="offers-form"
            onSubmit={handleSubmit}
            noValidate
            aria-label={`Oferta: ${order.category_name}, ${order.city}`}
        >
            {formError && (
                <div className="form-alert" role="alert">
                    {formError}
                </div>
            )}

            <div className="offers-form__row">
                <FormField
                    label="Cena (zł)"
                    inputMode="decimal"
                    placeholder="np. 120"
                    autoComplete="off"
                    {...fieldProps("price")}
                />
                <FormField
                    label="Termin"
                    type="date"
                    min={todayIso()}
                    {...fieldProps("proposed_date")}
                />
            </div>

            <FormField
                as="textarea"
                label="Komentarz"
                optional
                hint="Np. co jest wliczone w cenę albo o której godzinie możesz przyjść."
                {...fieldProps("comment")}
            />

            <div className="form-actions">
                <button type="submit" className="btn btn--primary" disabled={submitting}>
                    {submitting ? "Wysyłanie..." : "Wyślij ofertę"}
                </button>
                <button
                    type="button"
                    className="btn btn--secondary"
                    onClick={onCancel}
                    disabled={submitting}
                >
                    Anuluj
                </button>
            </div>
        </form>
    );
}
