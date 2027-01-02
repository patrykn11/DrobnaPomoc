import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import api from "../../../shared/api/api";
import { useAuth } from "../../auth/useAuth";
import { AccountPage } from "./AccountPage";

vi.mock("../../../shared/api/api", () => ({
    default: { get: vi.fn(), patch: vi.fn(), post: vi.fn(), delete: vi.fn() }
}));
vi.mock("../../auth/useAuth", () => ({ useAuth: vi.fn() }));

const USER = {
    first_name: "Anna",
    last_name: "Nowak",
    phone_number: "500600700",
    email: "anna@example.com",
    username: "anna"
};

afterEach(() => {
    cleanup();
    vi.resetAllMocks();
});

function renderPage(recipients = []) {
    api.get.mockResolvedValue({ data: recipients });
    const auth = { user: USER, refreshUser: vi.fn(), endSession: vi.fn() };
    useAuth.mockReturnValue(auth);
    render(<AccountPage />);
    return auth;
}

it("saves personal data and refreshes the user", async () => {
    api.patch.mockResolvedValue({ data: {} });
    const auth = renderPage();
    expect(screen.getByLabelText("Nazwa użytkownika")).toHaveValue("anna");

    fireEvent.change(screen.getByLabelText("Nazwisko"), { target: { value: "Kowalska" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz dane" }));

    expect(await screen.findByText("Dane zostały zapisane.")).toBeInTheDocument();
    expect(api.patch).toHaveBeenCalledWith("/accounts/me/update/", {
        first_name: "Anna",
        last_name: "Kowalska",
        phone_number: "500600700"
    });
    expect(auth.refreshUser).toHaveBeenCalled();
});

it("deletes the account with password and shows API errors", async () => {
    api.delete
        .mockRejectedValueOnce({
            response: { status: 400, data: ["Najpierw zakończ albo anuluj trwające zlecenia."] }
        })
        .mockResolvedValueOnce({ status: 204 });
    const auth = renderPage();

    fireEvent.change(screen.getByLabelText("Podaj hasło, aby potwierdzić"), {
        target: { value: "haslo123" }
    });
    fireEvent.click(screen.getByRole("button", { name: "Usuń konto" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("trwające zlecenia");
    expect(auth.endSession).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Usuń konto" }));
    await waitFor(() => expect(auth.endSession).toHaveBeenCalled());
    expect(api.delete).toHaveBeenCalledWith("/accounts/me/", { data: { password: "haslo123" } });
});

it("lists saved recipients and deletes one", async () => {
    api.delete.mockResolvedValue({});
    renderPage([
        {
            id: 3,
            name: "Maria Nowak",
            phone: "600100200",
            street: "Puławska",
            building_number: "15",
            city: "Warszawa"
        }
    ]);

    fireEvent.click(await screen.findByRole("button", { name: "Usuń odbiorcę Maria Nowak" }));

    await waitFor(() => expect(screen.queryByText(/Maria Nowak/)).toBeNull());
    expect(api.get).toHaveBeenCalledWith("/recipients/");
    expect(api.delete).toHaveBeenCalledWith("/recipients/3/");
});
