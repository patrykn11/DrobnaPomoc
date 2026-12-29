import { formatPrice } from "../../../shared/utils/format";

const PAYMENT_METHOD_NAMES = { CASH: "Gotówka", ONLINE: "Online (symulacja)" };

/** Symulowane rozliczenia zlecenia (WF-13): co i kiedy zostało rozliczone. */
export function PaymentsList({ paymentMethod, payments }) {
    if (!paymentMethod) {
        return null;
    }

    return (
        <section className="visit-payments" aria-labelledby="visit-payments-title">
            <h2 id="visit-payments-title">Rozliczenia</h2>
            <p>
                Forma płatności: <strong>{PAYMENT_METHOD_NAMES[paymentMethod]}</strong>
            </p>
            {payments?.length ? (
                <ul>
                    {payments.map((payment) => (
                        <li key={payment.id}>
                            <span>{payment.kind_label}</span>
                            <strong>{formatPrice(payment.amount)}</strong>
                            <small>{new Date(payment.created_at).toLocaleString("pl-PL")}</small>
                        </li>
                    ))}
                </ul>
            ) : (
                <p>Brak rozliczeń.</p>
            )}
        </section>
    );
}
