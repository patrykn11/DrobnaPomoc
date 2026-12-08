import { useEffect, useState } from "react";
import { Link } from "react-router";
import { getErrorMessage, getFieldErrors } from "../../../shared/api/errors";
import { FormField } from "../../../shared/components/FormField";
import "../../../shared/components/Form.css";
import { formatDate, formatPrice } from "../../../shared/utils/format";
import { todayIso } from "../../../shared/utils/date";
import OrdersApi from "../api/ordersApi";
import { getOrderStatusLabel } from "../constants/orderStatus";
import "./ConsultantPhoneOrdersPage.css";

const EMPTY_FORM = {
    recipient_name: "",
    recipient_phone: "",
    recipient_consent: false,
    category: "",
    description: "",
    requested_date: "",
    street: "",
    building_number: "",
    apartment_number: "",
    postal_code: "",
    city: "",
    quoted_price: ""
};

const REQUIRED_FIELDS = [
    "recipient_name",
    "recipient_phone",
    "category",
    "description",
    "requested_date",
    "street",
    "building_number",
    "postal_code",
    "city",
    "quoted_price"
];

function validate(values) {
    const errors = {};
    for (const field of REQUIRED_FIELDS) {
        if (!String(values[field] ?? "").trim()) {
            errors[field] = "To pole jest wymagane.";
        }
    }
    if (
        values.recipient_phone &&
        !/^\+?[0-9]{9,15}$/.test(values.recipient_phone.replace(/[\s-]/g, ""))
    ) {
        errors.recipient_phone = "Podaj poprawny numer telefonu (9–15 cyfr).";
    }
    if (!values.recipient_consent) {
        errors.recipient_consent = "Potwierdzenie ustnej zgody jest wymagane.";
    }
    if (values.requested_date && values.requested_date < todayIso()) {
        errors.requested_date = "Termin nie może być w przeszłości.";
    }
    if (values.postal_code && !/^\d{2}-\d{3}$/.test(values.postal_code)) {
        errors.postal_code = "Wpisz kod w formacie 00-000.";
    }
    const price = Number(String(values.quoted_price).replace(",", "."));
    if (values.quoted_price && (!Number.isFinite(price) || price < 0.01)) {
        errors.quoted_price = "Cena musi wynosić co najmniej 0,01 zł.";
    }
    return errors;
}

function buildPayload(values) {
    return {
        category: Number(values.category),
        description: values.description.trim(),
        requested_date: values.requested_date,
        street: values.street.trim(),
        building_number: values.building_number.trim(),
        apartment_number: values.apartment_number.trim(),
        postal_code: values.postal_code,
        city: values.city.trim(),
        recipient_name: values.recipient_name.trim(),
        recipient_phone: values.recipient_phone.replace(/[\s-]/g, ""),
        recipient_consent: values.recipient_consent,
        quoted_price: String(values.quoted_price).replace(",", ".")
    };
}

function PhoneOrderForm({ categories, values, errors, onChange, onSubmit }) {
    const field = (name) => ({
        id: `phone-order-${name}`,
        name,
        value: values[name],
        error: errors[name],
        onChange: (event) => onChange(name, event.target.value)
    });

    return (
        <form className="phone-order-form" onSubmit={onSubmit} noValidate>
            <fieldset className="phone-order-section">
                <legend>Dane osoby dzwoniącej</legend>
                <div className="phone-order-grid">
                    <FormField
                        label="Imię i nazwisko"
                        maxLength={150}
                        autoComplete="off"
                        {...field("recipient_name")}
                    />
                    <FormField
                        label="Numer telefonu"
                        type="tel"
                        maxLength={20}
                        autoComplete="tel"
                        {...field("recipient_phone")}
                    />
                </div>
                <label className="phone-order-consent">
                    <input
                        id="phone-order-recipient_consent"
                        type="checkbox"
                        checked={values.recipient_consent}
                        onChange={(event) => onChange("recipient_consent", event.target.checked)}
                        aria-invalid={errors.recipient_consent ? true : undefined}
                        aria-describedby={
                            errors.recipient_consent ? "phone-order-consent-error" : undefined
                        }
                    />
                    Potwierdzam, że osoba dzwoniąca wyraziła ustną zgodę na przekazanie danych i
                    przyjęcie zgłoszenia.
                </label>
                {errors.recipient_consent && (
                    <p className="form-field__error" id="phone-order-consent-error">
                        {errors.recipient_consent}
                    </p>
                )}
            </fieldset>

            <fieldset className="phone-order-section">
                <legend>Szczegóły zlecenia</legend>
                <FormField as="select" label="Kategoria usługi" {...field("category")}>
                    <option value="">Wybierz kategorię</option>
                    {categories.map((category) => (
                        <option key={category.id} value={category.id}>
                            {category.name}
                        </option>
                    ))}
                </FormField>
                <FormField
                    as="textarea"
                    label="Opis problemu"
                    rows={4}
                    maxLength={5000}
                    {...field("description")}
                />
                <div className="phone-order-grid">
                    <FormField
                        label="Ustalona cena (zł)"
                        inputMode="decimal"
                        placeholder="np. 120,00"
                        {...field("quoted_price")}
                    />
                    <FormField
                        label="Preferowany termin"
                        type="date"
                        min={todayIso()}
                        {...field("requested_date")}
                    />
                </div>
            </fieldset>

            <fieldset className="phone-order-section">
                <legend>Adres realizacji</legend>
                <FormField label="Ulica" maxLength={150} {...field("street")} />
                <div className="phone-order-grid">
                    <FormField label="Numer budynku" maxLength={10} {...field("building_number")} />
                    <FormField
                        label="Numer mieszkania"
                        maxLength={10}
                        optional
                        {...field("apartment_number")}
                    />
                </div>
                <div className="phone-order-grid">
                    <FormField
                        label="Kod pocztowy"
                        placeholder="00-000"
                        maxLength={6}
                        {...field("postal_code")}
                        onChange={(event) =>
                            onChange(
                                "postal_code",
                                event.target.value
                                    .replace(/\D/g, "")
                                    .slice(0, 5)
                                    .replace(/^(\d{2})(\d)/, "$1-$2")
                            )
                        }
                    />
                    <FormField label="Miasto" maxLength={100} {...field("city")} />
                </div>
            </fieldset>

            <div className="form-actions">
                <button className="btn btn--primary" type="submit">
                    Sprawdź podsumowanie
                </button>
            </div>
        </form>
    );
}

