import { useEffect, useState } from "react";
import api from "../../../shared/api/api";
import { getErrorMessage, getFieldErrors } from "../../../shared/api/errors";
import { FormField } from "../../../shared/components/FormField";
import "../../../shared/components/Form.css";
import { useAuth } from "../../auth/useAuth";
import "./AdminPage.css";

function toNullablePrice(value) {
    const trimmed = String(value ?? "").trim();
    return trimmed === "" ? null : trimmed;
}

function CommissionSection({ initialPercent }) {
    const [percent, setPercent] = useState(initialPercent);
    const [errors, setErrors] = useState({});
    const [formError, setFormError] = useState("");
    const [success, setSuccess] = useState("");
    const [saving, setSaving] = useState(false);

    async function handleSubmit(event) {
        event.preventDefault();
        setSaving(true);
        setErrors({});
        setFormError("");
        setSuccess("");
        try {
            const { data } = await api.patch("/admin/settings/", {
                commission_percent: percent
            });
            setPercent(data.commission_percent);
            setSuccess("Stawka prowizji została zapisana.");
        } catch (err) {
            const fieldErrors = getFieldErrors(err);
            setErrors(fieldErrors);
            if (Object.keys(fieldErrors).length === 0) {
                setFormError(getErrorMessage(err, "Nie udało się zapisać stawki prowizji."));
            }
        } finally {
            setSaving(false);
        }
    }

    return (
        <form className="admin-section" onSubmit={handleSubmit} noValidate>
            <h2>Stawka prowizji</h2>
            {formError && (
                <p className="form-alert" role="alert">
                    {formError}
                </p>
            )}
            {success && (
                <p className="admin-status" role="status">
                    {success}
                </p>
            )}
            <FormField
                id="commission-percent"
                label="Prowizja platformy (%)"
                hint="Procent ceny oferty potrącany wykonawcy przy rozliczeniu (0,01–99%)."
                type="number"
                min="0.01"
                max="99"
                step="0.01"
                value={percent}
                onChange={(event) => setPercent(event.target.value)}
                error={errors.commission_percent}
            />
            <div className="form-actions">
                <button type="submit" className="btn btn--primary" disabled={saving}>
                    {saving ? "Zapisywanie..." : "Zapisz stawkę"}
                </button>
            </div>
        </form>
    );
}

function NewCategorySection({ onCreated }) {
    const [values, setValues] = useState({ name: "", min_price: "", max_price: "" });
    const [errors, setErrors] = useState({});
    const [formError, setFormError] = useState("");
    const [success, setSuccess] = useState("");
    const [saving, setSaving] = useState(false);

    async function handleSubmit(event) {
        event.preventDefault();
        setSaving(true);
        setErrors({});
        setFormError("");
        setSuccess("");
        try {
            const { data } = await api.post("/admin/categories/", {
                name: values.name,
                min_price: toNullablePrice(values.min_price),
                max_price: toNullablePrice(values.max_price)
            });
            onCreated(data);
            setValues({ name: "", min_price: "", max_price: "" });
            setSuccess("Kategoria została dodana.");
        } catch (err) {
            const fieldErrors = getFieldErrors(err);
            setErrors(fieldErrors);
            if (Object.keys(fieldErrors).length === 0) {
                setFormError(getErrorMessage(err, "Nie udało się dodać kategorii."));
            }
        } finally {
            setSaving(false);
        }
    }

    return (
        <form className="admin-section" onSubmit={handleSubmit} noValidate>
            <h2>Dodaj kategorię usług</h2>
            {formError && (
                <p className="form-alert" role="alert">
                    {formError}
                </p>
            )}
            {success && (
                <p className="admin-status" role="status">
                    {success}
                </p>
            )}
            <div className="admin-grid">
                <FormField
                    id="new-category-name"
                    label="Nazwa kategorii"
                    value={values.name}
                    onChange={(event) => setValues({ ...values, name: event.target.value })}
                    error={errors.name}
                />
                <FormField
                    id="new-category-min"
                    label="Cena od (zł)"
                    type="number"
                    min="0"
                    step="0.01"
                    optional
                    value={values.min_price}
                    onChange={(event) =>
                        setValues({ ...values, min_price: event.target.value })
                    }
                    error={errors.min_price}
                />
                <FormField
                    id="new-category-max"
                    label="Cena do (zł)"
                    type="number"
                    min="0"
                    step="0.01"
                    optional
                    value={values.max_price}
                    onChange={(event) =>
                        setValues({ ...values, max_price: event.target.value })
                    }
                    error={errors.max_price}
                />
            </div>
            <div className="form-actions">
                <button type="submit" className="btn btn--primary" disabled={saving}>
                    {saving ? "Dodawanie..." : "Dodaj kategorię"}
                </button>
            </div>
        </form>
    );
}

