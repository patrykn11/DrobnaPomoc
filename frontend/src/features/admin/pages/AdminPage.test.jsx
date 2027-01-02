import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import api from "../../../shared/api/api";
import { AdminPage } from "./AdminPage";

vi.mock("../../../shared/api/api", () => ({
    default: {
        get: vi.fn(),
        post: vi.fn(),
        patch: vi.fn()
    }
}));

describe("AdminPage", () => {
    afterEach(() => {
        cleanup();
        vi.clearAllMocks();
    });

    function mockInitialLoad() {
        api.get.mockImplementation((url) => {
            if (url === "/admin/settings/") {
                return Promise.resolve({ data: { commission_percent: "10.00" } });
            }
            if (url === "/admin/categories/") {
                return Promise.resolve({
                    data: [
                        {
                            id: 1,
                            name: "Hydraulika",
                            min_price: "100.00",
                            max_price: "400.00",
                            is_active: true
                        }
                    ]
                });
            }
            return Promise.reject(new Error(`Unexpected GET ${url}`));
        });
    }

    it("zapisuje nową stawkę prowizji", async () => {
        mockInitialLoad();
        api.patch.mockResolvedValueOnce({ data: { commission_percent: "15.00" } });

        render(<AdminPage />);

        const input = await screen.findByLabelText("Prowizja platformy (%)");
        expect(input).toHaveValue(10);

        fireEvent.change(input, { target: { value: "15" } });
        fireEvent.click(screen.getByRole("button", { name: "Zapisz stawkę" }));

        expect(await screen.findByRole("status")).toHaveTextContent(
            "Stawka prowizji została zapisana."
        );
        expect(api.patch).toHaveBeenCalledWith("/admin/settings/", {
            commission_percent: "15"
        });
    });

    it("pozwala dodać kategorię, edytować widełki i wyłączyć kategorię", async () => {
        mockInitialLoad();
        api.post.mockResolvedValueOnce({
            data: {
                id: 2,
                name: "Opieka nad zwierzętami",
                min_price: "40.00",
                max_price: "120.00",
                is_active: true
            }
        });

        render(<AdminPage />);
        await screen.findByText("Hydraulika");

        fireEvent.change(screen.getByLabelText("Nazwa kategorii"), {
            target: { value: "Opieka nad zwierzętami" }
        });
        const addForm = screen
            .getByRole("heading", { name: "Dodaj kategorię usług" })
            .closest("form");
        fireEvent.change(within(addForm).getByLabelText(/Cena od/), {
            target: { value: "40" }
        });
        fireEvent.change(within(addForm).getByLabelText(/Cena do/), {
            target: { value: "120" }
        });
        fireEvent.click(screen.getByRole("button", { name: "Dodaj kategorię" }));

        expect(await screen.findByText("Opieka nad zwierzętami")).toBeInTheDocument();
        expect(api.post).toHaveBeenCalledWith("/admin/categories/", {
            name: "Opieka nad zwierzętami",
            min_price: "40",
            max_price: "120"
        });

        api.patch.mockResolvedValueOnce({
            data: {
                id: 1,
                name: "Hydraulika",
                min_price: "100.00",
                max_price: "400.00",
                is_active: false
            }
        });

        const plumbingCard = screen.getByText("Hydraulika").closest("li");
        fireEvent.click(within(plumbingCard).getByRole("button", { name: "Wyłącz" }));

        expect(await within(plumbingCard).findByText("Nieaktywna")).toBeInTheDocument();
        expect(api.patch).toHaveBeenCalledWith("/admin/categories/1/", {
            is_active: false
        });
    });
});
