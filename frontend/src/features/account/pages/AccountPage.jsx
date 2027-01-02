import { useEffect, useState } from "react";
import api from "../../../shared/api/api";
import { getErrorMessage, getFieldErrors } from "../../../shared/api/errors";
import { FormField } from "../../../shared/components/FormField";
import "../../../shared/components/Form.css";
import { useAuth } from "../../auth/useAuth";
import OrdersApi from "../../orders/api/ordersApi";
import "./AccountPage.css";

/** Wspólna obsługa wysyłki formularza: błędy pól, ogólny błąd, komunikat sukcesu. */
function useSubmit() {
    const [errors, setErrors] = useState({});
    const [formError, setFormError] = useState("");
    const [success, setSuccess] = useState("");
    const [saving, setSaving] = useState(false);

    async function submit(action, fallback, successMessage) {
        setSaving(true);
        setErrors({});
        setFormError("");
        setSuccess("");
        try {
            await action();
            setSuccess(successMessage);
            return true;
        } catch (err) {
            const fieldErrors = getFieldErrors(err);
            setErrors(fieldErrors);
            if (Object.keys(fieldErrors).length === 0) {
                setFormError(getErrorMessage(err, fallback));
            }
            return false;
        } finally {
            setSaving(false);
        }
    }

    return { errors, formError, success, saving, submit };
}

function Messages({ formError, success }) {
    return (
        <>
            {formError && (
                <p className="form-alert" role="alert">
                    {formError}
                </p>
            )}
            {success && (
                <p className="account-success" role="status">
                    {success}
                </p>
            )}
        </>
    );
}

function PersonalDataForm({ user, onSaved }) {
    const [values, setValues] = useState({
        first_name: user.first_name || "",
        last_name: user.last_name || "",
        phone_number: user.phone_number || ""
    });
    const { errors, formError, success, saving, submit } = useSubmit();

    function change(field) {
        return (event) => setValues({ ...values, [field]: event.target.value });
    }

    async function handleSubmit(event) {
        event.preventDefault();
        const saved = await submit(
            () => api.patch("/accounts/me/update/", values),
            "Nie udało się zapisać danych.",
            "Dane zostały zapisane."
        );
        if (saved) onSaved();
    }

    return (
        <form className="account-section" onSubmit={handleSubmit} noValidate>
            <h2>Moje dane</h2>
            <Messages formError={formError} success={success} />
            <FormField
                id="first-name"
                label="Imię"
                value={values.first_name}
                onChange={change("first_name")}
                error={errors.first_name}
            />
            <FormField
                id="last-name"
                label="Nazwisko"
                value={values.last_name}
                onChange={change("last_name")}
                error={errors.last_name}
            />
            <FormField
                id="phone-number"
                label="Telefon"
                type="tel"
                value={values.phone_number}
                onChange={change("phone_number")}
                error={errors.phone_number}
                optional
            />
            <FormField
                id="username"
                label="Nazwa użytkownika"
                hint="Służy do logowania, nie można jej zmienić."
                value={user.username}
                readOnly
            />
            <FormField
                id="email"
                label="E-mail"
                hint="Adresu e-mail nie można zmienić."
                value={user.email}
                readOnly
            />
            <div className="form-actions">
                <button type="submit" className="btn btn--primary" disabled={saving}>
                    {saving ? "Zapisywanie..." : "Zapisz dane"}
                </button>
            </div>
        </form>
    );
}

function ChangePasswordForm() {
    const [values, setValues] = useState({ old_password: "", new_password: "" });
    const { errors, formError, success, saving, submit } = useSubmit();

    async function handleSubmit(event) {
        event.preventDefault();
        const saved = await submit(
            () => api.post("/accounts/change-password/", values),
            "Nie udało się zmienić hasła.",
            "Hasło zostało zmienione."
        );
        if (saved) setValues({ old_password: "", new_password: "" });
    }

    return (
        <form className="account-section" onSubmit={handleSubmit} noValidate>
            <h2>Zmiana hasła</h2>
            <Messages formError={formError} success={success} />
            <FormField
                id="old-password"
                label="Obecne hasło"
                type="password"
                autoComplete="current-password"
                value={values.old_password}
                onChange={(event) => setValues({ ...values, old_password: event.target.value })}
                error={errors.old_password}
            />
            <FormField
                id="new-password"
                label="Nowe hasło"
                type="password"
                autoComplete="new-password"
                value={values.new_password}
                onChange={(event) => setValues({ ...values, new_password: event.target.value })}
                error={errors.new_password}
            />
            <div className="form-actions">
                <button type="submit" className="btn btn--primary" disabled={saving}>
                    {saving ? "Zapisywanie..." : "Zmień hasło"}
                </button>
            </div>
        </form>
    );
}

