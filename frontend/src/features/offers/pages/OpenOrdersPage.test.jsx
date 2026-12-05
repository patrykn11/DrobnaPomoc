import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import api from "../../../shared/api/api";
import { OpenOrdersPage } from "./OpenOrdersPage";

vi.mock("../../../shared/api/api", () => ({
    default: {
        get: vi.fn(),
        post: vi.fn()
    }
}));

const OPEN_ORDERS = [
    {
        id: 5,
        category: 1,
        category_name: "Hydraulika",
        city: "Warszawa",
        description: "Cieknący kran w kuchni",
        requested_date: "2099-12-10",
        created_at: "2099-12-01T10:00:00Z"
    },
    {
        id: 6,
        category: 2,
        category_name: "Zakupy",
        city: "Kraków",
        description: "Zakupy spożywcze z listy",
        requested_date: "2099-12-12",
        created_at: "2099-12-02T10:00:00Z"
    }
];

function renderPage() {
    render(
        <MemoryRouter>
            <OpenOrdersPage />
        </MemoryRouter>
    );
}

describe("OpenOrdersPage", () => {
    afterEach(() => {
        cleanup();
        vi.resetAllMocks();
    });

    it("pokazuje otwarte zlecenia bez adresu", async () => {
        api.get.mockResolvedValueOnce({ data: OPEN_ORDERS });
        renderPage();

        expect(await screen.findByRole("heading", { name: "Hydraulika" })).toBeInTheDocument();
        expect(screen.getByRole("heading", { name: "Zakupy" })).toBeInTheDocument();
        expect(screen.getByText("Cieknący kran w kuchni")).toBeInTheDocument();
        expect(screen.getByText("Warszawa")).toBeInTheDocument();
        expect(screen.getByText("10.12.2099")).toBeInTheDocument();
        expect(api.get).toHaveBeenCalledWith("/offers/open-orders/");
    });

    it("pokazuje komunikat, gdy nie ma otwartych zleceń", async () => {
        api.get.mockResolvedValueOnce({ data: [] });
        renderPage();

        expect(await screen.findByText(/Nie ma teraz otwartych zleceń/)).toBeInTheDocument();
    });

    it("pozwala ponowić pobieranie po błędzie", async () => {
        api.get.mockRejectedValueOnce(new Error("Network Error"));
        api.get.mockResolvedValueOnce({ data: OPEN_ORDERS });
        renderPage();

        expect(await screen.findByRole("alert")).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "Spróbuj ponownie" }));

        expect(await screen.findByRole("heading", { name: "Hydraulika" })).toBeInTheDocument();
        expect(api.get).toHaveBeenCalledTimes(2);
    });

    it("wysyła ofertę i usuwa zlecenie z listy", async () => {
        api.get.mockResolvedValueOnce({ data: OPEN_ORDERS });
        api.post.mockResolvedValueOnce({ data: { id: 30, status: "SUBMITTED" } });
        renderPage();

        const card = (await screen.findByRole("heading", { name: "Hydraulika" })).closest(
            "article"
        );
        fireEvent.click(within(card).getByRole("button", { name: "Złóż ofertę" }));
        fireEvent.click(within(card).getByRole("button", { name: "Wyślij ofertę" }));
        expect(within(card).getByText("Podaj cenę.")).toBeInTheDocument();
        expect(api.post).not.toHaveBeenCalled();

        fireEvent.change(within(card).getByLabelText("Cena (zł)"), {
            target: { value: "99,50" }
        });
        fireEvent.change(within(card).getByLabelText("Termin"), {
            target: { value: "2099-12-09" }
        });
        fireEvent.click(within(card).getByRole("button", { name: "Wyślij ofertę" }));

        expect(await screen.findByRole("status")).toHaveTextContent("została wysłana");
        expect(api.post).toHaveBeenCalledWith("/orders/5/offers/", {
            price: "99.50",
            proposed_date: "2099-12-09",
            comment: ""
        });
        expect(screen.queryByRole("heading", { name: "Hydraulika" })).not.toBeInTheDocument();
        expect(screen.getByRole("link", { name: "Zobacz moje oferty" })).toBeInTheDocument();
    });

    it("pokazuje błąd z serwera, gdy nie można złożyć oferty", async () => {
        api.get.mockResolvedValueOnce({ data: OPEN_ORDERS });
        api.post.mockRejectedValueOnce({
            response: { status: 400, data: ["Na to zlecenie nie można już składać ofert."] }
        });
        renderPage();

        fireEvent.click((await screen.findAllByRole("button", { name: "Złóż ofertę" }))[0]);
        fireEvent.change(screen.getByLabelText("Cena (zł)"), { target: { value: "120" } });
        fireEvent.change(screen.getByLabelText("Termin"), { target: { value: "2099-12-09" } });
        fireEvent.click(screen.getByRole("button", { name: "Wyślij ofertę" }));

        expect(await screen.findByRole("alert")).toHaveTextContent(
            "Na to zlecenie nie można już składać ofert."
        );
        expect(screen.getByRole("heading", { name: "Hydraulika" })).toBeInTheDocument();
    });
});
