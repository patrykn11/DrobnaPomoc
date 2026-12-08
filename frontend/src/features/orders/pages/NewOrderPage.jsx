import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { getErrorMessage, getFieldErrors } from "../../../shared/api/errors";
import "../../../shared/components/Form.css";
import OrdersApi from "../api/ordersApi";
import { OrderForm } from "../components/OrderForm";
import { OrderSummary } from "../components/OrderSummary";
import { buildOrderPayload, EMPTY_ORDER, ORDER_FIELDS, validateOrder } from "../orderForm";
import "./NewOrderPage.css";

const HEADING_ID = "new-order-heading";

const TITLES = {
    form: "Złóż zlecenie",
    summary: "Sprawdź zlecenie",
    sent: "Zlecenie wysłane"
};

function firstErrorId(errors) {
    const field = ORDER_FIELDS.find((name) => errors[name]);
    return field ? `order-${field}` : HEADING_ID;
}

export function NewOrderPage() {
    const [searchParams] = useSearchParams();
    const [values, setValues] = useState(() => ({
        ...EMPTY_ORDER,
        forSomeone: searchParams.get("forSomeone") === "1"
    }));
    const [errors, setErrors] = useState({});
    const [formError, setFormError] = useState("");
    const [step, setStep] = useState("form");
    const [submitting, setSubmitting] = useState(false);
    const [categories, setCategories] = useState(null);
    const [categoriesError, setCategoriesError] = useState("");
    const [loadAttempt, setLoadAttempt] = useState(0);
    const pendingFocus = useRef(null);

    useEffect(() => {
        let active = true;

        OrdersApi.getCategories()
            .then((data) => active && setCategories(data))
            .catch(
                (error) =>
                    active &&
                    setCategoriesError(getErrorMessage(error, "Nie udało się pobrać kategorii."))
            );

        return () => {
            active = false;
        };
    }, [loadAttempt]);

    useEffect(() => {
        if (pendingFocus.current) {
            document.getElementById(pendingFocus.current)?.focus();
            pendingFocus.current = null;
        }
    }, [step, errors]);

    function goTo(nextStep) {
        pendingFocus.current = HEADING_ID;
        setFormError("");
        setStep(nextStep);
    }

    function handleChange(field, value) {
        setValues((current) => ({ ...current, [field]: value }));
        setErrors((current) => ({
            ...current,
            [field]: undefined,
            ...(field === "is_flexible_date" && value ? { requested_date: undefined } : {})
        }));
    }

    function handleFormSubmit(event) {
        event.preventDefault();
        const validationErrors = validateOrder(values);
        setErrors(validationErrors);

        if (Object.keys(validationErrors).length > 0) {
            pendingFocus.current = firstErrorId(validationErrors);
            return;
        }

        goTo("summary");
    }

    async function handleConfirm() {
        setSubmitting(true);
        setFormError("");

        try {
            await OrdersApi.createOrder(buildOrderPayload(values));
            goTo("sent");
        } catch (error) {
            const fieldErrors = getFieldErrors(error);

            if (ORDER_FIELDS.some((field) => fieldErrors[field])) {
                if (fieldErrors.photo) {
                    fieldErrors.photo = "Nie udało się odczytać zdjęcia. Wybierz inny plik.";
                }
                pendingFocus.current = firstErrorId(fieldErrors);
                setErrors(fieldErrors);
                setStep("form");
            } else {
                setFormError(getErrorMessage(error, "Nie udało się wysłać zlecenia."));
            }
        } finally {
            setSubmitting(false);
        }
    }

    function handleNewOrder() {
        setValues((current) => ({ ...EMPTY_ORDER, forSomeone: current.forSomeone }));
        setErrors({});
        goTo("form");
    }

    function handleRetry() {
        setCategoriesError("");
        setLoadAttempt((attempt) => attempt + 1);
    }

    function renderContent() {
        if (step === "sent") {
            return (
                <div className="order-form__section">
                    <p>
                        Zlecenie czeka na oferty wykonawców. Gdy się pojawią, wybierzesz jedną z
                        nich w zakładce „Moje zlecenia”.
                    </p>
                    <div className="form-actions">
                        <Link to="/orders" className="btn btn--primary">
                            Przejdź do moich zleceń
                        </Link>
                        <button
                            type="button"
                            className="btn btn--secondary"
                            onClick={handleNewOrder}
                        >
                            Złóż kolejne zlecenie
                        </button>
                    </div>
                </div>
            );
        }

        if (categoriesError) {
            return (
                <div className="order-form__section">
                    <div className="form-alert" role="alert">
                        {categoriesError}
                    </div>
                    <div className="form-actions">
                        <button type="button" className="btn btn--primary" onClick={handleRetry}>
                            Spróbuj ponownie
                        </button>
                    </div>
                </div>
            );
        }

        if (!categories) {
            return <p role="status">Ładowanie formularza...</p>;
        }

        if (step === "summary") {
            return (
                <OrderSummary
                    values={values}
                    category={categories.find(
                        (category) => String(category.id) === String(values.category)
                    )}
                    submitting={submitting}
                    onBack={() => goTo("form")}
                    onConfirm={handleConfirm}
                />
            );
        }

        return (
            <OrderForm
                values={values}
                errors={errors}
                categories={categories}
                onChange={handleChange}
                onSubmit={handleFormSubmit}
            />
        );
    }

    return (
        <section className="new-order">
            <h1 id={HEADING_ID} tabIndex={-1}>
                {TITLES[step]}
            </h1>

            {formError && (
                <div className="form-alert" role="alert">
                    {formError}
                </div>
            )}

            {renderContent()}
        </section>
    );
}
