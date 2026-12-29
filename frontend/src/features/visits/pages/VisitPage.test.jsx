import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import api from "../../../shared/api/api";
import { VisitPage } from "./VisitPage";

vi.mock("../../../shared/api/api", () => ({
    default: {
        get: vi.fn(),
        post: vi.fn()
    }
}));

// Domyślnie stronę ogląda wykonawca (id 2); test konsultanta podmienia użytkownika
const DEFAULT_USER = { id: 2 };
const auth = vi.hoisted(() => ({ user: { id: 2 } }));

vi.mock("../../auth/useAuth", () => ({
    useAuth: () => auth
}));

const VISIT = {
    id: 7,
    order: 5,
    category_name: "Hydraulika",
    price: "120.00",
    contractor: 2,
    contractor_name: "Jan Kowalski",
    scheduled_date: "2099-12-09",
    code: "0427",
    status: "SCHEDULED",
    street: "Puławska",
    building_number: "15",
    apartment_number: "3",
    postal_code: "02-515",
    city: "Warszawa",
    recipient_name: "",
    recipient_phone: ""
};

function renderPage() {
    render(
        <MemoryRouter initialEntries={["/visits/7"]}>
            <Routes>
                <Route path="/visits/:id" element={<VisitPage />} />
            </Routes>
        </MemoryRouter>
    );
}

