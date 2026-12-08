import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import api from "../../../shared/api/api";
import { OrdersListPage } from "./OrdersListPage";

vi.mock("../../../shared/api/api", () => ({
    default: {
        get: vi.fn()
    }
}));

const SAMPLE_ORDERS = [
    {
        id: 10,
        category: 1,
        category_name: "Hydraulika",
        description: "Cieknący kran w kuchni",
        city: "Warszawa",
        requested_date: "2026-12-10",
        status: "AWAITING_OFFERS",
        channel: "WEB",
        recipient_name: "",
        offers_count: 2,
        created_at: "2026-12-01T10:00:00Z"
    },
    {
        id: 11,
        category: 2,
        category_name: "Zakupy",
        description: "Zakupy spożywcze z listy",
        city: "Kraków",
        requested_date: "2026-12-12",
        status: "ASSIGNED",
        channel: "WEB",
        recipient_name: "Anna Nowak",
        offers_count: 1,
        created_at: "2026-12-02T10:00:00Z"
    },
    {
        id: 12,
        category: 3,
        category_name: "Sprzątanie",
        description: "Mycie okien",
        city: "Gdańsk",
        requested_date: "2026-11-20",
        status: "COMPLETED",
        channel: "WEB",
        recipient_name: "",
        offers_count: 5,
        created_at: "2026-11-15T10:00:00Z"
    },
    {
        id: 13,
        category: 4,
        category_name: "Elektryka",
        description: "Wymiana gniazdka",
        city: "Łódź",
        requested_date: "2026-11-18",
        status: "CANCELLED",
        channel: "WEB",
        recipient_name: "",
        offers_count: 0,
        created_at: "2026-11-10T10:00:00Z"
    }
];

function renderPage() {
    return render(
        <MemoryRouter initialEntries={["/orders"]}>
            <OrdersListPage />
        </MemoryRouter>
    );
}

describe("OrdersListPage", () => {
    afterEach(() => {
        cleanup();
        vi.resetAllMocks();
    });

    it("pokazuje stan ładowania podczas pobierania zleceń", () => {
        api.get.mockReturnValue(new Promise(() => {}));

        renderPage();

        expect(screen.getByRole("status")).toHaveTextContent("Ładowanie zleceń...");
        expect(api.get).toHaveBeenCalledWith("/orders/");
    });

    it("pokazuje stan pusty i link do złożenia pierwszego zlecenia", async () => {
        api.get.mockResolvedValueOnce({ data: [] });

        renderPage();

        expect(await screen.findByText(/Nie masz jeszcze żadnych zleceń/i)).toBeInTheDocument();
        expect(screen.getByRole("link", { name: "Złóż pierwsze zlecenie" })).toHaveAttribute(
            "href",
            "/orders/new"
        );
    });

    it("pokazuje komunikat błędu i pozwala ponowić pobranie", async () => {
        api.get.mockRejectedValueOnce({ response: { status: 500, data: {} } });

        renderPage();

        expect(await screen.findByRole("alert")).toHaveTextContent(
            "Nie udało się pobrać listy zleceń."
        );

        api.get.mockResolvedValueOnce({ data: [SAMPLE_ORDERS[0]] });
        fireEvent.click(screen.getByRole("button", { name: "Spróbuj ponownie" }));

        expect(await screen.findByRole("heading", { name: "Hydraulika" })).toBeInTheDocument();
        expect(api.get).toHaveBeenCalledTimes(2);
    });

    it("wyświetla listę zleceń z polskimi statusami, datami, liczbą ofert i linkami", async () => {
        api.get.mockResolvedValueOnce({ data: SAMPLE_ORDERS });

        renderPage();

        expect(await screen.findByRole("heading", { name: "Hydraulika" })).toBeInTheDocument();
        expect(screen.getByText("Oczekuje na oferty")).toBeInTheDocument();
        expect(screen.getByText("Przypisane")).toBeInTheDocument();
        expect(screen.getByText("Zakończone")).toBeInTheDocument();
        expect(screen.getByText("Anulowane")).toBeInTheDocument();

        expect(screen.getByText("10.12.2026")).toBeInTheDocument();
        expect(screen.getByText("Warszawa")).toBeInTheDocument();
        expect(screen.getByText("Anna Nowak")).toBeInTheDocument();

        expect(screen.getByText("2 oferty do wyboru")).toBeInTheDocument();
        expect(screen.getByText("1 oferta")).toBeInTheDocument();
        expect(screen.getByText("5 ofert")).toBeInTheDocument();
        expect(screen.getByText("0 ofert")).toBeInTheDocument();

        const detailLinks = screen.getAllByRole("link", { name: "Zobacz szczegóły" });
        expect(detailLinks).toHaveLength(4);
        expect(detailLinks[0]).toHaveAttribute("href", "/orders/10");
        expect(detailLinks[1]).toHaveAttribute("href", "/orders/11");
    });

    it("filtruje zlecenia na aktywne, zakończone i wszystkie", async () => {
        api.get.mockResolvedValueOnce({ data: SAMPLE_ORDERS });

        renderPage();
        await screen.findByRole("heading", { name: "Hydraulika" });

        fireEvent.click(screen.getByRole("button", { name: "Aktywne (2)" }));
        expect(screen.getByRole("heading", { name: "Hydraulika" })).toBeInTheDocument();
        expect(screen.getByRole("heading", { name: "Zakupy" })).toBeInTheDocument();
        expect(screen.queryByRole("heading", { name: "Sprzątanie" })).not.toBeInTheDocument();
        expect(screen.queryByRole("heading", { name: "Elektryka" })).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Zakończone (2)" }));
        expect(screen.queryByRole("heading", { name: "Hydraulika" })).not.toBeInTheDocument();
        expect(screen.getByRole("heading", { name: "Sprzątanie" })).toBeInTheDocument();
        expect(screen.getByRole("heading", { name: "Elektryka" })).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Wszystkie (4)" }));
        expect(screen.getByRole("heading", { name: "Hydraulika" })).toBeInTheDocument();
        expect(screen.getByRole("heading", { name: "Sprzątanie" })).toBeInTheDocument();
    });

    it("pokazuje komunikat gdy wybrana grupa filtrów jest pusta i pozwala wrócić do wszystkich", async () => {
        api.get.mockResolvedValueOnce({ data: [SAMPLE_ORDERS[0]] });

        renderPage();
        await screen.findByRole("heading", { name: "Hydraulika" });

        fireEvent.click(screen.getByRole("button", { name: "Zakończone (0)" }));
        expect(screen.getByText("Brak zleceń w tej grupie.")).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Pokaż wszystkie" }));
        expect(screen.getByRole("heading", { name: "Hydraulika" })).toBeInTheDocument();
    });

    it("wyróżnia zlecenie oczekujące na potwierdzenie wykonania pracy i pokazuje termin elastyczny", async () => {
        api.get.mockResolvedValueOnce({
            data: [
                {
                    ...SAMPLE_ORDERS[0],
                    id: 20,
                    status: "AWAITING_ACCEPTANCE",
                    requested_date: null,
                    is_flexible_date: true,
                    preferred_time_of_day: "AFTERNOON"
                }
            ]
        });

        renderPage();

        expect(await screen.findByText("Potwierdź wykonanie pracy")).toBeInTheDocument();
        expect(screen.getByText("Termin elastyczny, Popołudnie (12:00–17:00)")).toBeInTheDocument();
    });
});