/** Odbiorcy zapisani przy zleceniach dla bliskich (WU-16). */
function SavedRecipientsSection() {
    const [recipients, setRecipients] = useState(null);
    const [error, setError] = useState("");

    useEffect(() => {
        let active = true;
        OrdersApi.getRecipients()
            .then((data) => active && setRecipients(data))
            .catch(
                (err) =>
                    active &&
                    setError(getErrorMessage(err, "Nie udało się pobrać zapisanych odbiorców."))
            );
        return () => {
            active = false;
        };
    }, []);

    async function handleDelete(recipient) {
        setError("");
        try {
            await OrdersApi.deleteRecipient(recipient.id);
            setRecipients((current) => current.filter((item) => item.id !== recipient.id));
        } catch (err) {
            setError(getErrorMessage(err, "Nie udało się usunąć odbiorcy."));
        }
    }

    // Bez zapisanych odbiorców sekcja tylko by przeszkadzała
    if (!error && !recipients?.length) return null;

    return (
        <section className="account-section">
            <h2>Zapisani odbiorcy</h2>
            <Messages formError={error} />
            <ul className="account-recipients">
                {(recipients || []).map((recipient) => (
                    <li key={recipient.id}>
                        <span>
                            {recipient.name}, tel. {recipient.phone}, {recipient.street}{" "}
                            {recipient.building_number}, {recipient.city}
                        </span>
                        <button
                            type="button"
                            className="btn btn--secondary"
                            aria-label={`Usuń odbiorcę ${recipient.name}`}
                            onClick={() => handleDelete(recipient)}
                        >
                            Usuń
                        </button>
                    </li>
                ))}
            </ul>
        </section>
    );
}

function DeleteAccountForm({ onDeleted }) {
    const [password, setPassword] = useState("");
    const { errors, formError, saving, submit } = useSubmit();

    async function handleSubmit(event) {
        event.preventDefault();
        const deleted = await submit(
            () => api.delete("/accounts/me/", { data: { password } }),
            "Nie udało się usunąć konta.",
            ""
        );
        if (deleted) onDeleted();
    }

    return (
        <form className="account-section account-danger" onSubmit={handleSubmit} noValidate>
            <h2>Usunięcie konta</h2>
            <p>
                Usunięcie konta wycofuje zgodę na przetwarzanie danych osobowych. Twoje imię,
                nazwisko, e-mail i telefon zostaną usunięte, a zalogowanie się nie będzie już
                możliwe. Tej operacji nie można cofnąć.
            </p>
            <p>Najpierw zakończ albo anuluj trwające zlecenia.</p>
            <Messages formError={formError} />
            <FormField
                id="delete-password"
                label="Podaj hasło, aby potwierdzić"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                error={errors.password}
            />
            <div className="form-actions">
                <button type="submit" className="btn account-danger__button" disabled={saving}>
                    {saving ? "Usuwanie..." : "Usuń konto"}
                </button>
            </div>
        </form>
    );
}

/** Moje konto: dane, hasło, zapisani odbiorcy i usunięcie konta (WF-02, WU-03, WU-16). */
export function AccountPage() {
    const { user, refreshUser, endSession } = useAuth();

    return (
        <section className="account-page">
            <h1>Moje konto</h1>
            <PersonalDataForm user={user} onSaved={refreshUser} />
            <ChangePasswordForm />
            <SavedRecipientsSection />
            <DeleteAccountForm onDeleted={endSession} />
        </section>
    );
}
