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

it("pozwala konsultantowi zaakceptować zgłoszenie z uwagami", async () => {
    useAuth.mockReturnValue({ user: { is_consultant: true } });
    api.get.mockResolvedValue({ data: { results: [application], next: null, previous: null } });
    api.patch.mockResolvedValue({ data: {} });
    render(<VerificationPage consultant />);
    expect(await screen.findByText("Jan Kowalski")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Uwagi dla/), { target: { value: "Zweryfikowano" } });
    fireEvent.click(screen.getByRole("button", { name: "Zaakceptuj" }));
    await waitFor(() =>
        expect(api.patch).toHaveBeenCalledWith("/contractor-verification/applications/1/review/", {
            status: "approved",
            review_note: "Zweryfikowano"
        })
    );
});

it("blokuje panel konsultanta dla zwykłego użytkownika", () => {
    useAuth.mockReturnValue({ user: { roles: ["client"] } });
    render(<VerificationPage consultant />);
    expect(screen.getByRole("alert")).toHaveTextContent("tylko dla konsultantów");
    expect(api.get).not.toHaveBeenCalled();
});

it("pozwala konsultantowi cofnąć zatwierdzenie z powodem", async () => {
    useAuth.mockReturnValue({ user: { is_consultant: true } });
    api.get.mockResolvedValue({
        data: { results: [{ ...application, status: "approved" }], next: null, previous: null }
    });
    api.patch.mockResolvedValue({ data: {} });
    render(<VerificationPage consultant />);
    fireEvent.change(await screen.findByLabelText("Powód cofnięcia (wymagany)"), {
        target: { value: "Ponowna weryfikacja" }
    });
    fireEvent.click(screen.getByRole("button", { name: "Cofnij zatwierdzenie" }));
    await waitFor(() =>
        expect(api.patch).toHaveBeenCalledWith("/contractor-verification/applications/1/revoke/", {
            revocation_note: "Ponowna weryfikacja"
        })
    );
    expect(await screen.findByText(/Zatwierdzenie cofnięte. Użytkownik/)).toBeInTheDocument();
});

it("pozwala ponownie zaakceptować cofnięte zgłoszenie", async () => {
    useAuth.mockReturnValue({ user: { is_consultant: true } });
    api.get.mockResolvedValue({
        data: { results: [{ ...application, status: "revoked" }], next: null, previous: null }
    });
    api.patch.mockResolvedValue({ data: {} });
    render(<VerificationPage consultant />);
    fireEvent.click(await screen.findByRole("button", { name: "Zaakceptuj ponownie" }));
    await waitFor(() =>
        expect(api.patch).toHaveBeenCalledWith("/contractor-verification/applications/1/review/", {
            status: "approved",
            review_note: ""
        })
    );
});
