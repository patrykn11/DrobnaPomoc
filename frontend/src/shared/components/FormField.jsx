import "./Form.css";

export function FormField({
    as: Control = "input",
    id,
    label,
    hint,
    error,
    optional = false,
    children,
    ...controlProps
}) {
    const hintId = hint ? `${id}-hint` : null;
    const errorId = error ? `${id}-error` : null;
    const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

    return (
        <div className="form-field">
            <label htmlFor={id}>
                {label}
                {optional && <span className="form-field__optional"> (opcjonalnie)</span>}
            </label>

            {hint && (
                <p className="form-field__hint" id={hintId}>
                    {hint}
                </p>
            )}

            <Control
                id={id}
                className="form-field__control"
                aria-invalid={error ? true : undefined}
                aria-describedby={describedBy}
                {...controlProps}
            >
                {children}
            </Control>

            {error && (
                <p className="form-field__error" id={errorId}>
                    {error}
                </p>
            )}
        </div>
    );
}
