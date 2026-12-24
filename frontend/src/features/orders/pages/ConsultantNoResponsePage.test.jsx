import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import api from "../../../shared/api/api";
import { ConsultantNoResponsePage } from "./ConsultantNoResponsePage";

vi.mock("../../../shared/api/api", () => ({ default: { get: vi.fn() } }));
afterEach(() => {
    cleanup();
    vi.resetAllMocks();
});

it("lists orders waiting for P1/P2 with a clickable phone number", async () => {
    const threeDaysAgo = new Date(Date.now() - 72 * 3_600_000).toISOString();
    api.get.mockResolvedValue({
        data: [
            {
                id: 4,
                category_name: "Hydraulika",
                city: "Warszawa",
                client_name: "Anna Nowak",
                client_phone: "500600700",
                waiting_since: threeDaysAgo,
                awaiting_step: "P2",
                attempts_count: 0,
                last_attempt_at: null
            }
        ]
    });

    render(
        <MemoryRouter>
            <ConsultantNoResponsePage />
        </MemoryRouter>
    );

    expect(await screen.findByRole("link", { name: "500600700" })).toHaveAttribute(
        "href",
        "tel:500600700"
    );
    expect(
        screen.getByText(/Czeka od 3 dni na odpowiedź: czy praca została wykonana prawidłowo/)
    ).toBeInTheDocument();
    expect(screen.getByText("Próby kontaktu: 0")).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith("/consultant/no-response/");
});
