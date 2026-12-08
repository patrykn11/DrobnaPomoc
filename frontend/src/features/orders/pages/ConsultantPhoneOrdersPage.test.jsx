import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import OrdersApi from "../api/ordersApi";
import { ConsultantPhoneOrdersPage } from "./ConsultantPhoneOrdersPage";

vi.mock("../api/ordersApi", () => ({
    default: {
        getCategories: vi.fn(),
        getPhoneOrders: vi.fn(),
        createPhoneOrder: vi.fn()
    }
}));

const CATEGORIES = [{ id: 1, name: "Hydraulika", min_price: "100.00", max_price: "400.00" }];

function renderPage() {
    return render(
        <MemoryRouter>
            <ConsultantPhoneOrdersPage />
        </MemoryRouter>
    );
}

describe("ConsultantPhoneOrdersPage", () => {
    afterEach(() => {
        cleanup();
        vi.resetAllMocks();
    });

    it("wyświetla listę zleceń telefonicznych", async () => {
        OrdersApi.getCategories.mockResolvedValue(CATEGORIES);
        OrdersApi.getPhoneOrders.mockResolvedValue([
            {
                id: 12,
                category_name: "Hydraulika",
                description: "Cieknący kran",
                recipient_name: "Jan Kowalski",
                recipient_phone: "500600700",
                requested_date: "2099-12-10",
                quoted_price: "120.00",
                street: "Puławska",
                building_number: "15",
                apartment_number: "2",
                postal_code: "02-515",
                city: "Warszawa",
                status: "AWAITING_CONTRACTOR"
            }
        ]);

        renderPage();

        expect(await screen.findByText("Cieknący kran")).toBeInTheDocument();
        expect(screen.getByText("Jan Kowalski")).toBeInTheDocument();
        expect(screen.getByText("500600700")).toBeInTheDocument();
        expect(screen.getByText("120 zł")).toBeInTheDocument();
    });

    it("ponawia pobieranie kategorii po błędzie i udostępnia formularz bez odświeżania strony", async () => {
        let resolveCategories;
        OrdersApi.getCategories
            .mockRejectedValueOnce({ response: { status: 503 } })
            .mockReturnValueOnce(
                new Promise((resolve) => {
                    resolveCategories = resolve;
                })
            );
        OrdersApi.getPhoneOrders.mockResolvedValue([]);
        renderPage();

        fireEvent.click(await screen.findByRole("button", { name: /Nowe zlecenie telefoniczne/i }));
        expect(await screen.findByRole("alert")).toHaveTextContent(
            "Nie udało się pobrać kategorii usług."
        );

        fireEvent.click(screen.getByRole("button", { name: "Spróbuj ponownie" }));

        expect(screen.getByRole("status")).toHaveTextContent("Ładowanie kategorii...");
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Spróbuj ponownie" })).not.toBeInTheDocument();

        await act(async () => {
            resolveCategories(CATEGORIES);
        });

        expect(await screen.findByRole("option", { name: "Hydraulika" })).toBeInTheDocument();
        fireEvent.change(screen.getByLabelText("Kategoria usługi"), { target: { value: "1" } });
        expect(screen.getByLabelText("Kategoria usługi")).toHaveValue("1");
        expect(screen.getByRole("button", { name: "Sprawdź podsumowanie" })).toBeEnabled();
        expect(OrdersApi.getCategories).toHaveBeenCalledTimes(2);
    });

    it("po kolejnym błędzie kategorii pozwala ponowić próbę jeszcze raz", async () => {
        const failure = { response: { status: 503 } };
        OrdersApi.getCategories
            .mockRejectedValueOnce(failure)
            .mockRejectedValueOnce(failure)
            .mockResolvedValueOnce(CATEGORIES);
        OrdersApi.getPhoneOrders.mockResolvedValue([]);
        renderPage();

        fireEvent.click(await screen.findByRole("button", { name: /Nowe zlecenie telefoniczne/i }));
        fireEvent.click(await screen.findByRole("button", { name: "Spróbuj ponownie" }));

        const retryButton = await screen.findByRole("button", { name: "Spróbuj ponownie" });
        expect(retryButton).toBeEnabled();
        expect(screen.getByRole("alert")).toHaveTextContent(
            "Nie udało się pobrać kategorii usług."
        );
        fireEvent.click(retryButton);

        expect(await screen.findByRole("option", { name: "Hydraulika" })).toBeInTheDocument();
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        expect(OrdersApi.getCategories).toHaveBeenCalledTimes(3);
    });

    it("wymaga zgody, danych dzwoniącego i poprawnej ceny", async () => {
        OrdersApi.getCategories.mockResolvedValue(CATEGORIES);
        OrdersApi.getPhoneOrders.mockResolvedValue([]);
        renderPage();

        fireEvent.click(await screen.findByRole("button", { name: /Nowe zlecenie telefoniczne/i }));
        fireEvent.click(screen.getByRole("button", { name: "Sprawdź podsumowanie" }));

        expect(
            await screen.findByText("Potwierdzenie ustnej zgody jest wymagane.")
        ).toBeInTheDocument();
        expect(OrdersApi.createPhoneOrder).not.toHaveBeenCalled();
    });

    it("tworzy zlecenie telefoniczne po zatwierdzeniu podsumowania", async () => {
        OrdersApi.getCategories.mockResolvedValue(CATEGORIES);
        OrdersApi.getPhoneOrders.mockResolvedValue([]);
        OrdersApi.createPhoneOrder.mockResolvedValue({ id: 33 });
        renderPage();

        fireEvent.click(await screen.findByRole("button", { name: /Nowe zlecenie telefoniczne/i }));
        fireEvent.change(screen.getByLabelText("Imię i nazwisko"), {
            target: { value: "Jan Kowalski" }
        });
        fireEvent.change(screen.getByLabelText("Numer telefonu"), {
            target: { value: "500600700" }
        });
        fireEvent.click(screen.getByLabelText(/Potwierdzam, że osoba dzwoniąca/));
        fireEvent.change(screen.getByLabelText("Kategoria usługi"), { target: { value: "1" } });
        fireEvent.change(screen.getByLabelText("Opis problemu"), {
            target: { value: "Cieknący kran" }
        });
        fireEvent.change(screen.getByLabelText("Ustalona cena (zł)"), {
            target: { value: "120,00" }
        });
        fireEvent.change(screen.getByLabelText("Preferowany termin"), {
            target: { value: "2099-12-10" }
        });
        fireEvent.change(screen.getByLabelText("Ulica"), { target: { value: "Puławska" } });
        fireEvent.change(screen.getByLabelText("Numer budynku"), { target: { value: "15" } });
        fireEvent.change(screen.getByLabelText("Kod pocztowy"), { target: { value: "02515" } });
        fireEvent.change(screen.getByLabelText("Miasto"), { target: { value: "Warszawa" } });

        fireEvent.click(screen.getByRole("button", { name: "Sprawdź podsumowanie" }));
        expect(await screen.findByText("120 zł")).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "Zapisz zlecenie" }));

        await waitFor(() =>
            expect(OrdersApi.createPhoneOrder).toHaveBeenCalledWith({
                category: 1,
                description: "Cieknący kran",
                requested_date: "2099-12-10",
                street: "Puławska",
                building_number: "15",
                apartment_number: "",
                postal_code: "02-515",
                city: "Warszawa",
                recipient_name: "Jan Kowalski",
                recipient_phone: "500600700",
                recipient_consent: true,
                quoted_price: "120.00"
            })
        );
        expect(await screen.findByRole("status")).toHaveTextContent(
            "Zlecenie telefoniczne zostało zapisane."
        );
    });
});