function CategoryRow({ category, onUpdated }) {
    const [values, setValues] = useState({
        name: category.name,
        min_price: category.min_price ?? "",
        max_price: category.max_price ?? ""
    });
    const [errors, setErrors] = useState({});
    const [formError, setFormError] = useState("");
    const [saving, setSaving] = useState(false);

    async function patchCategory(payload, fallback) {
        setSaving(true);
        setErrors({});
        setFormError("");
        try {
            const { data } = await api.patch(`/admin/categories/${category.id}/`, payload);
            onUpdated(data);
            setValues({
                name: data.name,
                min_price: data.min_price ?? "",
                max_price: data.max_price ?? ""
            });
        } catch (err) {
            const fieldErrors = getFieldErrors(err);
            setErrors(fieldErrors);
            if (Object.keys(fieldErrors).length === 0) {
                setFormError(getErrorMessage(err, fallback));
            }
        } finally {
            setSaving(false);
        }
    }

    function handleSave(event) {
        event.preventDefault();
        patchCategory(
            {
                name: values.name,
                min_price: toNullablePrice(values.min_price),
                max_price: toNullablePrice(values.max_price)
            },
            "Nie udało się zapisać kategorii."
        );
    }

    return (
        <li className="admin-category-card">
            <div className="admin-category-card__header">
                <strong>{category.name}</strong>
                <span
                    className={`admin-badge ${
                        category.is_active ? "admin-badge--active" : "admin-badge--inactive"
                    }`}
                >
                    {category.is_active ? "Aktywna" : "Nieaktywna"}
                </span>
            </div>
            {formError && (
                <p className="form-alert" role="alert">
                    {formError}
                </p>
            )}
            <form onSubmit={handleSave} noValidate>
                <div className="admin-grid">
                    <FormField
                        id={`cat-name-${category.id}`}
                        label="Nazwa"
                        value={values.name}
                        onChange={(event) => setValues({ ...values, name: event.target.value })}
                        error={errors.name}
                    />
                    <FormField
                        id={`cat-min-${category.id}`}
                        label="Cena od (zł)"
                        type="number"
                        min="0"
                        step="0.01"
                        optional
                        value={values.min_price}
                        onChange={(event) =>
                            setValues({ ...values, min_price: event.target.value })
                        }
                        error={errors.min_price}
                    />
                    <FormField
                        id={`cat-max-${category.id}`}
                        label="Cena do (zł)"
                        type="number"
                        min="0"
                        step="0.01"
                        optional
                        value={values.max_price}
                        onChange={(event) =>
                            setValues({ ...values, max_price: event.target.value })
                        }
                        error={errors.max_price}
                    />
                </div>
                <div className="form-actions" style={{ marginTop: "14px" }}>
                    <button type="submit" className="btn btn--primary" disabled={saving}>
                        Zapisz
                    </button>
                    <button
                        type="button"
                        className="btn btn--secondary"
                        disabled={saving}
                        onClick={() =>
                            patchCategory(
                                { is_active: !category.is_active },
                                "Nie udało się zmienić statusu kategorii."
                            )
                        }
                    >
                        {category.is_active ? "Wyłącz" : "Włącz"}
                    </button>
                </div>
            </form>
        </li>
    );
}

