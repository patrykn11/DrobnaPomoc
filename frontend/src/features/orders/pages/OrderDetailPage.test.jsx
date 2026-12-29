import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import api from "../../../shared/api/api";
import { AuthContext } from "../../auth/context";
import { OrderDetailPage } from "./OrderDetailPage";

vi.mock("../../../shared/api/api", () => ({
    default: {
        get: vi.fn(),
        post: vi.fn()
    }
}));

const AUTHOR_USER = { id: 1, username: "jan", first_name: "Jan", last_name: "Kowalski" };
const CONTRACTOR_USER = { id: 2, username: "adam", first_name: "Adam", last_name: "Nowak" };

const BASE_ORDER = {
    id: 10,
    created_by: 1,
    category: 1,
    category_name: "Hydraulika",
    description: "Cieknący kran w kuchni",
    requested_date: "2026-12-10",
    street: "Puławska",
    building_number: "15",
    apartment_number: "4",
    postal_code: "02-515",
    city: "Warszawa",
    photo: null,
    channel: "WEB",
    recipient_name: "Babcia Zofia",
    recipient_phone: "600700800",
    recipient_consent: true,
    payment_method: null,
    contractor: null,
    contractor_name: null,
    status: "AWAITING_OFFERS",
    created_at: "2026-12-01T10:00:00Z",
    updated_at: "2026-12-01T10:00:00Z"
};

const SAMPLE_OFFERS = [
    {
        id: 21,
        order: 10,
        contractor: 2,
        contractor_name: "Adam Nowak",
        price: "180.00",
        proposed_date: "2026-12-10",
        comment: "Mogę przyjechać rano.",
        status: "SUBMITTED",
        created_at: "2026-12-02T09:00:00Z",
        visit_id: null
    },
    {
        id: 22,
        order: 10,
        contractor: 3,
        contractor_name: "Piotr Zieliński",
        price: "210.00",
        proposed_date: "2026-12-11",
        comment: "",
        status: "SUBMITTED",
        created_at: "2026-12-02T10:00:00Z",
        visit_id: null
    }
];

function renderPage(user = AUTHOR_USER, orderId = "10", initialEntry = `/orders/${orderId}`) {
    return render(
        <AuthContext.Provider value={{ user, isAuthenticated: true, isLoading: false }}>
            <MemoryRouter initialEntries={[initialEntry]}>
                <Routes>
                    <Route path="/orders/:id" element={<OrderDetailPage />} />
                    <Route path="/consultant/phone-orders/:id" element={<OrderDetailPage />} />
                </Routes>
            </MemoryRouter>
        </AuthContext.Provider>
    );
}

