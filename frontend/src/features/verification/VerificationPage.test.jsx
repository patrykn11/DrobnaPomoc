import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { VerificationPage } from "./VerificationPage";
import api from "../../shared/api/api";
import { useAuth } from "../auth/useAuth";

vi.mock("../../shared/api/api", () => ({
    default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() }
}));
vi.mock("../auth/useAuth", () => ({ useAuth: vi.fn() }));
afterEach(() => {
    cleanup();
    vi.resetAllMocks();
});
const application = {
    id: 1,
    contractor_name: "Jan Kowalski",
    contractor_email: "jan@example.com",
    status: "pending",
    answers: [{ id: 1, question_text: "Doświadczenie?", answer: "Pięć lat" }],
    submitted_at: "2026-12-05T10:00:00Z"
};

it("wysyła odpowiedzi zalogowanego użytkownika", async () => {
    useAuth.mockReturnValue({ user: { roles: ["client"] } });
    api.get.mockImplementation((url) =>
        Promise.resolve({
            data: url.endsWith("questions/")
                ? [{ id: 5, text: "Doświadczenie?", is_required: true }]
                : { results: [], next: null, previous: null }
        })
    );
    api.post.mockResolvedValue({ data: application });
    render(<VerificationPage />);
    fireEvent.change(await screen.findByLabelText(/Doświadczenie/), {
        target: { value: "Pięć lat" }
    });
    fireEvent.change(screen.getByLabelText("Miasto (wymagane)"), { target: { value: "Warszawa" } });
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "25" } });
    fireEvent.change(screen.getByLabelText("Opis usług (wymagane)"), {
        target: { value: "Drobne naprawy" }
    });
    fireEvent.click(screen.getByRole("button", { name: "Wyślij zgłoszenie" }));
    await waitFor(() =>
        expect(api.post).toHaveBeenCalledWith("/contractor-verification/applications/me/", {
            city: "Warszawa",
            service_radius_km: 25,
            description: "Drobne naprawy",
            answers: [{ question: 5, answer: "Pięć lat" }]
        })
    );
    expect(await screen.findByText(/Zgłoszenie zostało wysłane/)).toBeInTheDocument();
});

it("nie pokazuje panelu konsultanta ani nie pobiera cudzych zgłoszeń", async () => {
    api.get.mockImplementation((url) =>
        Promise.resolve({
            data: url.endsWith("questions/")
                ? []
                : url === "/accounts/me/"
                  ? {}
                  : { results: [application], next: null, previous: null }
        })
    );
    render(<VerificationPage />);
    expect(await screen.findByRole("heading", { name: "Zgłoszenie #1" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Status zgłoszenia")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Zaakceptuj" })).not.toBeInTheDocument();
    expect(
        api.get.mock.calls.some(([url]) => url === "/contractor-verification/applications/")
    ).toBe(false);
});

it("łączy błąd walidacji z odpowiednim polem formularza", async () => {
    api.get.mockImplementation((url) =>
        Promise.resolve({
            data: url.endsWith("questions/")
                ? []
                : url === "/accounts/me/"
                  ? {}
                  : { results: [], next: null, previous: null }
        })
    );
    api.post.mockRejectedValue({ response: { data: { city: ["Nieprawidłowe miasto."] } } });
    render(<VerificationPage />);
    const city = await screen.findByLabelText("Miasto (wymagane)");
    fireEvent.change(city, { target: { value: "Warszawa" } });
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "25" } });
    fireEvent.change(screen.getByLabelText("Opis usług (wymagane)"), {
        target: { value: "Naprawy" }
    });
    fireEvent.click(screen.getByRole("button", { name: "Wyślij zgłoszenie" }));
    await waitFor(() => expect(city).toHaveAttribute("aria-invalid", "true"));
    expect(city).toHaveAccessibleDescription("Nieprawidłowe miasto.");
    expect(screen.getByRole("alert")).toHaveTextContent("Nieprawidłowe miasto.");
});