function UserRow({ account, isSelf, onUpdated }) {
    const [showBlockForm, setShowBlockForm] = useState(false);
    const [reason, setReason] = useState("");
    const [errors, setErrors] = useState({});
    const [rowError, setRowError] = useState("");
    const [saving, setSaving] = useState(false);

    const fullName = [account.first_name, account.last_name].filter(Boolean).join(" ");
    const hasConsultant = account.roles.includes("consultant");
    const hasAdmin = account.roles.includes("admin");
    const hasContractor = account.roles.includes("contractor");

    async function runAction(request, fallback, onSuccess) {
        setSaving(true);
        setErrors({});
        setRowError("");
        try {
            const { data } = await request();
            onUpdated(data);
            onSuccess?.();
        } catch (err) {
            const fieldErrors = getFieldErrors(err);
            setErrors(fieldErrors);
            if (Object.keys(fieldErrors).length === 0) {
                setRowError(getErrorMessage(err, fallback));
            }
        } finally {
            setSaving(false);
        }
    }

    function toggleRole(field, nextValue) {
        runAction(
            () => api.patch(`/admin/users/${account.id}/roles/`, { [field]: nextValue }),
            "Nie udało się zmienić roli użytkownika."
        );
    }

    function handleBlock(event) {
        event.preventDefault();
        runAction(
            () => api.post(`/admin/users/${account.id}/block/`, { reason }),
            "Nie udało się zablokować konta.",
            () => {
                setShowBlockForm(false);
                setReason("");
            }
        );
    }

    return (
        <li className="admin-category-card">
            <div className="admin-category-card__header">
                <div>
                    <strong>{fullName || account.username}</strong>{" "}
                    <span className="admin-user-meta">(@{account.username})</span>
                </div>
                <span
                    className={`admin-badge ${
                        account.is_blocked ? "admin-badge--blocked" : "admin-badge--active"
                    }`}
                >
                    {account.is_blocked ? "Zablokowane" : "Aktywne"}
                </span>
            </div>
            <p className="admin-user-meta">
                {account.email}
                {account.phone_number ? ` · ${account.phone_number}` : ""}
                {hasContractor ? " · Zweryfikowany wykonawca" : ""}
            </p>
            {rowError && (
                <p className="form-alert" role="alert">
                    {rowError}
                </p>
            )}
            <div className="admin-roles">
                <label>
                    <input
                        type="checkbox"
                        checked={hasConsultant}
                        disabled={saving}
                        onChange={(event) => toggleRole("is_consultant", event.target.checked)}
                    />
                    Konsultant
                </label>
                <label>
                    <input
                        type="checkbox"
                        checked={hasAdmin}
                        disabled={saving || isSelf}
                        onChange={(event) => toggleRole("is_admin", event.target.checked)}
                    />
                    Administrator{isSelf ? " (własne konto)" : ""}
                </label>
            </div>

            {account.is_blocked ? (
                <>
                    <p className="admin-block-reason">
                        <strong>Powód blokady:</strong> {account.blocked_reason}
                    </p>
                    <div className="form-actions">
                        <button
                            type="button"
                            className="btn btn--secondary"
                            disabled={saving}
                            onClick={() =>
                                runAction(
                                    () => api.post(`/admin/users/${account.id}/unblock/`),
                                    "Nie udało się odblokować konta."
                                )
                            }
                        >
                            Odblokuj konto
                        </button>
                    </div>
                </>
            ) : !isSelf && showBlockForm ? (
                <form onSubmit={handleBlock} noValidate>
                    <FormField
                        as="textarea"
                        id={`block-reason-${account.id}`}
                        label="Powód blokady"
                        hint="Użytkownik zobaczy ten powód po zalogowaniu wraz z numerem do konsultanta."
                        rows={2}
                        value={reason}
                        onChange={(event) => setReason(event.target.value)}
                        error={errors.reason}
                    />
                    <div className="form-actions" style={{ marginTop: "12px" }}>
                        <button type="submit" className="btn btn--danger" disabled={saving}>
                            Potwierdź blokadę
                        </button>
                        <button
                            type="button"
                            className="btn btn--secondary"
                            disabled={saving}
                            onClick={() => {
                                setShowBlockForm(false);
                                setErrors({});
                            }}
                        >
                            Anuluj
                        </button>
                    </div>
                </form>
            ) : (
                !isSelf && (
                    <div className="form-actions">
                        <button
                            type="button"
                            className="btn btn--secondary"
                            disabled={saving}
                            onClick={() => setShowBlockForm(true)}
                        >
                            Zablokuj konto
                        </button>
                    </div>
                )
            )}
        </li>
    );
}

