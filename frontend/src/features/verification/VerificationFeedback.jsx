export function VerificationFeedback({ success, error, busy, loading, refresh }) {
    return (
        <>
            {success && (
                <p className="verification-success" role="status">
                    {success}
                </p>
            )}
            {error && (
                <div className="form-alert" role="alert">
                    {error}{" "}
                    <button
                        className="btn btn--secondary"
                        type="button"
                        disabled={busy || loading}
                        onClick={refresh}
                    >
                        Odśwież dane
                    </button>
                </div>
            )}
        </>
    );
}

export function VerificationPagination({ pagination, busy, page, changePage }) {
    if (!pagination.next && !pagination.previous) return null;
    return (
        <nav className="verification-actions" aria-label="Strony zgłoszeń">
            <button
                className="btn btn--secondary"
                type="button"
                disabled={!pagination.previous || busy}
                onClick={() => changePage(page - 1)}
            >
                Poprzednia
            </button>
            <span>Strona {page}</span>
            <button
                className="btn btn--secondary"
                type="button"
                disabled={!pagination.next || busy}
                onClick={() => changePage(page + 1)}
            >
                Następna
            </button>
        </nav>
    );
}