function PhoneOrderSummary({ values, category, submitting, onBack, onConfirm }) {
    const building = values.apartment_number.trim()
        ? `${values.building_number}/${values.apartment_number}`
        : values.building_number;
    const rows = [
        ["Osoba dzwoniąca", values.recipient_name],
        ["Telefon", values.recipient_phone],
        ["Zgoda ustna", "Potwierdzona"],
        ["Kategoria", category?.name],
        ["Opis", values.description],
        ["Ustalona cena", formatPrice(String(values.quoted_price).replace(",", "."))],
        ["Termin", formatDate(values.requested_date)],
        ["Adres", `${values.street} ${building}, ${values.postal_code} ${values.city}`]
    ];
    return (
        <div className="phone-order-summary">
            <dl className="phone-order-section">
                {rows.map(([label, value]) => (
                    <div className="phone-order-summary-row" key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                    </div>
                ))}
            </dl>
            <div className="form-actions">
                <button
                    className="btn btn--secondary"
                    type="button"
                    onClick={onBack}
                    disabled={submitting}
                >
                    Popraw dane
                </button>
                <button
                    className="btn btn--primary"
                    type="button"
                    onClick={onConfirm}
                    disabled={submitting}
                >
                    {submitting ? "Zapisywanie..." : "Zapisz zlecenie"}
                </button>
            </div>
        </div>
    );
}

function PhoneOrderCard({ order }) {
    const address = [order.street, order.building_number, order.apartment_number]
        .filter(Boolean)
        .join(" ");
    return (
        <article className="phone-order-card">
            <div className="phone-order-card__heading">
                <h2>{order.category_name}</h2>
                <span className="phone-order-status">{getOrderStatusLabel(order.status)}</span>
            </div>
            <p>{order.description}</p>
            <dl className="phone-order-card__meta">
                <div>
                    <dt>Osoba dzwoniąca</dt>
                    <dd>{order.recipient_name}</dd>
                </div>
                <div>
                    <dt>Telefon</dt>
                    <dd>{order.recipient_phone}</dd>
                </div>
                <div>
                    <dt>Termin</dt>
                    <dd>{formatDate(order.requested_date)}</dd>
                </div>
                <div>
                    <dt>Cena</dt>
                    <dd>{formatPrice(order.quoted_price)}</dd>
                </div>
                <div>
                    <dt>Adres</dt>
                    <dd>{`${address}, ${order.postal_code} ${order.city}`}</dd>
                </div>
            </dl>
            <Link
                className="btn btn--secondary"
                to={`/orders/${order.id}`}
                state={{ from: "/consultant/phone-orders" }}
            >
                Szczegóły zlecenia
            </Link>
        </article>
    );
}

