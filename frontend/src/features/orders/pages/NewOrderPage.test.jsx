import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import api from "../../../shared/api/api";
import { NewOrderPage } from "./NewOrderPage";

vi.mock("../../../shared/api/api", () => ({
    default: {
        get: vi.fn(),
        post: vi.fn()
    }
}));

const CATEGORIES = [
    { id: 1, name: "Hydraulika", min_price: "100.00", max_price: "400.00" },
    { id: 2, name: "Zakupy", min_price: "20.00", max_price: "80.00" }
];

function fill(label, value) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function click(name) {
    fireEvent.click(screen.getByRole("button", { name }));
}

async function renderPage(url = "/orders/new") {
    render(
        <MemoryRouter initialEntries={[url]}>
            <NewOrderPage />
        </MemoryRouter>
    );
    await screen.findByLabelText("Kategoria usługi");
}

function fillOrder() {
    fill("Kategoria usługi", "1");
    fill("Opis", "Cieknący kran");
    fill("Termin", "2099-12-10");
    fill("Ulica", "Puławska");
    fill("Numer budynku", "15");
    fill("Kod pocztowy", "02515");
    fill("Miasto", "Warszawa");
}

describe("NewOrderPage", () => {
    beforeEach(() => {
        // Strona pobiera kategorie i zapisanych odbiorców (WU-16)
        api.get.mockImplementation((url) =>
            Promise.resolve({ data: url === "/recipients/" ? [] : CATEGORIES })
        );
    });

    afterEach(() => {
        cleanup();
        vi.resetAllMocks();
    });

    it("pokazuje widełki cenowe wybranej kategorii", async () => {
        await renderPage();
        expect(screen.queryByText("100–400 zł")).not.toBeInTheDocument();

        fill("Kategoria usługi", "1");

        expect(screen.getByText("100–400 zł")).toBeInTheDocument();
    });

    it("pokazuje błędy, ustawia fokus na pierwszym i niczego nie wysyła", async () => {
        await renderPage();

        click("Dalej: podsumowanie");

        expect(screen.getByText("Wybierz kategorię usługi.")).toBeInTheDocument();
        expect(screen.getByText("Podaj kod pocztowy.")).toBeInTheDocument();
        expect(screen.getByLabelText("Kategoria usługi")).toHaveFocus();
        expect(screen.getByLabelText("Kategoria usługi")).toBeInvalid();
        expect(api.post).not.toHaveBeenCalled();
    });

    it("odrzuca termin z przeszłości i niepełny kod pocztowy", async () => {
        await renderPage();
        fillOrder();
        fill("Termin", "2020-01-01");
        fill("Kod pocztowy", "025");

        click("Dalej: podsumowanie");

        expect(screen.getByText("Termin nie może być w przeszłości.")).toBeInTheDocument();
        expect(screen.getByText("Wpisz kod w formacie 00-000.")).toBeInTheDocument();
    });

    it("wysyła zlecenie dopiero po potwierdzeniu podsumowania", async () => {
        api.post.mockResolvedValueOnce({ data: { id: 7 } });
        await renderPage();
        fillOrder();

        click("Dalej: podsumowanie");

        expect(screen.getByRole("heading", { name: "Sprawdź zlecenie" })).toHaveFocus();
        expect(screen.getByText("Puławska 15, 02-515 Warszawa")).toBeInTheDocument();
        expect(api.post).not.toHaveBeenCalled();

        click("Wyślij zlecenie");

        expect(
            await screen.findByRole("heading", { name: "Zlecenie wysłane" })
        ).toBeInTheDocument();
        expect(api.post).toHaveBeenCalledTimes(1);
        expect(api.post).toHaveBeenCalledWith(
            "/orders/",
            {
                category: 1,
                description: "Cieknący kran",
                requested_date: "2099-12-10",
                is_flexible_date: false,
                preferred_time_of_day: "",
                street: "Puławska",
                building_number: "15",
                apartment_number: "",
                postal_code: "02-515",
                city: "Warszawa"
            },
            undefined
        );
    });

    it("zachowuje dane po powrocie z podsumowania", async () => {
        await renderPage();
        fillOrder();

        click("Dalej: podsumowanie");
        click("Popraw dane");

        expect(screen.getByLabelText("Opis")).toHaveValue("Cieknący kran");
        expect(screen.getByLabelText("Kod pocztowy")).toHaveValue("02-515");
    });

    it("wymaga danych i zgody odbiorcy przy zleceniu dla bliskiej osoby", async () => {
        api.post.mockResolvedValueOnce({ data: { id: 8 } });
        await renderPage("/orders/new?forSomeone=1");
        expect(screen.getByLabelText("Dla bliskiej osoby")).toBeChecked();
        fillOrder();

        click("Dalej: podsumowanie");

        expect(screen.getByText("Podaj imię i nazwisko odbiorcy.")).toBeInTheDocument();
        expect(screen.getByText("Zgoda odbiorcy jest wymagana.")).toBeInTheDocument();

        fill("Imię i nazwisko odbiorcy", "Anna Nowak");
        fill("Telefon odbiorcy", "500 600 700");
        fireEvent.click(screen.getByLabelText(/Odbiorca zgodził się/i));
        click("Dalej: podsumowanie");
        click("Wyślij zlecenie");

        await screen.findByRole("heading", { name: "Zlecenie wysłane" });
        expect(api.post.mock.calls[0][1]).toMatchObject({
            recipient_name: "Anna Nowak",
            recipient_phone: "500 600 700",
            recipient_consent: true
        });
    });

    it("wypełnia dane zapisanego odbiorcy i zapisuje go po wysłaniu zlecenia", async () => {
        const saved = {
            id: 3,
            name: "Maria Nowak",
            phone: "600100200",
            street: "Puławska",
            building_number: "15",
            apartment_number: "",
            postal_code: "02-515",
            city: "Warszawa"
        };
        api.get.mockImplementation((url) =>
            Promise.resolve({ data: url === "/recipients/" ? [saved] : CATEGORIES })
        );
        api.post.mockResolvedValueOnce({ data: { id: 14 } });
        // Zapis odbiorcy, który nigdy nie kończy się - potwierdzenie zlecenia i tak widać
        api.post.mockReturnValueOnce(new Promise(() => {}));
        await renderPage("/orders/new?forSomeone=1");

        await screen.findByLabelText(/Zapisany odbiorca/);
        fireEvent.click(screen.getByLabelText(/Odbiorca zgodził się/i));
        fill(/Zapisany odbiorca/, "3");
        expect(screen.getByLabelText("Imię i nazwisko odbiorcy")).toHaveValue("Maria Nowak");
        expect(screen.getByLabelText("Ulica")).toHaveValue("Puławska");
        // Zgoda dotyczy konkretnej osoby - po wyborze odbiorcy trzeba ją potwierdzić od nowa
        expect(screen.getByLabelText(/Odbiorca zgodził się/i)).not.toBeChecked();
        fill("Kategoria usługi", "1");
        fill("Opis", "Zakupy na tydzień");
        fill("Termin", "2099-12-10");
        fireEvent.click(screen.getByLabelText(/Odbiorca zgodził się/i));
        fireEvent.click(screen.getByLabelText(/Zapisz dane odbiorcy/i));
        click("Dalej: podsumowanie");
        click("Wyślij zlecenie");

        await screen.findByRole("heading", { name: "Zlecenie wysłane" });
        expect(api.post).toHaveBeenLastCalledWith("/recipients/", {
            name: "Maria Nowak",
            phone: "600100200",
            street: "Puławska",
            building_number: "15",
            apartment_number: "",
            postal_code: "02-515",
            city: "Warszawa"
        });
    });

    it("nie wysyła danych odbiorcy po przełączeniu na zlecenie dla siebie", async () => {
        api.post.mockResolvedValueOnce({ data: { id: 9 } });
        await renderPage("/orders/new?forSomeone=1");
        fillOrder();
        fill("Imię i nazwisko odbiorcy", "Anna Nowak");
        fireEvent.click(screen.getByLabelText("Dla mnie"));

        click("Dalej: podsumowanie");
        click("Wyślij zlecenie");

        await screen.findByRole("heading", { name: "Zlecenie wysłane" });
        expect(api.post.mock.calls[0][1]).not.toHaveProperty("recipient_name");
    });

    it("wysyła zdjęcie jako multipart", async () => {
        api.post.mockResolvedValueOnce({ data: { id: 10 } });
        const photo = new File(["img"], "kran.png", { type: "image/png" });
        await renderPage();
        fillOrder();
        fireEvent.change(screen.getByLabelText(/^Zdjęcie/), { target: { files: [photo] } });
        expect(screen.getByText("kran.png")).toBeInTheDocument();

        click("Dalej: podsumowanie");
        click("Wyślij zlecenie");

        await screen.findByRole("heading", { name: "Zlecenie wysłane" });
        const [, payload, config] = api.post.mock.calls[0];
        expect(payload).toBeInstanceOf(FormData);
        expect(payload.get("photo").name).toBe("kran.png");
        expect(payload.get("category")).toBe("1");
        expect(config.headers["Content-Type"]).toBe("multipart/form-data");
    });

    it("pokazuje błąd pola z serwera w formularzu", async () => {
        api.post.mockRejectedValueOnce({
            response: {
                status: 400,
                data: { requested_date: "Termin nie może być w przeszłości." }
            }
        });
        await renderPage();
        fillOrder();

        click("Dalej: podsumowanie");
        click("Wyślij zlecenie");

        expect(await screen.findByText("Termin nie może być w przeszłości.")).toBeInTheDocument();
        await waitFor(() => expect(screen.getByLabelText("Termin")).toHaveFocus());
        expect(screen.getByLabelText("Opis")).toHaveValue("Cieknący kran");
    });

    it("pozwala ponowić wysłanie po błędzie sieci", async () => {
        api.post.mockRejectedValueOnce(new Error("Network Error"));
        api.post.mockResolvedValueOnce({ data: { id: 11 } });
        await renderPage();
        fillOrder();

        click("Dalej: podsumowanie");
        click("Wyślij zlecenie");
        expect(await screen.findByRole("alert")).toHaveTextContent(
            "Nie udało się połączyć z serwerem."
        );

        await waitFor(() =>
            expect(screen.getByRole("button", { name: "Wyślij zlecenie" })).toBeEnabled()
        );
        click("Wyślij zlecenie");

        expect(
            await screen.findByRole("heading", { name: "Zlecenie wysłane" })
        ).toBeInTheDocument();
    });

    it("pokazuje komunikat ładowania przed pobraniem kategorii", async () => {
        let resolveCategories;
        api.get.mockReturnValueOnce(
            new Promise((resolve) => {
                resolveCategories = resolve;
            })
        );

        render(
            <MemoryRouter>
                <NewOrderPage />
            </MemoryRouter>
        );

        expect(screen.getByRole("status")).toHaveTextContent("Ładowanie formularza...");
        expect(screen.queryByLabelText("Kategoria usługi")).not.toBeInTheDocument();

        resolveCategories({ data: CATEGORIES });

        expect(await screen.findByLabelText("Kategoria usługi")).toBeInTheDocument();
        expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });

    it("zachowuje wybór „Dla bliskiej osoby” przy kolejnym zleceniu", async () => {
        api.post.mockResolvedValueOnce({ data: { id: 12 } });
        await renderPage("/orders/new?forSomeone=1");
        fillOrder();
        fill("Imię i nazwisko odbiorcy", "Anna Nowak");
        fill("Telefon odbiorcy", "500 600 700");
        fireEvent.click(screen.getByLabelText(/Odbiorca zgodził się/i));

        click("Dalej: podsumowanie");
        click("Wyślij zlecenie");
        await screen.findByRole("heading", { name: "Zlecenie wysłane" });

        click("Złóż kolejne zlecenie");

        expect(screen.getByLabelText("Dla bliskiej osoby")).toBeChecked();
        expect(screen.getByLabelText("Opis")).toHaveValue("");
        expect(screen.getByLabelText("Imię i nazwisko odbiorcy")).toHaveValue("");
    });

    it("pozwala złożyć zlecenie z terminem elastycznym bez daty i z porą dnia", async () => {
        api.post.mockResolvedValueOnce({ data: { id: 13 } });
        await renderPage();
        fill("Kategoria usługi", "1");
        fill("Opis", "Cieknący kran");
        fireEvent.click(screen.getByLabelText(/Termin elastyczny/i));
        fill(/^Pora dnia/, "MORNING");
        fill("Ulica", "Puławska");
        fill("Numer budynku", "15");
        fill("Kod pocztowy", "02515");
        fill("Miasto", "Warszawa");

        click("Dalej: podsumowanie");

        expect(screen.getByText("Termin elastyczny, Rano (8:00–12:00)")).toBeInTheDocument();
        click("Wyślij zlecenie");

        expect(
            await screen.findByRole("heading", { name: "Zlecenie wysłane" })
        ).toBeInTheDocument();
        expect(api.post).toHaveBeenCalledWith(
            "/orders/",
            expect.objectContaining({
                requested_date: null,
                is_flexible_date: true,
                preferred_time_of_day: "MORNING"
            }),
            undefined
        );
    });

    it("pozwala ponowić pobieranie kategorii", async () => {
        api.get.mockRejectedValueOnce(new Error("Network Error"));
        render(
            <MemoryRouter>
                <NewOrderPage />
            </MemoryRouter>
        );

        fireEvent.click(await screen.findByRole("button", { name: "Spróbuj ponownie" }));

        expect(await screen.findByLabelText("Kategoria usługi")).toBeInTheDocument();
    });
});
