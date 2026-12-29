import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import api from "../../../shared/api/api";
import { useAuth } from "../../auth/useAuth";
import { ConsultantOrdersPage } from "./ConsultantOrdersPage";

vi.mock("../../../shared/api/api", () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock("../../auth/useAuth", () => ({ useAuth: vi.fn() }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });
function show(path = "/consultant/orders") {
    return render(<MemoryRouter initialEntries={[path]}><Routes><Route path="/consultant/orders" element={<ConsultantOrdersPage />} /><Route path="/consultant/orders/:id" element={<ConsultantOrdersPage />} /></Routes></MemoryRouter>);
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


it("shows flexible and fixed dates in the list", async () => {
    useAuth.mockReturnValue({ user: { roles: ["consultant"] } });
    api.get.mockResolvedValue({ data: [
        { id: 1, category_name: "Hydraulika", city: "Warszawa", is_flexible_date: true, requested_date: null },
        { id: 2, category_name: "Zakupy", city: "Kraków", is_flexible_date: false, requested_date: "2026-12-10" }
    ] });
    show();
    expect(await screen.findByText(/Warszawa · Elastyczny termin/)).toBeInTheDocument();
    expect(screen.getByText(/Kraków · 10.12.2026/)).toBeInTheDocument();
});

it("shows any time for an empty time preference", async () => {
    useAuth.mockReturnValue({ user: { roles: ["consultant"] } });
    api.get.mockResolvedValue({ data: { id: 1, offers: [], preferred_time_of_day: "" } });
    show("/consultant/orders/1");
    expect(await screen.findByText("Dowolna")).toBeInTheDocument();
});

it("clears a previous error after navigation loads data successfully", async () => {
    useAuth.mockReturnValue({ user: { roles: ["consultant"] } });
    api.get.mockRejectedValueOnce({ response: { status: 500 } })
        .mockResolvedValueOnce({ data: [] });
    function TestPage() {
        return <><Link to="/consultant/orders">Back to list</Link><ConsultantOrdersPage /></>;
    }
    render(<MemoryRouter initialEntries={["/consultant/orders/1"]}><Routes>
        <Route path="/consultant/orders/:id?" element={<TestPage />} />
    </Routes></MemoryRouter>);
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("link", { name: "Back to list" }));
    expect(await screen.findByText("Brak zleceń w tej grupie.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("lets the consultant close a complaint with a note", async () => {
    useAuth.mockReturnValue({ user: { roles: ["consultant"] } });
    api.get.mockResolvedValue({ data: { id: 1, status: "COMPLAINT", offers: [] } });
    api.post.mockResolvedValue({ data: { id: 1, status: "COMPLETED" } });
    show("/consultant/orders/1");
    fireEvent.change(await screen.findByLabelText(/Notatka z rozstrzygnięcia/), { target: { value: "Zwrot za część" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz decyzję" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/consultant/orders/1/resolve/", { decision: "CLOSED", note: "Zwrot za część" }));
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
});

it("records a contact attempt for an order awaiting acceptance", async () => {
    useAuth.mockReturnValue({ user: { roles: ["consultant"] } });
    api.get.mockResolvedValue({ data: { id: 1, status: "AWAITING_ACCEPTANCE", offers: [], contact_attempts: [] } });
    api.post.mockResolvedValue({ data: { id: 9 } });
    show("/consultant/orders/1");
    fireEvent.change(await screen.findByLabelText("Notatka z próby kontaktu"), { target: { value: "Nie odbiera" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz próbę kontaktu" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/consultant/orders/1/contact-attempts/", { outcome: "NO_ANSWER", note: "Nie odbiera" }));
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
});

it("orders a rework with a date and does not send an empty date", async () => {
    useAuth.mockReturnValue({ user: { roles: ["consultant"] } });
    api.get.mockResolvedValue({ data: { id: 1, status: "COMPLAINT", offers: [] } });
    api.post.mockResolvedValue({ data: { id: 1, status: "ASSIGNED" } });
    show("/consultant/orders/1");
    fireEvent.click(await screen.findByLabelText("Zleć poprawkę"));
    fireEvent.change(screen.getByLabelText(/Notatka z rozstrzygnięcia/), { target: { value: "Poprawka uszczelki" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz decyzję" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/consultant/orders/1/resolve/", { decision: "REWORK", note: "Poprawka uszczelki" }));
    fireEvent.change(screen.getByLabelText(/Termin poprawki/), { target: { value: "2099-01-15" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz decyzję" }));
    await waitFor(() => expect(api.post).toHaveBeenLastCalledWith("/consultant/orders/1/resolve/", { decision: "REWORK", note: "Poprawka uszczelki", rework_date: "2099-01-15" }));
});

it("settles partial work with an agreed amount", async () => {
    useAuth.mockReturnValue({ user: { roles: ["consultant"] } });
    api.get.mockResolvedValue({ data: { id: 1, status: "COMPLAINT", offers: [] } });
    api.post.mockResolvedValue({ data: { id: 1, status: "COMPLETED" } });
    show("/consultant/orders/1");
    fireEvent.click(await screen.findByLabelText("Wykonano częściowo"));
    fireEvent.change(screen.getByLabelText(/Uzgodniona kwota/), { target: { value: "100" } });
    fireEvent.change(screen.getByLabelText(/Notatka z rozstrzygnięcia/), { target: { value: "Jeden kran z dwóch" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz decyzję" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/consultant/orders/1/resolve/", { decision: "PARTIAL", note: "Jeden kran z dwóch", agreed_amount: "100" }));
});
