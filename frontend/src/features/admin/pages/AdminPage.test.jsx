import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import api from "../../../shared/api/api";
import { AuthContext } from "../../auth/context";
import { AdminPage } from "./AdminPage";

function renderAdmin(currentUser = { id: 99, username: "admin", roles: ["admin"] }) {
    return render(
        <AuthContext.Provider value={{ user: currentUser }}>
            <AdminPage />
        </AuthContext.Provider>
    );
}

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

        renderAdmin();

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

        renderAdmin();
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

    it("pozwala nadawać role, zablokować konto z powodem i je odblokować", async () => {
        api.get.mockImplementation((url) => {
            if (url === "/admin/settings/") {
                return Promise.resolve({ data: { commission_percent: "10.00" } });
            }
            if (url === "/admin/categories/") {
                return Promise.resolve({ data: [] });
            }
            if (url === "/admin/users/") {
                return Promise.resolve({
                    data: [
                        {
                            id: 2,
                            username: "jan",
                            email: "jan@demo.drobnapomoc.pl",
                            first_name: "Jan",
                            last_name: "Nowak",
                            phone_number: "+48500000002",
                            roles: ["client", "contractor"],
                            is_blocked: false,
                            blocked_reason: ""
                        }
                    ]
                });
            }
            return Promise.reject(new Error(`Unexpected GET ${url}`));
        });

        renderAdmin();
        fireEvent.click(screen.getByRole("button", { name: "Użytkownicy i role" }));

        const userCard = (await screen.findByText("Jan Nowak")).closest("li");

        api.patch.mockResolvedValueOnce({
            data: {
                id: 2,
                username: "jan",
                email: "jan@demo.drobnapomoc.pl",
                first_name: "Jan",
                last_name: "Nowak",
                phone_number: "+48500000002",
                roles: ["client", "contractor", "consultant"],
                is_blocked: false,
                blocked_reason: ""
            }
        });
        fireEvent.click(within(userCard).getByLabelText("Konsultant"));
        await waitFor(() =>
            expect(within(userCard).getByLabelText("Konsultant")).toBeChecked()
        );
        expect(api.patch).toHaveBeenCalledWith("/admin/users/2/roles/", {
            is_consultant: true
        });

        fireEvent.click(within(userCard).getByRole("button", { name: "Zablokuj konto" }));
        fireEvent.change(within(userCard).getByLabelText("Powód blokady"), {
            target: { value: "Skargi klientów" }
        });
        api.post.mockResolvedValueOnce({
            data: {
                id: 2,
                username: "jan",
                email: "jan@demo.drobnapomoc.pl",
                first_name: "Jan",
                last_name: "Nowak",
                phone_number: "+48500000002",
                roles: ["client", "contractor", "consultant"],
                is_blocked: true,
                blocked_reason: "Skargi klientów"
            }
        });
        fireEvent.click(within(userCard).getByRole("button", { name: "Potwierdź blokadę" }));

        expect(await within(userCard).findByText("Zablokowane")).toBeInTheDocument();
        expect(within(userCard).getByText("Skargi klientów")).toBeInTheDocument();
        expect(api.post).toHaveBeenCalledWith("/admin/users/2/block/", {
            reason: "Skargi klientów"
        });

        api.post.mockResolvedValueOnce({
            data: {
                id: 2,
                username: "jan",
                email: "jan@demo.drobnapomoc.pl",
                first_name: "Jan",
                last_name: "Nowak",
                phone_number: "+48500000002",
                roles: ["client", "contractor", "consultant"],
                is_blocked: false,
                blocked_reason: ""
            }
        });
        fireEvent.click(within(userCard).getByRole("button", { name: "Odblokuj konto" }));
        expect(await within(userCard).findByText("Aktywne")).toBeInTheDocument();
    });
});
