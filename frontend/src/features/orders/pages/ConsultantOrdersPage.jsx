import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { useAuth } from "../../auth/useAuth";
import { hasRole } from "../../auth/roles";
import api from "../../../shared/api/api";
import { getErrorMessage } from "../../../shared/api/errors";
import { formatDate, formatPrice } from "../../../shared/utils/format";
import { OrderStatusBadge } from "../components/OrderStatusBadge";
import { ResolveIssueForm } from "../components/ResolveIssueForm";
import { ContactAttempts } from "../components/ContactAttempts";
import "./OrdersListPage.css";
import "./ConsultantOrdersPage.css";

const filters = [["active", "Trwające"], ["completed", "Zakończone"], ["cancelled", "Anulowane"], ["all", "Wszystkie"]];
const timestamp = (value) => value ? new Date(value).toLocaleString("pl-PL") : "—";
const answer = (value) => value == null ? "Brak odpowiedzi" : value ? "Tak" : "Nie";

function Facts({ rows }) {
    return <dl className="consultant-facts">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || "—"}</dd></div>)}</dl>;
}
function Phone({ number }) {
    return number ? <a href={`tel:${number}`}>{number}</a> : "Brak numeru telefonu";
}
const issueStatuses = ["UNDER_CLARIFICATION", "COMPLAINT"];

function Detail({ order, onChanged }) {
    const accepted = order.offers.find((offer) => offer.accepted);
    return <>
        <Link to="/consultant/orders">← Wszystkie zlecenia</Link>
        <header className="orders-page__header"><h1>Zlecenie #{order.id}</h1><OrderStatusBadge status={order.status} /></header>
        <div className="consultant-contacts">
            <section className="orders-box"><h2>Zleceniodawca</h2><p>{order.client_name}</p><Phone number={order.client_phone} />
                {order.recipient_name && <><h3>Odbiorca usługi</h3><p>{order.recipient_name}</p><Phone number={order.recipient_phone} /></>}
            </section>
            <section className="orders-box"><h2>Wykonawca</h2><p>{order.contractor_name || "Jeszcze nie przypisano"}</p><Phone number={order.contractor_phone} /></section>
        </div>
        {issueStatuses.includes(order.status) && <ResolveIssueForm orderId={order.id} onResolved={onChanged} />}
        <ContactAttempts order={order} onSaved={onChanged} />
        <section className="orders-box"><h2>Informacje o zleceniu</h2><Facts rows={[
            ["Kategoria", order.category_name], ["Opis", order.description],
            ["Preferowany termin", order.is_flexible_date ? "Elastyczny" : formatDate(order.requested_date)],
            ["Pora dnia", { MORNING: "Rano", AFTERNOON: "Po południu", EVENING: "Wieczorem", "": "Dowolna" }[order.preferred_time_of_day]],
            ["Adres", `${order.street} ${order.building_number}${order.apartment_number ? `/${order.apartment_number}` : ""}, ${order.postal_code} ${order.city}`],
            ["Kanał", order.channel === "PHONE" ? "Telefon" : "Aplikacja"],
            ["Kwota zaakceptowanej oferty", accepted ? formatPrice(accepted.price) : "Nie wybrano oferty"],
            ["Kwota ustalona telefonicznie", formatPrice(order.quoted_price)],
            ["Metoda płatności", { CASH: "Gotówka", ONLINE: "Online (symulacja)" }[order.payment_method] || "Nie wybrano"],
            ["Utworzono", timestamp(order.created_at)], ["Ostatnia aktualizacja", timestamp(order.updated_at)]
        ]} />{order.photo && <a href={order.photo} target="_blank" rel="noreferrer">Zobacz zdjęcie zlecenia</a>}</section>
        <section className="orders-box"><h2>Oferty i przebieg realizacji</h2>
            {order.offers.length === 0 && <p>Brak ofert i wizyt.</p>}
            {order.offers.map((offer) => <article className="consultant-offer" key={offer.id}>
                <h3>Oferta #{offer.id} · {offer.contractor_name} · {offer.status}</h3>
                <Facts rows={[["Kwota", formatPrice(offer.price)], ["Termin", formatDate(offer.proposed_date)], ["Komentarz", offer.comment]]} />
                {offer.payments?.length > 0 && <Facts rows={offer.payments.map((payment) => [payment.kind_label, `${formatPrice(payment.amount)} · ${timestamp(payment.created_at)}`])} />}
                {offer.visits.length === 0 && <p>Brak wizyt.</p>}
                {offer.visits.map((visit) => <div className="consultant-visit" key={visit.id}><h4>Wizyta #{visit.id} · {visit.status}</h4><Facts rows={[
                    ["Zaplanowana data", formatDate(visit.scheduled_date)], ["Rozpoczęto", timestamp(visit.started_at)], ["Zakończono", timestamp(visit.finished_at)],
                    ["Czy praca została wykonana?", answer(visit.p1_answer)], ["Odpowiedź o wykonaniu", timestamp(visit.p1_answered_at)],
                    ["Czy praca została wykonana prawidłowo?", answer(visit.p2_answer)], ["Odpowiedź o jakości", timestamp(visit.p2_answered_at)], ["Powód anulowania", visit.cancel_reason], [visit.p1_answer === false ? "Wyjaśnienie niewykonania pracy" : "Opis reklamacji", visit.complaint_description], [visit.p1_answer === false ? "Zdjęcie do wyjaśnienia" : "Zdjęcie reklamacji", visit.complaint_photo && <a href={visit.complaint_photo} target="_blank" rel="noreferrer">Zobacz zdjęcie</a>],
                    ["Rozstrzygnięcie", visit.resolution && `${visit.resolution_label} (${timestamp(visit.resolved_at)})`], ["Notatka konsultanta", visit.resolution_note], ["Uzgodniona kwota", visit.agreed_amount && formatPrice(visit.agreed_amount)]
                ]} /></div>)}
            </article>)}
        </section>
    </>;
}

