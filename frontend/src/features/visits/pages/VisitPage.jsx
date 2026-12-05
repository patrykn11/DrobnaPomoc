import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { getErrorMessage } from "../../../shared/api/errors";
import "../../../shared/components/Form.css";
import { formatDate, formatPrice } from "../../../shared/utils/format";
import { useAuth } from "../../auth/useAuth";
import OffersApi from "../../offers/api/offersApi";
import "./VisitPage.css";

const VISIT_STATUS_LABELS = {
    SCHEDULED: "Zaplanowana",
    IN_PROGRESS: "W trakcie",
    COMPLETED: "Zakończona",
    CANCELLED: "Anulowana"
};

function formatAddress(visit) {
    const number = visit.apartment_number
        ? `${visit.building_number}/${visit.apartment_number}`
        : visit.building_number;
    return `${visit.street} ${number}, ${visit.postal_code} ${visit.city}`;
}

export function VisitPage() {
    const { id } = useParams();
    const { user } = useAuth();
    const [result, setResult] = useState({ id: null, visit: null, error: "" });

    useEffect(() => {
        let active = true;

        OffersApi.getVisit(id)
            .then((visit) => {
                if (active) {
                    setResult({ id, visit, error: "" });
                }
            })
            .catch((requestError) => {
                if (active) {
                    const error =
                        requestError.response?.status === 404
                            ? "Nie znaleziono wizyty albo nie masz do niej dostępu."
                            : getErrorMessage(requestError, "Nie udało się pobrać wizyty.");
                    setResult({ id, visit: null, error });
                }
            });

        return () => {
            active = false;
        };
    }, [id]);

    const loading = result.id !== id;
    const { visit, error } = result;
    const isContractor = visit && user && visit.contractor === user.id;
    const backLink = isContractor
        ? { to: "/offers/my", label: "Wróć do moich ofert" }
        : { to: visit ? `/orders/${visit.order}` : "/orders", label: "Wróć do zlecenia" };

    function renderContent() {
        if (loading) {
            return <p role="status">Ładowanie wizyty...</p>;
        }

        if (error) {
            return (
                <div className="form-alert" role="alert">
                    {error}
                </div>
            );
        }

        return (
            <>
                <div className="visit-code" aria-labelledby="visit-code-label">
                    <p className="visit-code__label" id="visit-code-label">
                        Kod wizyty
                    </p>
                    <p className="visit-code__value">{visit.code}</p>
                    <p className="visit-code__hint">
                        {isContractor
                            ? "Przy drzwiach poproś o kod i sprawdź, czy jest taki sam jak tutaj."
                            : "Gdy wykonawca przyjdzie, porównajcie kod na głos. Jeśli się nie zgadza, nie wpuszczaj tej osoby i zadzwoń do konsultanta."}
                    </p>
                </div>

                <dl className="visit-details">
                    <div>
                        <dt>Status</dt>
                        <dd>{VISIT_STATUS_LABELS[visit.status] || visit.status}</dd>
                    </div>
                    <div>
                        <dt>Termin</dt>
                        <dd>{formatDate(visit.scheduled_date)}</dd>
                    </div>
                    <div>
                        <dt>Usługa</dt>
                        <dd>{visit.category_name}</dd>
                    </div>
                    <div>
                        <dt>Cena</dt>
                        <dd>{formatPrice(visit.price)}</dd>
                    </div>
                    <div>
                        <dt>Adres</dt>
                        <dd>{formatAddress(visit)}</dd>
                    </div>
                    {!isContractor && (
                        <div>
                            <dt>Wykonawca</dt>
                            <dd>{visit.contractor_name}</dd>
                        </div>
                    )}
                    {visit.recipient_name && (
                        <div>
                            <dt>Odbiorca</dt>
                            <dd>
                                {visit.recipient_name}
                                {visit.recipient_phone && `, tel. ${visit.recipient_phone}`}
                            </dd>
                        </div>
                    )}
                </dl>
            </>
        );
    }

    return (
        <section className="visit-page">
            <h1>Szczegóły wizyty</h1>
            {renderContent()}
            {!loading && (
                <div className="form-actions">
                    <Link to={backLink.to} className="btn btn--secondary">
                        {backLink.label}
                    </Link>
                </div>
            )}
        </section>
    );
}
