import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { HomePage } from "./HomePage";

function LocationDisplay() {
    const location = useLocation();
    return <div data-testid="location">{`${location.pathname}${location.search}`}</div>;
}

function renderHomePage() {
    return render(
        <MemoryRouter initialEntries={["/"]}>
            <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/orders/new" element={<LocationDisplay />} />
            </Routes>
        </MemoryRouter>
    );
}

describe("HomePage", () => {
    afterEach(() => {
        cleanup();
    });

    it("renders centered header and role switcher group", () => {
        renderHomePage();

        expect(screen.getByRole("heading", { name: "Witaj w DrobnaPomoc" })).toBeInTheDocument();
        expect(
            screen.getByText("Szybka i bezpieczna pomoc w codziennych sprawach domowych.")
        ).toBeInTheDocument();
        expect(screen.getByRole("group", { name: "Wybierz rolę użytkownika" })).toBeInTheDocument();
    });

    it("renders client view by default", () => {
        renderHomePage();

        const clientButton = screen.getByRole("button", {
            name: /Zleceniodawca.*Zamawiam dla siebie/i
        });
        expect(clientButton).toHaveAttribute("aria-pressed", "true");

        expect(
            screen.getByRole("heading", { name: "Potrzebujesz pomocy w domowych pracach?" })
        ).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Złóż nowe zlecenie" })).toBeInTheDocument();
    });

    it("switches to remote client view on button click", () => {
        renderHomePage();

        const clientButton = screen.getByRole("button", {
            name: /Zleceniodawca.*Zamawiam dla siebie/i
        });
        const remoteClientButton = screen.getByRole("button", {
            name: /Zleceniodawca zdalny/i
        });

        fireEvent.click(remoteClientButton);

        expect(remoteClientButton).toHaveAttribute("aria-pressed", "true");
        expect(clientButton).toHaveAttribute("aria-pressed", "false");

        expect(
            screen.getByRole("heading", { name: "Zorganizuj pomoc dla bliskiej osoby" })
        ).toBeInTheDocument();
        expect(
            screen.getByRole("button", { name: "Złóż zlecenie dla bliskiego" })
        ).toBeInTheDocument();
    });

    it("switches to contractor view on button click", () => {
        renderHomePage();

        const contractorButton = screen.getByRole("button", { name: /Wykonawca/i });
        fireEvent.click(contractorButton);

        expect(contractorButton).toHaveAttribute("aria-pressed", "true");
        expect(
            screen.getByRole("heading", { name: "Chcesz realizować zlecenia w swojej okolicy?" })
        ).toBeInTheDocument();
        expect(
            screen.getByRole("button", { name: "Wyślij zgłoszenie wykonawcy" })
        ).toBeInTheDocument();
    });

    it("renders consultant phone call link", () => {
        renderHomePage();

        expect(screen.getByRole("link", { name: "Zadzwoń do konsultanta" })).toHaveAttribute(
            "href",
            "tel:800100200"
        );
    });

    it("navigates to /orders/new when clicking primary CTA", () => {
        renderHomePage();

        fireEvent.click(screen.getByRole("button", { name: "Złóż nowe zlecenie" }));
        expect(screen.getByTestId("location")).toHaveTextContent("/orders/new");
    });

    it("navigates to /orders/new?forSomeone=1 for remote client CTA", () => {
        renderHomePage();

        fireEvent.click(screen.getByRole("button", { name: /Zleceniodawca zdalny/i }));
        fireEvent.click(screen.getByRole("button", { name: "Złóż zlecenie dla bliskiego" }));
        expect(screen.getByTestId("location")).toHaveTextContent("/orders/new?forSomeone=1");
    });
});