describe("OrderDetailPage", () => {
    afterEach(() => {
        cleanup();
        vi.resetAllMocks();
    });

    it("pokazuje komunikat 404 gdy zlecenie nie istnieje lub należy do kogoś innego", async () => {
        api.get.mockRejectedValueOnce({ response: { status: 404, data: {} } });

        renderPage();

        expect(
            await screen.findByRole("heading", { name: "Nie znaleziono zlecenia" })
        ).toBeInTheDocument();
        expect(screen.getAllByRole("link", { name: /Wróć do moich zleceń/i })[0]).toHaveAttribute(
            "href",
            "/orders"
        );
    });

    it("wyświetla dane zlecenia z adresem, przycisk Anuluj i listę ofert", async () => {
        api.get
            .mockResolvedValueOnce({ data: BASE_ORDER })
            .mockResolvedValueOnce({ data: SAMPLE_OFFERS });

        renderPage();

        expect(await screen.findByRole("heading", { name: "Hydraulika" })).toBeInTheDocument();
        expect(screen.getByText("Oczekuje na oferty")).toBeInTheDocument();
        expect(screen.getByText("Puławska 15/4, 02-515 Warszawa")).toBeInTheDocument();
        expect(screen.getByText("Babcia Zofia")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Anuluj zlecenie" })).toBeInTheDocument();

        expect(await screen.findByText("Adam Nowak")).toBeInTheDocument();
        expect(screen.getByText("180 zł")).toBeInTheDocument();
        expect(screen.getByText("Mogę przyjechać rano.")).toBeInTheDocument();
        expect(screen.getAllByRole("button", { name: "Wybierz" })).toHaveLength(2);
    });

    it("ukrywa przycisk Anuluj gdy status zlecenia na to nie pozwala", async () => {
        api.get
            .mockResolvedValueOnce({
                data: {
                    ...BASE_ORDER,
                    status: "ASSIGNED",
                    contractor: 2,
                    contractor_name: "Adam Nowak"
                }
            })
            .mockResolvedValueOnce({
                data: [{ ...SAMPLE_OFFERS[0], status: "ACCEPTED", visit_id: 99 }]
            });

        renderPage();

        expect(await screen.findByText("Przypisane")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Anuluj zlecenie" })).not.toBeInTheDocument();
        expect(await screen.findByRole("link", { name: "Przejdź do wizyty" })).toHaveAttribute(
            "href",
            "/visits/99"
        );
    });

    it("anuluje zlecenie dopiero po potwierdzeniu i aktualizuje status", async () => {
        api.get
            .mockResolvedValueOnce({ data: BASE_ORDER })
            .mockResolvedValueOnce({ data: SAMPLE_OFFERS });
        api.post.mockResolvedValueOnce({
            data: { ...BASE_ORDER, status: "CANCELLED" }
        });

        renderPage();
        await screen.findByText("Adam Nowak");

        fireEvent.click(screen.getByRole("button", { name: "Anuluj zlecenie" }));
        expect(api.post).not.toHaveBeenCalled();
        expect(screen.getByText(/Czy na pewno chcesz anulować to zlecenie/i)).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Tak, anuluj zlecenie" }));

        await waitFor(() => expect(api.post).toHaveBeenCalledWith("/orders/10/cancel/"));
        expect(await screen.findByText("Anulowane")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Anuluj zlecenie" })).not.toBeInTheDocument();
    });

    it("akceptuje ofertę i pokazuje wizytę nawet gdy odświeżenie danych się nie uda", async () => {
        api.get
            .mockResolvedValueOnce({ data: BASE_ORDER })
            .mockResolvedValueOnce({ data: SAMPLE_OFFERS })
            .mockRejectedValueOnce(new Error("Network Error"))
            .mockRejectedValueOnce(new Error("Network Error"));
        api.post.mockResolvedValueOnce({
            data: { offer: { ...SAMPLE_OFFERS[0], status: "ACCEPTED" }, visit_id: 55 }
        });

        renderPage();
        await screen.findByText("Adam Nowak");

        fireEvent.click(screen.getAllByRole("button", { name: "Wybierz" })[0]);
        expect(api.post).not.toHaveBeenCalled();
        expect(screen.getByLabelText("Płatność online (symulacja)")).toBeEnabled();

        fireEvent.click(screen.getByRole("button", { name: "Potwierdź wybór" }));

        await waitFor(() =>
            expect(api.post).toHaveBeenCalledWith("/offers/21/accept/", {
                payment_method: "CASH"
            })
        );

        const link = await screen.findByRole("link", { name: "Przejdź do wizyty" });
        expect(link).toHaveAttribute("href", "/visits/55");
        await waitFor(() => expect(api.get).toHaveBeenCalledTimes(4));
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        expect(screen.getByText("Przypisane")).toBeInTheDocument();
        expect(screen.getByText("Zaakceptowana")).toBeInTheDocument();
        expect(screen.getByText("Odrzucona")).toBeInTheDocument();
    });

    it("nie pobiera listy ofert ani nie pokazuje Anuluj gdy zlecenie ogląda przypisany wykonawca", async () => {
        api.get.mockResolvedValueOnce({
            data: {
                ...BASE_ORDER,
                status: "ASSIGNED",
                contractor: 2,
                contractor_name: "Adam Nowak"
            }
        });

        renderPage(CONTRACTOR_USER);

        expect(await screen.findByRole("heading", { name: "Hydraulika" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Anuluj zlecenie" })).not.toBeInTheDocument();
        expect(
            screen.queryByRole("heading", { name: "Oferty wykonawców" })
        ).not.toBeInTheDocument();
        expect(api.get).toHaveBeenCalledTimes(1);
        expect(api.get).toHaveBeenCalledWith("/orders/10/");
    });
    it("pozwala każdemu konsultantowi wybrać ofertę przy zleceniu telefonicznym", async () => {
        // Zlecenie przyjął inny konsultant (created_by: 1)
        const consultant = {
            id: 3,
            username: "konsultant",
            roles: ["client", "consultant"]
        };
        api.get
            .mockResolvedValueOnce({
                data: {
                    ...BASE_ORDER,
                    channel: "PHONE",
                    // Taki status backend nadaje zleceniom telefonicznym
                    status: "AWAITING_CONTRACTOR",
                    created_by: 1
                }
            })
            .mockResolvedValueOnce({ data: SAMPLE_OFFERS });

        renderPage(consultant, "10", "/consultant/phone-orders/10");

        expect(await screen.findAllByRole("button", { name: "Wybierz" })).toHaveLength(2);
        expect(api.get).toHaveBeenCalledWith("/orders/10/offers/");
        expect(
            screen.getByRole("link", { name: /Wróć do zleceń telefonicznych/i })
        ).toHaveAttribute("href", "/consultant/phone-orders");
    });

    it("po bezpośrednim otwarciu zlecenia telefonicznego konsultant wraca do listy telefonicznej", async () => {
        const consultant = {
            id: 3,
            username: "konsultant",
            roles: ["client", "consultant"]
        };
        // Strona może pobrać zlecenie ponownie po przekierowaniu, a konsultant dostaje też oferty
        api.get.mockImplementation((url) =>
            Promise.resolve({
                data: url.endsWith("/offers/")
                    ? []
                    : { ...BASE_ORDER, channel: "PHONE", created_by: 1 }
            })
        );

        renderPage(consultant);

        const backLink = await screen.findByRole("link", {
            name: /Wróć do zleceń telefonicznych/i
        });

        expect(backLink).toHaveAttribute("href", "/consultant/phone-orders");
    });

    it("klient nadal wraca do swoich zleceń", async () => {
        api.get
            .mockResolvedValueOnce({ data: BASE_ORDER })
            .mockResolvedValueOnce({ data: SAMPLE_OFFERS });

        renderPage();

        const backLink = await screen.findByRole("link", {
            name: /Wróć do moich zleceń/i
        });

        expect(backLink).toHaveAttribute("href", "/orders");
    });

    it.each([
        ["IN_PROGRESS", /jest na miejscu — wizyta trwa/i, "Zobacz wizytę"],
        ["AWAITING_ACCEPTANCE", /Potwierdź wykonanie pracy/i, "Potwierdź wykonanie pracy"],
        ["UNDER_CLARIFICATION", /do wyjaśnienia/i, "Zobacz wizytę"],
        ["COMPLAINT", /Zgłoszono reklamację/i, "Zobacz wizytę"]
    ])("pokazuje baner dopasowany do statusu %s", async (status, message, cta) => {
        api.get
            .mockResolvedValueOnce({
                data: {
                    ...BASE_ORDER,
                    status,
                    contractor: 2,
                    contractor_name: "Adam Nowak"
                }
            })
            .mockResolvedValueOnce({
                data: [{ ...SAMPLE_OFFERS[0], status: "ACCEPTED", visit_id: 99 }]
            });

        renderPage();

        const banner = await screen.findByRole("status", { name: "Status wizyty" });
        expect(banner).toHaveTextContent(message);
        expect(screen.getByRole("link", { name: cta })).toHaveAttribute("href", "/visits/99");
    });

    it("pozwala zleceniodawcy ocenić wykonawcę po zakończeniu zlecenia", async () => {
        api.get
            .mockResolvedValueOnce({
                data: {
                    ...BASE_ORDER,
                    status: "COMPLETED",
                    contractor: 2,
                    contractor_name: "Adam Nowak",
                    review: null,
                    can_review: true
                }
            })
            .mockResolvedValueOnce({
                data: [{ ...SAMPLE_OFFERS[0], status: "ACCEPTED", visit_id: 99 }]
            });
        api.post.mockResolvedValueOnce({
            data: {
                id: 99,
                review: { id: 1, rating: 5, comment: "Świetna robota!", created_at: "2026-12-10" }
            }
        });

        renderPage();

        expect(
            await screen.findByRole("heading", { name: "Oceń wykonawcę: Adam Nowak" })
        ).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Wyślij ocenę" }));
        expect(screen.getByRole("alert")).toHaveTextContent("Wybierz ocenę od 1 do 5.");
        expect(api.post).not.toHaveBeenCalled();

        fireEvent.click(screen.getByLabelText("5 – Świetnie"));
        fireEvent.change(screen.getByLabelText(/^Komentarz/), {
            target: { value: "Świetna robota!" }
        });
        fireEvent.click(screen.getByRole("button", { name: "Wyślij ocenę" }));

        await waitFor(() =>
            expect(api.post).toHaveBeenCalledWith("/visits/99/review/", {
                rating: 5,
                comment: "Świetna robota!"
            })
        );
        expect(await screen.findByText("5/5")).toBeInTheDocument();
        expect(screen.getByText("Świetna robota!")).toBeInTheDocument();
    });

    it("nie pokazuje oceny po reklamacji zamkniętej przez konsultanta", async () => {
        api.get
            .mockResolvedValueOnce({
                data: { ...BASE_ORDER, status: "COMPLETED", review: null, can_review: false }
            })
            .mockResolvedValueOnce({
                data: [{ ...SAMPLE_OFFERS[0], status: "ACCEPTED", visit_id: 99 }]
            });

        renderPage();

        expect(await screen.findByRole("status", { name: "Status wizyty" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Wyślij ocenę" })).toBeNull();
    });
});
