import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import api from "../../../shared/api/api";
import { useAuth } from "../../auth/useAuth";
import { ConsultantOrdersPage } from "./ConsultantOrdersPage";

vi.mock("../../../shared/api/api", () => ({ default: { get: vi.fn() } }));
vi.mock("../../auth/useAuth", () => ({ useAuth: vi.fn() }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });
function show(path = "/consultant/orders") {
    render(<MemoryRouter initialEntries={[path]}><Routes><Route path="/consultant/orders" element={<ConsultantOrdersPage />} /><Route path="/consultant/orders/:id" element={<ConsultantOrdersPage />} /></Routes></MemoryRouter>);
}
it("blocks users without consultant role", () => {
    useAuth.mockReturnValue({ user: { roles: ["client"] } });
    show();
    expect(screen.getByRole("alert").textContent).toContain("tylko dla konsultantów");
    expect(api.get).not.toHaveBeenCalled();
});
it("requests the selected group and displays the empty state", async () => {
    useAuth.mockReturnValue({ user: { roles: ["consultant"] } });
    api.get.mockResolvedValue({ data: [] });
    show();
    await screen.findByText("Brak zleceń w tej grupie.");
    expect(api.get).toHaveBeenCalledWith("/consultant/orders/?group=active");
    fireEvent.click(screen.getByRole("button", { name: "Zakończone" }));
    await waitFor(() => expect(api.get).toHaveBeenCalledWith("/consultant/orders/?group=completed"));
});
it("shows both phone contacts and accepted amount in details", async () => {
    useAuth.mockReturnValue({ user: { roles: ["consultant"] } });
    api.get.mockResolvedValue({ data: { id: 1, status: "ASSIGNED", client_name: "Anna", client_phone: "500600700", contractor_name: "Jan", contractor_phone: "600700800", offers: [{ id: 2, accepted: true, price: "150.00", contractor_name: "Jan", visits: [] }] } });
    show("/consultant/orders/1");
    expect(await screen.findByRole("link", { name: "500600700" })).toHaveAttribute("href", "tel:500600700");
    expect(screen.getByRole("link", { name: "600700800" })).toHaveAttribute("href", "tel:600700800");
    expect(screen.getAllByText("150 zł").length).toBeGreaterThan(0);
});

it.each([
    [false, null, "UNDER_CLARIFICATION", "Wyjaśnienie niewykonania pracy", "Zdjęcie do wyjaśnienia"],
    [true, false, "COMPLAINT", "Opis reklamacji", "Zdjęcie reklamacji"]
])("shows the reason with the correct label for P1=%s and P2=%s", async (p1, p2, status, label, photoLabel) => {
    useAuth.mockReturnValue({ user: { roles: ["consultant"] } });
    api.get.mockResolvedValue({ data: {
        id: 1, status, offers: [{ id: 2, price: "150.00", visits: [{
            id: 3, p1_answer: p1, p2_answer: p2,
            complaint_description: "Wykonawca nie wykonał uzgodnionych prac.",
            complaint_photo: "/media/visits/complaints/problem.png"
        }] }]
    } });
    show("/consultant/orders/1");
    expect(await screen.findByText(label)).toBeInTheDocument();
    expect(screen.getByText("Wykonawca nie wykonał uzgodnionych prac.")).toBeInTheDocument();
    expect(screen.getByText(photoLabel)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Zobacz zdjęcie" })).toHaveAttribute("href", "/media/visits/complaints/problem.png");
});
