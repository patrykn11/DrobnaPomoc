import { formatPriceRange } from "../../../shared/utils/format";
import { formatOrderSchedule } from "../constants/orderStatus";

export function OrderSummary({ values, category, submitting, onBack, onConfirm }) {
    const building = values.apartment_number.trim()
        ? `${values.building_number}/${values.apartment_number}`
        : values.building_number;

    const rows = [
        ["Dla kogo", values.forSomeone ? values.recipient_name : "Dla mnie"],
        values.forSomeone && ["Telefon odbiorcy", values.recipient_phone],
        ["Kategoria", category.name],
        ["Szacunkowy koszt", formatPriceRange(category.min_price, category.max_price)],
        ["Opis", values.description],
        values.photo && ["Zdjęcie", values.photo.name],
        ["Termin", formatOrderSchedule(values)],
        ["Adres", `${values.street} ${building}, ${values.postal_code} ${values.city}`]
    ].filter(Boolean);

    return (
        <div className="order-form">
            <dl className="order-form__section order-summary">
                {rows.map(([label, value]) => (
                    <div key={label} className="order-summary__row">
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                    </div>
                ))}
            </dl>

            <div className="form-actions">
                <button
                    type="button"
                    className="btn btn--secondary"
                    onClick={onBack}
                    disabled={submitting}
                >
                    Popraw dane
                </button>
                <button
                    type="button"
                    className="btn btn--primary"
                    onClick={onConfirm}
                    disabled={submitting}
                >
                    {submitting ? "Wysyłanie..." : "Wyślij zlecenie"}
                </button>
            </div>
        </div>
    );
}
