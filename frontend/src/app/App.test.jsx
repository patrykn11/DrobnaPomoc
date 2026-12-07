import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import App, { AppRoutes } from "./App";
import { AuthProvider } from "../features/auth/AuthContext";
import api from "../shared/api/api";
import { expireSession } from "../shared/api/session";

vi.mock("../shared/api/api", () => ({
    default: {
        get: vi.fn(),
        post: vi.fn()
    }
}));

function renderAt(initialEntries) {
    return render(
        <AuthProvider>
            <MemoryRouter initialEntries={initialEntries}>
                <AppRoutes />
            </MemoryRouter>
        </AuthProvider>
    );
}

describe("App", () => {
    afterEach(() => {
        cleanup();
        localStorage.clear();
        window.history.replaceState({}, "", "/");
        vi.clearAllMocks();
        vi.restoreAllMocks();
    });

    it("pokazuje formularz logowania bez zapisanej sesji", async () => {
        render(<App />);
        expect(await screen.findByRole("heading", { name: "Zaloguj się" })).toBeInTheDocument();
    });

    it("przekierowuje niezalogowanego użytkownika z chronionej trasy na logowanie", async () => {
        renderAt(["/orders"]);
        expect(await screen.findByRole("heading", { name: "Zaloguj się" })).toBeInTheDocument();
    });

    it("po zalogowaniu wraca na pierwotnie żądaną stronę", async () => {
        api.post.mockResolvedValueOnce({
            data: { access: "access", refresh: "refresh" }
        });
        api.get.mockResolvedValueOnce({
            data: {
                id: 1,
                username: "jan",
                first_name: "Jan",
                last_name: "Kowalski"
            }
        });
        api.get.mockResolvedValueOnce({ data: [] });

        renderAt(["/orders"]);

        fireEvent.change(await screen.findByLabelText("Nazwa użytkownika"), {
            target: { value: "jan" }
        });
        fireEvent.change(screen.getByLabelText("Hasło"), {
            target: { value: "haslo123" }
        });
        fireEvent.click(screen.getByRole("button", { name: "Zaloguj się" }));

        expect(await screen.findByRole("heading", { name: "Moje zlecenia" })).toBeInTheDocument();
        expect(screen.queryByRole("heading", { name: "Witaj w DrobnaPomoc" })).toBeNull();
    });

    it("pokazuje ekran ładowania podczas przywracania zapisanej sesji", async () => {
        let resolveMe;
        localStorage.setItem("refreshToken", "refresh");
        api.get.mockReturnValueOnce(
            new Promise((resolve) => {
                resolveMe = resolve;
            })
        );
        api.get.mockResolvedValueOnce({ data: [] });

        renderAt(["/orders"]);

        expect(screen.getByRole("status")).toHaveTextContent("Ładowanie...");
        expect(screen.queryByRole("heading", { name: "Zaloguj się" })).toBeNull();

        resolveMe({
            data: {
                id: 1,
                username: "jan",
                first_name: "Jan",
                last_name: "Kowalski"
            }
        });

        expect(await screen.findByRole("heading", { name: "Moje zlecenia" })).toBeInTheDocument();
        await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
    });

    it("pozwala przejść między logowaniem a rejestracją", async () => {
        renderAt(["/login"]);
        fireEvent.click(await screen.findByRole("link", { name: "Rejestracja" }));
        expect(await screen.findByRole("heading", { name: "Utwórz konto" })).toBeInTheDocument();
    });

    it("loguje użytkownika i pokazuje wspólny układ aplikacji z nawigacją", async () => {
        api.post.mockResolvedValueOnce({
            data: { access: "access", refresh: "refresh" }
        });
        api.get.mockResolvedValueOnce({
            data: {
                id: 1,
                username: "jan",
                first_name: "Jan",
                last_name: "Kowalski"
            }
        });

        render(<App />);

        fireEvent.change(await screen.findByLabelText("Nazwa użytkownika"), {
            target: { value: "jan" }
        });
        fireEvent.change(screen.getByLabelText("Hasło"), {
            target: { value: "haslo123" }
        });
        fireEvent.click(screen.getByRole("button", { name: "Zaloguj się" }));

        await waitFor(() => expect(screen.getByText("Jan Kowalski")).toBeInTheDocument());
        expect(screen.getByRole("navigation", { name: "Menu główne" })).toBeInTheDocument();

        api.get.mockResolvedValueOnce({ data: [] });
        fireEvent.click(screen.getByRole("link", { name: "Moje zlecenia" }));
        expect(await screen.findByRole("heading", { name: "Moje zlecenia" })).toBeInTheDocument();

        api.get.mockResolvedValueOnce({ data: [] });
        fireEvent.click(screen.getByRole("link", { name: "Złóż zlecenie" }));
        expect(await screen.findByRole("heading", { name: "Złóż zlecenie" })).toBeInTheDocument();

        api.get.mockResolvedValueOnce({ data: [] });
        fireEvent.click(screen.getByRole("link", { name: "Otwarte zlecenia" }));
        expect(
            await screen.findByRole("heading", { name: "Otwarte zlecenia" })
        ).toBeInTheDocument();

        api.get.mockResolvedValueOnce({ data: [] });
        fireEvent.click(screen.getByRole("link", { name: "Moje oferty" }));
        expect(await screen.findByRole("heading", { name: "Moje oferty" })).toBeInTheDocument();
    });

    it("wraca do logowania po wygaśnięciu sesji", async () => {
        localStorage.setItem("accessToken", "access");
        localStorage.setItem("refreshToken", "refresh");
        api.get.mockResolvedValueOnce({ data: { id: 1, username: "jan" } });
        api.get.mockResolvedValueOnce({ data: [] });

        renderAt(["/offers/my"]);
        expect(await screen.findByRole("heading", { name: "Moje oferty" })).toBeInTheDocument();

        act(() => expireSession());

        expect(await screen.findByRole("heading", { name: "Zaloguj się" })).toBeInTheDocument();
        expect(localStorage.getItem("refreshToken")).toBeNull();
    });

    it("pokazuje odpowiedni komunikat po podaniu błędnego hasła", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        api.post.mockRejectedValueOnce({
            response: {
                status: 400,
                data: { detail: "Nieprawidłowe dane logowania." }
            }
        });

        render(<App />);

        fireEvent.change(await screen.findByLabelText("Nazwa użytkownika"), {
            target: { value: "jan" }
        });
        fireEvent.change(screen.getByLabelText("Hasło"), {
            target: { value: "zle-haslo" }
        });
        fireEvent.click(screen.getByRole("button", { name: "Zaloguj się" }));

        expect(await screen.findByRole("alert")).toHaveTextContent(
            "Nieprawidłowa nazwa użytkownika lub hasło."
        );
    });
});
