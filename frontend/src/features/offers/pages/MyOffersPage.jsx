import { useEffect, useState } from "react";
import { Link } from "react-router";
import { getErrorMessage } from "../../../shared/api/errors";
import "../../../shared/components/Form.css";
import OffersApi from "../api/offersApi";
import { MyOfferCard } from "../components/MyOfferCard";
import "./OffersPages.css";

export function MyOffersPage() {
    const [offers, setOffers] = useState(null);
    const [error, setError] = useState("");
    const [actionError, setActionError] = useState("");
    const [loadAttempt, setLoadAttempt] = useState(0);

    useEffect(() => {
        let active = true;

        OffersApi.getMyOffers()
            .then((data) => {
                if (active) {
                    setOffers(data);
                    setError("");
                }
            })
            .catch((requestError) => {
                if (active) {
                    setError(getErrorMessage(requestError, "Nie udało się pobrać ofert."));
                }
            });

        return () => {
            active = false;
        };
    }, [loadAttempt]);

    function handleRetry() {
        setError("");
        setOffers(null);
        setLoadAttempt((attempt) => attempt + 1);
    }

    async function handleWithdraw(offer) {
        setActionError("");
        try {
            const updated = await OffersApi.withdrawOffer(offer.id);
            setOffers((current) =>
                current.map((item) => (item.id === offer.id ? { ...item, ...updated } : item))
            );
            return true;
        } catch (requestError) {
            setActionError(getErrorMessage(requestError, "Nie udało się wycofać oferty."));
            return false;
        }
    }

    function renderContent() {
        if (error) {
            return (
                <div className="offers-box">
                    <div className="form-alert" role="alert">
                        {error}
                    </div>
                    <div className="form-actions">
                        <button type="button" className="btn btn--primary" onClick={handleRetry}>
                            Spróbuj ponownie
                        </button>
                    </div>
                </div>
            );
        }

        if (offers === null) {
            return (
                <div className="offers-box">
                    <p role="status">Ładowanie ofert...</p>
                </div>
            );
        }

        if (offers.length === 0) {
            return (
                <div className="offers-box">
                    <p>Nie masz jeszcze żadnych ofert.</p>
                    <div className="form-actions">
                        <Link to="/offers/open" className="btn btn--primary">
                            Przeglądaj otwarte zlecenia
                        </Link>
                    </div>
                </div>
            );
        }

        return (
            <ul className="offers-list">
                {offers.map((offer) => (
                    <li key={offer.id}>
                        <MyOfferCard offer={offer} onWithdraw={handleWithdraw} />
                    </li>
                ))}
            </ul>
        );
    }

    return (
        <section className="offers-page">
            <header className="offers-page__header">
                <h1>Moje oferty</h1>
                <p className="offers-page__lead">
                    Gdy zleceniodawca wybierze Twoją ofertę, zobaczysz tu link do wizyty z adresem i
                    kodem.
                </p>
            </header>

            {actionError && (
                <div className="form-alert" role="alert">
                    {actionError}
                </div>
            )}
            {renderContent()}
        </section>
    );
}