describe("VisitPage", () => {
    afterEach(() => {
        cleanup();
        vi.resetAllMocks();
        auth.user = DEFAULT_USER;
    });

    it("przy zleceniu telefonicznym każe konsultantowi podyktować kod dzwoniącemu", async () => {
        auth.user = { id: 4, roles: ["client", "consultant"] };
        api.get.mockResolvedValueOnce({
            data: { ...VISIT, contractor: 9, order_channel: "PHONE" }
        });
        renderPage();

        expect(await screen.findByRole("note")).toHaveTextContent(
            "Podyktuj ten kod osobie dzwoniącej."
        );
        expect(screen.queryByText(/Ważne dla Twojego bezpieczeństwa/)).toBeNull();
        expect(
            screen.getByRole("link", { name: "Wróć do zlecenia telefonicznego" })
        ).toHaveAttribute("href", "/consultant/phone-orders/5");
    });

    it("pokazuje wykonawcy kod i pełny adres", async () => {
        api.get.mockResolvedValueOnce({ data: VISIT });
        renderPage();

        expect(await screen.findByText("0427")).toBeInTheDocument();
        expect(screen.getByText("Puławska 15/3, 02-515 Warszawa")).toBeInTheDocument();
        expect(screen.queryByRole("note")).toBeNull();
        expect(screen.getByRole("link", { name: "Wróć do moich ofert" })).toBeInTheDocument();
        expect(api.get).toHaveBeenCalledWith("/visits/7/");
    });

    it("przy gotówce wykonawca wpłaca prowizję, zanim zobaczy adres", async () => {
        const hidden = {
            ...VISIT,
            street: null,
            building_number: null,
            apartment_number: null,
            postal_code: null,
            payment_method: "CASH",
            payments: [],
            commission_due: true,
            commission_amount: "12.00"
        };
        api.get.mockResolvedValueOnce({ data: hidden });
        api.post.mockResolvedValueOnce({
            data: {
                ...VISIT,
                payment_method: "CASH",
                commission_due: false,
                payments: [
                    {
                        id: 1,
                        kind_label: "Prowizja wpłacona przez wykonawcę",
                        amount: "12.00",
                        created_at: "2026-12-24T10:00:00Z"
                    }
                ]
            }
        });
        renderPage();

        expect(await screen.findByText(/pełny adres zobaczysz po wpłacie/)).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Rozpocznij wizytę" })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Wpłać prowizję" }));

        expect(await screen.findByText("Puławska 15/3, 02-515 Warszawa")).toBeInTheDocument();
        expect(screen.getByText("Prowizja wpłacona przez wykonawcę")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Rozpocznij wizytę" })).toBeInTheDocument();
        expect(api.post).toHaveBeenCalledWith("/visits/7/pay-commission/");
    });

    it("pokazuje zleceniodawcy wykonawcę i link do zlecenia", async () => {
        api.get.mockResolvedValueOnce({ data: { ...VISIT, contractor: 9 } });
        renderPage();

        expect(await screen.findByText("Jan Kowalski")).toBeInTheDocument();
        expect(screen.getByRole("note")).toHaveTextContent("Zapytaj wykonawcę o kod.");
        expect(screen.getByRole("link", { name: "Wróć do zlecenia" })).toHaveAttribute(
            "href",
            "/orders/5"
        );
    });

    it("pozwala zleceniodawcy zgłosić, że wykonawca nie przyszedł (SC-01)", async () => {
        const today = { ...VISIT, contractor: 9, scheduled_date: "2020-01-01" };
        api.get.mockResolvedValueOnce({ data: today });
        api.post.mockResolvedValueOnce({
            data: { ...today, status: "CANCELLED", code: null, cancel_reason: "Nikt nie przyszedł" }
        });
        renderPage();

        fireEvent.click(await screen.findByRole("button", { name: "Wykonawca nie przyszedł" }));
        fireEvent.change(screen.getByLabelText("Powód"), {
            target: { value: "Nikt nie przyszedł" }
        });
        fireEvent.click(screen.getByRole("button", { name: "Anuluj wizytę" }));

        expect(await screen.findByText(/Zlecenie wróciło do wyboru wykonawcy/)).toBeInTheDocument();
        expect(screen.getByText("Nikt nie przyszedł")).toBeInTheDocument();
        expect(api.post).toHaveBeenCalledWith("/visits/7/cancel/", {
            kind: "NO_SHOW",
            reason: "Nikt nie przyszedł"
        });
    });

    it("nie pozwala zgłosić nieobecności przed dniem wizyty", async () => {
        api.get.mockResolvedValueOnce({ data: { ...VISIT, contractor: 9 } });
        renderPage();

        expect(await screen.findByText("Jan Kowalski")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Wykonawca nie przyszedł" })).toBeNull();
    });

    it("pozwala wykonawcy rozpocząć wizytę po porównaniu kodu i ją zakończyć", async () => {
        api.get.mockResolvedValueOnce({ data: VISIT });
        api.post
            .mockResolvedValueOnce({ data: { ...VISIT, status: "IN_PROGRESS" } })
            .mockResolvedValueOnce({ data: { ...VISIT, status: "COMPLETED" } });
        renderPage();

        const start = await screen.findByRole("button", { name: "Rozpocznij wizytę" });
        expect(start).toBeDisabled();
        fireEvent.click(screen.getByLabelText(/Kod został porównany/));
        fireEvent.click(start);

        fireEvent.click(await screen.findByRole("button", { name: "Zakończ pracę" }));
        expect(await screen.findByText(/wizyta została zakończona/)).toBeInTheDocument();
        expect(api.post.mock.calls.map(([url]) => url)).toEqual([
            "/visits/7/start/",
            "/visits/7/finish/"
        ]);
        expect(screen.queryByRole("button", { name: "Zakończ pracę" })).toBeNull();
    });

    it("pyta zleceniodawcę o P1, potem o P2 i pozwala zgłosić reklamację z opisem i zdjęciem", async () => {
        const finished = { ...VISIT, contractor: 9, status: "COMPLETED", p1_answer: null };
        const photo = new File(["img"], "usterka.png", { type: "image/png" });
        api.get.mockResolvedValueOnce({ data: finished });
        api.post
            .mockResolvedValueOnce({ data: { ...finished, p1_answer: true } })
            .mockResolvedValueOnce({
                data: {
                    ...finished,
                    p1_answer: true,
                    p2_answer: false,
                    complaint_description: "Kran nadal kapie.",
                    complaint_photo: "http://backend:8000/media/visits/complaints/usterka.png"
                }
            });
        renderPage();

        expect(await screen.findByText("Czy praca została wykonana?")).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "Tak" }));

        expect(await screen.findByText(/wykonana prawidłowo/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "Nie" }));

        expect(screen.getByText("Zgłoszenie reklamacji")).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "Zgłoś reklamację" }));
        expect(screen.getByText("Opisz powód reklamacji.")).toBeInTheDocument();
        expect(api.post).toHaveBeenCalledTimes(1);

        fireEvent.change(screen.getByLabelText("Opis reklamacji"), {
            target: { value: "Kran nadal kapie." }
        });
        fireEvent.change(screen.getByLabelText(/^Zdjęcie/), {
            target: { files: [photo] }
        });
        expect(screen.getByText("usterka.png")).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Zgłoś reklamację" }));

        expect(await screen.findByText(/Zgłosiliśmy reklamację/)).toBeInTheDocument();
        expect(screen.getByText("Kran nadal kapie.")).toBeInTheDocument();
        expect(screen.getByAltText("Zdjęcie dołączone do reklamacji")).toHaveAttribute(
            "src",
            "/media/visits/complaints/usterka.png"
        );
        expect(api.post.mock.calls[0]).toEqual([
            "/visits/7/confirm/",
            { step: "P1", answer: true }
        ]);
        const [url, payload, config] = api.post.mock.calls[1];
        expect(url).toBe("/visits/7/confirm/");
        expect(payload).toBeInstanceOf(FormData);
        expect(payload.get("step")).toBe("P2");
        expect(payload.get("answer")).toBe("false");
        expect(payload.get("complaint_description")).toBe("Kran nadal kapie.");
        expect(payload.get("complaint_photo").name).toBe("usterka.png");
        expect(config.headers["Content-Type"]).toBe("multipart/form-data");
    });

    it("pozwala przekazać sprawę do wyjaśnienia z opisem i zdjęciem po P1 = nie", async () => {
        const finished = { ...VISIT, contractor: 9, status: "COMPLETED", p1_answer: null };
        const photo = new File(["img"], "brak.png", { type: "image/png" });
        api.get.mockResolvedValueOnce({ data: finished });
        api.post.mockResolvedValueOnce({
            data: {
                ...finished,
                p1_answer: false,
                complaint_description: "Praca nie została zaczęta.",
                complaint_photo: "http://backend:8000/media/visits/complaints/brak.png"
            }
        });
        renderPage();

        expect(await screen.findByText("Czy praca została wykonana?")).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "Nie" }));

        expect(screen.getByText("Przekazanie sprawy do wyjaśnienia")).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "Wyślij do wyjaśnienia" }));
        expect(screen.getByText("Opisz, co się stało.")).toBeInTheDocument();
        expect(api.post).not.toHaveBeenCalled();

        fireEvent.change(screen.getByLabelText("Opis sytuacji"), {
            target: { value: "Praca nie została zaczęta." }
        });
        fireEvent.change(screen.getByLabelText(/^Zdjęcie/), {
            target: { files: [photo] }
        });
        fireEvent.click(screen.getByRole("button", { name: "Wyślij do wyjaśnienia" }));

        expect(
            await screen.findByText(/Przekazaliśmy zlecenie konsultantowi do wyjaśnienia/)
        ).toBeInTheDocument();
        expect(screen.getByText("Praca nie została zaczęta.")).toBeInTheDocument();
        expect(screen.getByAltText("Zdjęcie dołączone do zgłoszenia")).toHaveAttribute(
            "src",
            "/media/visits/complaints/brak.png"
        );
        const [url, payload, config] = api.post.mock.calls[0];
        expect(url).toBe("/visits/7/confirm/");
        expect(payload).toBeInstanceOf(FormData);
        expect(payload.get("step")).toBe("P1");
        expect(payload.get("answer")).toBe("false");
        expect(payload.get("complaint_description")).toBe("Praca nie została zaczęta.");
        expect(payload.get("complaint_photo").name).toBe("brak.png");
        expect(config.headers["Content-Type"]).toBe("multipart/form-data");
    });

    it("pozwala zleceniodawcy ocenić wykonawcę po P2 = tak i wyświetla ocenę", async () => {
        const confirmed = {
            ...VISIT,
            contractor: 9,
            status: "COMPLETED",
            p1_answer: true,
            p2_answer: true,
            review: null
        };
        api.get.mockResolvedValueOnce({ data: confirmed });
        api.post.mockResolvedValueOnce({
            data: {
                ...confirmed,
                review: { id: 3, rating: 4, comment: "Punktualny.", created_at: "2099-12-09" }
            }
        });
        renderPage();

        expect(
            await screen.findByRole("heading", { name: "Oceń wykonawcę: Jan Kowalski" })
        ).toBeInTheDocument();
        fireEvent.click(screen.getByLabelText("4 – Dobrze"));
        fireEvent.change(screen.getByLabelText(/^Komentarz/), {
            target: { value: "Punktualny." }
        });
        fireEvent.click(screen.getByRole("button", { name: "Wyślij ocenę" }));

        expect(await screen.findByText("4/5")).toBeInTheDocument();
        expect(screen.getByText("Punktualny.")).toBeInTheDocument();
        expect(api.post).toHaveBeenCalledWith("/visits/7/review/", {
            rating: 4,
            comment: "Punktualny."
        });
    });

    it("pokazuje błąd z serwera i nie zmienia stanu, gdy start wizyty się nie uda", async () => {
        api.get.mockResolvedValueOnce({ data: VISIT });
        api.post.mockRejectedValueOnce({
            response: { status: 400, data: ["Można rozpocząć tylko zaplanowaną wizytę."] }
        });
        renderPage();

        fireEvent.click(await screen.findByLabelText(/Kod został porównany/));
        fireEvent.click(screen.getByRole("button", { name: "Rozpocznij wizytę" }));

        expect(await screen.findByRole("alert")).toHaveTextContent(
            "Można rozpocząć tylko zaplanowaną wizytę."
        );
        expect(screen.getByRole("button", { name: "Rozpocznij wizytę" })).toBeEnabled();
        expect(screen.getByText("0427")).toBeInTheDocument();
    });

    it("informuje wykonawcę o reklamacji po zakończonej wizycie", async () => {
        api.get.mockResolvedValueOnce({
            data: { ...VISIT, status: "COMPLETED", order_status: "COMPLAINT" }
        });
        renderPage();

        expect(
            await screen.findByText(/Zleceniodawca złożył reklamację jakości pracy/)
        ).toBeInTheDocument();
    });

    it("pokazuje komunikat, gdy wizyta nie istnieje lub jest cudza", async () => {
        api.get.mockRejectedValueOnce({ response: { status: 404, data: {} } });
        renderPage();

        expect(await screen.findByRole("alert")).toHaveTextContent("Nie znaleziono wizyty");
    });
});
