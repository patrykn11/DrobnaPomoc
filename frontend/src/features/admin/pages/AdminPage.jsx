import { useEffect, useState } from "react";
import api from "../../../shared/api/api";
import { getErrorMessage, getFieldErrors } from "../../../shared/api/errors";
import { FormField } from "../../../shared/components/FormField";
import "../../../shared/components/Form.css";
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

/** Panel administratora: stawka prowizji i kategorie usług z widełkami (WF-20, WU-33/34). */
export function AdminPage() {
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
                <p>Zarządzaj stawką prowizji platformy oraz kategoriami usług i widełkami cen.</p>
            </header>

            {error ? (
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
