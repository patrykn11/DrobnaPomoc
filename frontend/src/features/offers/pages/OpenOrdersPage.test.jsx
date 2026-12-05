import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
});
