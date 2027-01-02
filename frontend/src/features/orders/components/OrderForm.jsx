import { FormField } from "../../../shared/components/FormField";
import { todayIso } from "../../../shared/utils/date";
import { formatPriceRange } from "../../../shared/utils/format";
import { TIME_OF_DAY_OPTIONS } from "../constants/orderStatus";
import { formatPostalCode } from "../orderForm";

export function OrderForm({
    values,
    errors,
    categories,
    recipients = [],
    onChange,
    onSelectRecipient,
    onSubmit
}) {
    const selectedCategory = categories.find(
        (category) => String(category.id) === String(values.category)
    );

    function fieldProps(name) {
        return {
            id: `order-${name}`,
            name,
            value: values[name],
            error: errors[name],
            onChange: (event) => onChange(name, event.target.value)
        };
    }

    return (
        <form className="order-form" onSubmit={onSubmit} noValidate>
            <fieldset className="order-form__section">
                <legend>Dla kogo jest pomoc?</legend>

                <div className="order-form__choices">
                    <label className="order-form__choice">
                        <input
                            type="radio"
                            name="forSomeone"
                            checked={!values.forSomeone}
                            onChange={() => onChange("forSomeone", false)}
                        />
                        Dla mnie
                    </label>
                    <label className="order-form__choice">
                        <input
                            type="radio"
                            name="forSomeone"
                            checked={values.forSomeone}
                            onChange={() => onChange("forSomeone", true)}
                        />
                        Dla bliskiej osoby
                    </label>
                </div>

                {values.forSomeone && (
                    <>
                        {recipients.length > 0 && (
                            <FormField
                                as="select"
                                id="order-saved_recipient"
                                label="Zapisany odbiorca"
                                hint="Wypełni dane odbiorcy i adres. Zgodę potwierdź za każdym razem."
                                optional
                                value=""
                                onChange={(event) => onSelectRecipient(event.target.value)}
                            >
                                <option value="">Wybierz zapisanego odbiorcę</option>
                                {recipients.map((recipient) => (
                                    <option key={recipient.id} value={recipient.id}>
                                        {recipient.name}, {recipient.city}
                                    </option>
                                ))}
                            </FormField>
                        )}

                        <div className="order-form__row">
                            <FormField
                                label="Imię i nazwisko odbiorcy"
                                maxLength={150}
                                autoComplete="off"
                                {...fieldProps("recipient_name")}
                            />
                            <FormField
                                label="Telefon odbiorcy"
                                type="tel"
                                maxLength={20}
                                autoComplete="off"
                                {...fieldProps("recipient_phone")}
                            />
                        </div>

                        <div>
                            <label className="order-form__consent">
                                <input
                                    id="order-recipient_consent"
                                    type="checkbox"
                                    checked={values.recipient_consent}
                                    onChange={(event) =>
                                        onChange("recipient_consent", event.target.checked)
                                    }
                                    aria-invalid={errors.recipient_consent ? true : undefined}
                                    aria-describedby={
                                        errors.recipient_consent
                                            ? "order-recipient_consent-error"
                                            : undefined
                                    }
                                />
                                Odbiorca zgodził się na przekazanie swoich danych i wizytę
                                wykonawcy.
                            </label>
                            {errors.recipient_consent && (
                                <p className="form-field__error" id="order-recipient_consent-error">
                                    {errors.recipient_consent}
                                </p>
                            )}
                        </div>

                        <label className="order-form__consent">
                            <input
                                type="checkbox"
                                checked={values.save_recipient}
                                onChange={(event) =>
                                    onChange("save_recipient", event.target.checked)
                                }
                            />
                            Zapisz dane odbiorcy i adres na przyszłość.
                        </label>
                    </>
                )}
            </fieldset>

            <fieldset className="order-form__section">
                <legend>W czym potrzebna jest pomoc?</legend>

                <FormField as="select" label="Kategoria usługi" {...fieldProps("category")}>
                    <option value="">Wybierz kategorię</option>
                    {categories.map((category) => (
                        <option key={category.id} value={category.id}>
                            {category.name}
                        </option>
                    ))}
                </FormField>

                <p className="order-form__price" aria-live="polite">
                    {selectedCategory && (
                        <>
                            Szacunkowy koszt:{" "}
                            <strong>
                                {formatPriceRange(
                                    selectedCategory.min_price,
                                    selectedCategory.max_price
                                )}
                            </strong>
                            . Dokładną cenę podadzą wykonawcy w ofertach.
                        </>
                    )}
                </p>

                <FormField
                    as="textarea"
                    label="Opis"
                    hint="Nie wpisuj tu adresu ani telefonu. Opis widzą wszyscy wykonawcy."
                    {...fieldProps("description")}
                />

                {values.photo ? (
                    <div className="order-form__photo">
                        <span>
                            Wybrane zdjęcie: <strong>{values.photo.name}</strong>
                        </span>
                        <button
                            id="order-photo"
                            type="button"
                            className="btn btn--secondary"
                            onClick={() => onChange("photo", null)}
                        >
                            Usuń zdjęcie
                        </button>
                        {errors.photo && <p className="form-field__error">{errors.photo}</p>}
                    </div>
                ) : (
                    <FormField
                        id="order-photo"
                        label="Zdjęcie"
                        type="file"
                        accept="image/*"
                        optional
                        error={errors.photo}
                        onChange={(event) => onChange("photo", event.target.files[0] || null)}
                    />
                )}
            </fieldset>

            <fieldset className="order-form__section">
                <legend>Kiedy i gdzie?</legend>

                <label className="order-form__consent">
                    <input
                        id="order-is_flexible_date"
                        type="checkbox"
                        checked={values.is_flexible_date}
                        onChange={(event) => onChange("is_flexible_date", event.target.checked)}
                    />
                    Termin elastyczny (wykonawca może zaproponować inny dzień)
                </label>

                <div className="order-form__row">
                    <FormField
                        label="Termin"
                        type="date"
                        min={todayIso()}
                        optional={values.is_flexible_date}
                        hint={
                            values.is_flexible_date
                                ? "Możesz zostawić puste albo podać orientacyjną datę."
                                : undefined
                        }
                        {...fieldProps("requested_date")}
                    />
                    <FormField
                        as="select"
                        label="Pora dnia"
                        optional
                        {...fieldProps("preferred_time_of_day")}
                    >
                        {TIME_OF_DAY_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                                {option.label}
                            </option>
                        ))}
                    </FormField>
                </div>

                <p className="order-form__note">
                    Pełny adres zobaczy tylko wykonawca, którego wybierzesz. Pozostali widzą samo
                    miasto.
                </p>

                <FormField label="Ulica" maxLength={150} {...fieldProps("street")} />

                <div className="order-form__row">
                    <FormField
                        label="Numer budynku"
                        maxLength={10}
                        {...fieldProps("building_number")}
                    />
                    <FormField
                        label="Numer mieszkania"
                        maxLength={10}
                        optional
                        {...fieldProps("apartment_number")}
                    />
                </div>

                <div className="order-form__row">
                    <FormField
                        label="Kod pocztowy"
                        placeholder="00-000"
                        inputMode="numeric"
                        {...fieldProps("postal_code")}
                        onChange={(event) =>
                            onChange("postal_code", formatPostalCode(event.target.value))
                        }
                    />
                    <FormField label="Miasto" maxLength={100} {...fieldProps("city")} />
                </div>
            </fieldset>

            <div className="form-actions">
                <button type="submit" className="btn btn--primary">
                    Dalej: podsumowanie
                </button>
            </div>
        </form>
    );
}