export function ConsultantPhoneOrdersPage() {
    const [orders, setOrders] = useState(null);
    const [categories, setCategories] = useState([]);
    const [loadingCategories, setLoadingCategories] = useState(true);
    const [categoriesAttempt, setCategoriesAttempt] = useState(0);
    const [error, setError] = useState("");
    const [categoriesError, setCategoriesError] = useState("");
    const [formOpen, setFormOpen] = useState(false);
    const [step, setStep] = useState("form");
    const [values, setValues] = useState(EMPTY_FORM);
    const [errors, setErrors] = useState({});
    const [submitting, setSubmitting] = useState(false);
    const [reload, setReload] = useState(0);
    const [success, setSuccess] = useState("");

    useEffect(() => {
        let active = true;
        OrdersApi.getCategories()
            .then((data) => {
                if (active) {
                    setCategories(data);
                    setCategoriesError("");
                }
            })
            .catch((failure) => {
                if (active)
                    setCategoriesError(
                        getErrorMessage(failure, "Nie udało się pobrać kategorii usług.")
                    );
            })
            .finally(() => {
                if (active) setLoadingCategories(false);
            });
        return () => {
            active = false;
        };
    }, [categoriesAttempt]);

    useEffect(() => {
        let active = true;

        OrdersApi.getPhoneOrders()
            .then((data) => {
                if (active) {
                    setOrders(data);
                }
            })
            .catch((failure) => {
                if (active) {
                    setError(
                        getErrorMessage(failure, "Nie udało się pobrać zleceń telefonicznych.")
                    );
                }
            });

        return () => {
            active = false;
        };
    }, [reload]);

    function handleRetryCategories() {
        setCategoriesError("");
        setLoadingCategories(true);
        setCategoriesAttempt((attempt) => attempt + 1);
    }

    function changeValue(field, value) {
        setValues((current) => ({ ...current, [field]: value }));
        setErrors((current) => ({ ...current, [field]: undefined }));
    }

    function startNewOrder() {
        setValues(EMPTY_FORM);
        setErrors({});
        setError("");
        setSuccess("");
        setStep("form");
        setFormOpen(true);
    }

    function handleFormSubmit(event) {
        event.preventDefault();
        const nextErrors = validate(values);
        setErrors(nextErrors);
        if (Object.keys(nextErrors).length) return;
        setStep("summary");
    }

    async function handleConfirm() {
        setSubmitting(true);
        setError("");
        try {
            await OrdersApi.createPhoneOrder(buildPayload(values));
            setSuccess("Zlecenie telefoniczne zostało zapisane.");
            setFormOpen(false);
            setValues(EMPTY_FORM);
            setStep("form");
            setReload((value) => value + 1);
        } catch (failure) {
            const fieldErrors = getFieldErrors(failure);
            if (Object.keys(fieldErrors).length) {
                setErrors(fieldErrors);
                setStep("form");
            } else {
                setError(
                    getErrorMessage(failure, "Nie udało się zapisać zlecenia telefonicznego.")
                );
            }
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <section className="consultant-phone-orders">
            <header className="consultant-phone-orders__header">
                <div>
                    <h1>Zlecenia telefoniczne</h1>
                    <p>
                        Przyjmuj zgłoszenia od osób dzwoniących i przeglądaj zlecenia telefoniczne.
                    </p>
                </div>
                {!formOpen && (
                    <button className="btn btn--primary" type="button" onClick={startNewOrder}>
                        + Nowe zlecenie telefoniczne
                    </button>
                )}
            </header>

            {success && (
                <div className="phone-order-success" role="status">
                    {success}
                </div>
            )}
            {error && (
                <div className="form-alert" role="alert">
                    {error}
                </div>
            )}

            {formOpen ? (
                <section className="phone-order-editor">
                    <div className="phone-order-editor__header">
                        <h2>
                            {step === "form"
                                ? "Przyjmij zgłoszenie telefoniczne"
                                : "Sprawdź zgłoszenie"}
                        </h2>
                        <button
                            className="btn btn--secondary"
                            type="button"
                            onClick={() => setFormOpen(false)}
                            disabled={submitting}
                        >
                            Wróć do listy
                        </button>
                    </div>
                    {categoriesError ? (
                        <div className="form-alert" role="alert">
                            <p>{categoriesError}</p>
                            <button
                                className="btn btn--secondary"
                                type="button"
                                onClick={handleRetryCategories}
                                disabled={loadingCategories}
                            >
                                Spróbuj ponownie
                            </button>
                        </div>
                    ) : loadingCategories ? (
                        <p role="status">Ładowanie kategorii...</p>
                    ) : step === "form" ? (
                        <PhoneOrderForm
                            categories={categories}
                            values={values}
                            errors={errors}
                            onChange={changeValue}
                            onSubmit={handleFormSubmit}
                        />
                    ) : (
                        <PhoneOrderSummary
                            values={values}
                            category={categories.find(
                                (item) => String(item.id) === String(values.category)
                            )}
                            submitting={submitting}
                            onBack={() => setStep("form")}
                            onConfirm={handleConfirm}
                        />
                    )}
                </section>
            ) : (
                <section className="phone-order-list" aria-label="Lista zleceń telefonicznych">
                    <div className="phone-order-list__header">
                        <h2>Wszystkie zlecenia telefoniczne</h2>
                        <button
                            className="btn btn--secondary"
                            type="button"
                            onClick={() => {
                                setError("");
                                setReload((value) => value + 1);
                            }}
                        >
                            Odśwież
                        </button>
                    </div>
                    {orders === null && !error ? <p role="status">Ładowanie zleceń...</p> : null}
                    {orders?.length === 0 && <p>Nie ma jeszcze zleceń telefonicznych.</p>}
                    {orders?.length > 0 && (
                        <div className="phone-order-list__items">
                            {orders.map((order) => (
                                <PhoneOrderCard key={order.id} order={order} />
                            ))}
                        </div>
                    )}
                </section>
            )}
        </section>
    );
}