export function ConsultantOrdersPage() {
    const { user } = useAuth();
    const { id } = useParams();
    const allowed = hasRole(user, "consultant");
    const [group, setGroup] = useState("active");
    const [result, setResult] = useState(null);
    const [error, setError] = useState("");
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        if (!allowed) return;
        let active = true;
        api.get(id ? `/consultant/orders/${id}/` : `/consultant/orders/?group=${group}`)
            .then(({ data }) => {
                if (active) {
                    setResult({ id, group, data });
                    setError("");
                }
            })
            .catch((err) => { if (active) setError(getErrorMessage(err, "Nie udało się pobrać zleceń.")); });
        return () => { active = false; };
    }, [id, group, allowed, attempt]);
    if (!allowed) return <p role="alert">Ta funkcja jest dostępna tylko dla konsultantów.</p>;
    const data = result?.id === id && result?.group === group ? result.data : null;
    return <section className="orders-page consultant-orders">
        {!id && <><h1>Wszystkie zlecenia</h1><div className="orders-filters" role="group" aria-label="Filtruj zlecenia">{filters.map(([value, label]) => <button key={value} className={`orders-filter ${group === value ? "orders-filter--active" : ""}`} aria-pressed={group === value} onClick={() => { setError(""); setGroup(value); }}>{label}</button>)}</div></>}
        {error ? <div role="alert">{error}<button className="btn btn--secondary" onClick={() => { setError(""); setAttempt(attempt + 1); }}>Spróbuj ponownie</button></div>
            : data === null ? <p role="status">Ładowanie zleceń...</p>
            : id ? <Detail order={data} onChanged={() => setAttempt(attempt + 1)} />
            : data.length === 0 ? <p>Brak zleceń w tej grupie.</p>
            : <ul className="orders-list">{data.map((order) => <li className="orders-box" key={order.id}><Link to={`/consultant/orders/${order.id}`}><strong>#{order.id} · {order.category_name}</strong></Link><OrderStatusBadge status={order.status} /><p>{order.description}</p><p>{order.city} · {order.is_flexible_date ? "Elastyczny termin" : formatDate(order.requested_date)} · {order.channel === "PHONE" ? "Telefon" : "Aplikacja"}</p></li>)}</ul>}
    </section>;
}
