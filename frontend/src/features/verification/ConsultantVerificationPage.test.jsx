import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ConsultantVerificationPage } from "./ConsultantVerificationPage";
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

it("pozwala konsultantowi zaakceptować zgłoszenie z uwagami", async () => {
    useAuth.mockReturnValue({ user: { is_consultant: true } });
    api.get.mockResolvedValue({ data: { results: [application], next: null, previous: null } });
    api.patch.mockResolvedValue({ data: {} });
    render(<ConsultantVerificationPage />);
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
    render(<ConsultantVerificationPage />);
    expect(screen.getByRole("alert")).toHaveTextContent("tylko dla konsultantów");
    expect(api.get).not.toHaveBeenCalled();
});

it("pozwala konsultantowi cofnąć zatwierdzenie z powodem", async () => {
    useAuth.mockReturnValue({ user: { is_consultant: true } });
    api.get.mockResolvedValue({
        data: { results: [{ ...application, status: "approved" }], next: null, previous: null }
    });
    api.patch.mockResolvedValue({ data: {} });
    render(<ConsultantVerificationPage />);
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
    render(<ConsultantVerificationPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Zaakceptuj ponownie" }));
    await waitFor(() =>
        expect(api.patch).toHaveBeenCalledWith("/contractor-verification/applications/1/review/", {
            status: "approved",
            review_note: ""
        })
    );
});

it("pobiera tylko dane panelu konsultanta i filtruje zgłoszenia", async () => {
    useAuth.mockReturnValue({ user: { roles: ["consultant"] } });
    api.get.mockResolvedValue({ data: { results: [], next: null, previous: null } });
    render(<ConsultantVerificationPage />);
    await screen.findByText("Brak zgłoszeń o wybranym statusie.");
    expect(api.get).toHaveBeenCalledTimes(1);
    expect(api.get).toHaveBeenCalledWith("/contractor-verification/applications/", {
        params: { page: 1, status: "pending" }
    });
    expect(screen.queryByRole("button", { name: "Wyślij zgłoszenie" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Status zgłoszenia"), { target: { value: "approved" } });
    await waitFor(() =>
        expect(api.get).toHaveBeenLastCalledWith("/contractor-verification/applications/", {
            params: { page: 1, status: "approved" }
        })
    );
});

it("pozwala odrzucić zgłoszenie", async () => {
    useAuth.mockReturnValue({ user: { is_consultant: true } });
    api.get.mockResolvedValue({ data: { results: [application], next: null, previous: null } });
    api.patch.mockResolvedValue({ data: {} });
    render(<ConsultantVerificationPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Odrzuć" }));
    await waitFor(() =>
        expect(api.patch).toHaveBeenCalledWith("/contractor-verification/applications/1/review/", {
            status: "rejected",
            review_note: ""
        })
    );
    expect(await screen.findByText("Zgłoszenie odrzucone.")).toBeInTheDocument();
});
