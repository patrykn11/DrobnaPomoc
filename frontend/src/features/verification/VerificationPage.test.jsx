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

const categories = [
    { id: 2, name: "Hydraulika" },
    { id: 8, name: "Sprzątanie" }
];
const application = {
    id: 1,
    contractor_name: "Jan Kowalski",
    contractor_email: "jan@example.com",
    status: "PENDING",
    service_categories: [2],
    answers: [{ id: 1, question_text: "Doświadczenie?", answer: "Pięć lat" }],
    submitted_at: "2026-12-05T10:00:00Z"
};

function mockResponses(applications = [], availableCategories = categories) {
    api.get.mockImplementation((url) =>
        Promise.resolve({
            data:
                url === "/categories/"
                    ? availableCategories
                    : url.endsWith("questions/")
                      ? [{ id: 5, text: "Doświadczenie?", is_required: true }]
                      : url === "/accounts/me/"
                        ? { roles: ["client"] }
                        : { results: applications, next: null, previous: null }
        })
    );
}

async function fillApplication() {
    fireEvent.change(await screen.findByLabelText(/Doświadczenie/), {
        target: { value: "Pięć lat" }
    });
    fireEvent.change(screen.getByLabelText("Miasto (wymagane)"), { target: { value: "Warszawa" } });
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "25" } });
    fireEvent.change(screen.getByLabelText("Opis usług (wymagane)"), {
        target: { value: "Drobne naprawy" }
    });
}

it.each([
    ["jedną kategorię", [2]],
    ["kilka kategorii", [2, 8]]
])("wysyła %s wraz ze zgłoszeniem", async (_, ids) => {
    useAuth.mockReturnValue({ user: { roles: ["client"] } });
    mockResponses();
    api.post.mockResolvedValue({ data: application });
    render(<VerificationPage />);
    await fillApplication();
    for (const id of ids) {
        const tile = screen.getByRole("button", {
            name: categories.find((category) => category.id === id).name
        });
        fireEvent.click(tile);
        expect(tile).toHaveAttribute("aria-pressed", "true");
    }
    fireEvent.click(screen.getByRole("button", { name: "Wyślij zgłoszenie" }));
    await waitFor(() =>
        expect(api.post).toHaveBeenCalledWith("/contractor-verification/applications/me/", {
            city: "Warszawa",
            service_radius_km: 25,
            description: "Drobne naprawy",
            service_categories: ids,
            answers: [{ question: 5, answer: "Pięć lat" }]
        })
    );
    expect(await screen.findByText(/Zgłoszenie zostało wysłane/)).toBeInTheDocument();
});

it("blokuje brak kategorii i pozwala odznaczyć wybrany kafelek", async () => {
    useAuth.mockReturnValue({ user: { roles: ["client"] } });
    mockResponses();
    render(<VerificationPage />);
    await fillApplication();
    fireEvent.click(screen.getByRole("button", { name: "Wyślij zgłoszenie" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
        "Wybierz co najmniej jedną kategorię"
    );
    expect(api.post).not.toHaveBeenCalled();
    const tile = screen.getByRole("button", { name: "Hydraulika" });
    fireEvent.click(tile);
    expect(tile).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    fireEvent.click(tile);
    expect(tile).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByRole("button", { name: "Wyślij zgłoszenie" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
        "Wybierz co najmniej jedną kategorię"
    );
    expect(api.post).not.toHaveBeenCalled();
});

it("blokuje wysłanie, gdy nie ma dostępnych kategorii", async () => {
    useAuth.mockReturnValue({ user: { roles: ["client"] } });
    mockResponses([], []);
    render(<VerificationPage />);
    expect(await screen.findByText(/Brak dostępnych kategorii/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Wyślij zgłoszenie" })).toBeDisabled();
});

it("pokazuje konsultantowi nazwy kategorii i wysyła status APPROVED", async () => {
    useAuth.mockReturnValue({ user: { is_consultant: true } });
    mockResponses([application]);
    api.patch.mockResolvedValue({ data: {} });
    render(<VerificationPage consultant />);
    expect(await screen.findByText("Jan Kowalski")).toBeInTheDocument();
    expect(screen.getByText("Hydraulika")).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith("/contractor-verification/applications/", {
        params: { page: 1, status: "PENDING" }
    });
    fireEvent.change(screen.getByLabelText(/Uwagi dla/), { target: { value: "Zweryfikowano" } });
    fireEvent.click(screen.getByRole("button", { name: "Zaakceptuj" }));
    await waitFor(() =>
        expect(api.patch).toHaveBeenCalledWith("/contractor-verification/applications/1/review/", {
            status: "APPROVED",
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
    mockResponses([{ ...application, status: "APPROVED" }]);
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
});

it("pozwala ponownie zaakceptować cofnięte zgłoszenie", async () => {
    useAuth.mockReturnValue({ user: { is_consultant: true } });
    mockResponses([{ ...application, status: "REVOKED" }]);
    api.patch.mockResolvedValue({ data: {} });
    render(<VerificationPage consultant />);
    fireEvent.click(await screen.findByRole("button", { name: "Zaakceptuj ponownie" }));
    await waitFor(() =>
        expect(api.patch).toHaveBeenCalledWith("/contractor-verification/applications/1/review/", {
            status: "APPROVED",
            review_note: ""
        })
    );
});