function UsersSection() {
    const { user: currentUser } = useAuth();
    const [users, setUsers] = useState(null);
    const [query, setQuery] = useState("");
    const [error, setError] = useState("");
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let active = true;
        api.get("/admin/users/")
            .then(({ data }) => {
                if (active) {
                    setUsers(data);
                    setError("");
                }
            })
            .catch((err) => {
                if (active) {
                    setError(getErrorMessage(err, "Nie udało się pobrać listy użytkowników."));
                }
            });
        return () => {
            active = false;
        };
    }, [attempt]);

    if (error) {
        return (
            <div className="form-alert" role="alert">
                <p>{error}</p>
                <button
                    type="button"
                    className="btn btn--secondary"
                    onClick={() => setAttempt((current) => current + 1)}
                >
                    Spróbuj ponownie
                </button>
            </div>
        );
    }

    if (users === null) {
        return <p role="status">Ładowanie użytkowników...</p>;
    }

    const needle = query.trim().toLowerCase();
    const filtered = needle
        ? users.filter((item) =>
              [item.username, item.email, item.first_name, item.last_name, item.phone_number]
                  .filter(Boolean)
                  .some((field) => field.toLowerCase().includes(needle))
          )
        : users;

    return (
        <section className="admin-section" aria-labelledby="users-heading">
            <h2 id="users-heading">Użytkownicy, role i blokady</h2>
            <FormField
                id="admin-user-search"
                label="Szukaj użytkownika"
                placeholder="Imię, nazwisko, login, e-mail lub telefon"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
            />
            {filtered.length === 0 ? (
                <p>Brak użytkowników pasujących do wyszukiwania.</p>
            ) : (
                <ul className="admin-category-list">
                    {filtered.map((account) => (
                        <UserRow
                            key={account.id}
                            account={account}
                            isSelf={currentUser?.id === account.id}
                            onUpdated={(updated) =>
                                setUsers((prev) =>
                                    prev.map((item) => (item.id === updated.id ? updated : item))
                                )
                            }
                        />
                    ))}
                </ul>
            )}
        </section>
    );
}

/** Panel administratora: prowizja, kategorie i widełki, role oraz blokady kont (WF-20). */
export function AdminPage() {
    const [tab, setTab] = useState("settings");
    const [settings, setSettings] = useState(null);
    const [categories, setCategories] = useState(null);
    const [error, setError] = useState("");
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let active = true;
        Promise.all([api.get("/admin/settings/"), api.get("/admin/categories/")])
            .then(([settingsRes, categoriesRes]) => {
                if (active) {
                    setSettings(settingsRes.data);
                    setCategories(categoriesRes.data);
                    setError("");
                }
            })
            .catch((err) => {
                if (active) {
                    setError(
                        getErrorMessage(err, "Nie udało się wczytać panelu administratora.")
                    );
                }
            });
        return () => {
            active = false;
        };
    }, [attempt]);

    function handleCreated(created) {
        setCategories((prev) =>
            [...prev, created].sort((a, b) => a.name.localeCompare(b.name, "pl"))
        );
    }

    function handleUpdated(updated) {
        setCategories((prev) =>
            prev
                .map((item) => (item.id === updated.id ? updated : item))
                .sort((a, b) => a.name.localeCompare(b.name, "pl"))
        );
    }

    return (
        <section className="admin-page">
            <header>
                <h1>Panel administratora</h1>
                <p>
                    Zarządzaj stawką prowizji, kategoriami usług oraz rolami i blokadami kont.
                </p>
            </header>

            <div className="admin-tabs" role="group" aria-label="Sekcje panelu administratora">
                <button
                    type="button"
                    className={`admin-tab ${tab === "settings" ? "admin-tab--active" : ""}`}
                    aria-pressed={tab === "settings"}
                    onClick={() => setTab("settings")}
                >
                    Prowizja i kategorie
                </button>
                <button
                    type="button"
                    className={`admin-tab ${tab === "users" ? "admin-tab--active" : ""}`}
                    aria-pressed={tab === "users"}
                    onClick={() => setTab("users")}
                >
                    Użytkownicy i role
                </button>
            </div>

            {tab === "users" ? (
                <UsersSection />
            ) : error ? (
                <div className="form-alert" role="alert">
                    <p>{error}</p>
                    <button
                        type="button"
                        className="btn btn--secondary"
                        onClick={() => setAttempt((current) => current + 1)}
                    >
                        Spróbuj ponownie
                    </button>
                </div>
            ) : settings === null || categories === null ? (
                <p role="status">Ładowanie panelu administratora...</p>
            ) : (
                <>
                    <CommissionSection initialPercent={settings.commission_percent} />
                    <NewCategorySection onCreated={handleCreated} />
                    <section className="admin-section" aria-labelledby="categories-heading">
                        <h2 id="categories-heading">Kategorie i widełki cenowe</h2>
                        <ul className="admin-category-list">
                            {categories.map((category) => (
                                <CategoryRow
                                    key={category.id}
                                    category={category}
                                    onUpdated={handleUpdated}
                                />
                            ))}
                        </ul>
                    </section>
                </>
            )}
        </section>
    );
}
