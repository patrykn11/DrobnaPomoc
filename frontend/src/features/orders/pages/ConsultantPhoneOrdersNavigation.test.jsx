import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppLayout } from "../../../layouts/AppLayout";
import { useAuth } from "../../auth/useAuth";
import OrdersApi from "../api/ordersApi";
import { ConsultantPhoneOrdersPage } from "./ConsultantPhoneOrdersPage";
import { OrderDetailPage } from "./OrderDetailPage";

vi.mock("../../auth/useAuth", () => ({ useAuth: vi.fn() }));

vi.mock("../api/ordersApi", () => ({
    default: {
        getCategories: vi.fn(),
        getPhoneOrders: vi.fn(),
        getOrder: vi.fn(),
        getOrderOffers: vi.fn()
    }
}));

const CONSULTANT = { id: 3, username: "konsultant", roles: ["client", "consultant"] };
const BASE_ORDER = {
    id: 12,
    created_by: CONSULTANT.id,
    category: 1,
    category_name: "Hydraulika",
    description: "Cieknący kran",
    requested_date: "2099-12-10",
    street: "Puławska",
    building_number: "15",
    apartment_number: "2",
    postal_code: "02-515",
    city: "Warszawa",
    recipient_name: "Jan Kowalski",
    recipient_phone: "500600700",
    quoted_price: "120.00"
};

function renderAt(pathname) {
    useAuth.mockReturnValue({ user: CONSULTANT, logout: vi.fn() });
    OrdersApi.getOrderOffers.mockResolvedValue([]);

    return render(
        <MemoryRouter initialEntries={[pathname]}>
            <Routes>
                <Route element={<AppLayout />}>
                    <Route
                        path="/consultant/phone-orders"
                        element={<ConsultantPhoneOrdersPage />}
                    />
                    <Route path="/orders/:id" element={<OrderDetailPage />} />
                </Route>
            </Routes>
        </MemoryRouter>
    );
}

describe("Nawigacja zleceń telefonicznych", () => {
    afterEach(() => {
        cleanup();
        vi.resetAllMocks();
    });

    it("zachowuje aktywne menu telefoniczne po wejściu w szczegóły i wraca do listy", async () => {
        const order = { ...BASE_ORDER, channel: "PHONE", status: "AWAITING_CONTRACTOR" };
        OrdersApi.getCategories.mockResolvedValue([]);
        OrdersApi.getPhoneOrders.mockResolvedValue([order]);
        OrdersApi.getOrder.mockResolvedValue(order);

        renderAt("/consultant/phone-orders");

        fireEvent.click(await screen.findByRole("link", { name: "Szczegóły zlecenia" }));
        expect(
            await screen.findByRole("heading", { level: 1, name: "Hydraulika" })
        ).toBeInTheDocument();

        const menu = within(screen.getByRole("navigation", { name: "Menu główne" }));
        expect(menu.getByRole("link", { name: "Zlecenia telefoniczne" })).toHaveAttribute(
            "aria-current",
            "page"
        );
        expect(menu.getByRole("link", { name: "Moje zlecenia" })).not.toHaveAttribute(
            "aria-current"
        );

        fireEvent.click(screen.getByRole("link", { name: /Wróć do zleceń telefonicznych/ }));
        expect(await screen.findByRole("link", { name: "Szczegóły zlecenia" })).toBeInTheDocument();
        expect(
            screen.getByRole("heading", { level: 1, name: "Zlecenia telefoniczne" })
        ).toBeInTheDocument();
    });

    it("zachowuje aktywne Moje zlecenia dla własnego zlecenia WEB konsultanta", async () => {
        OrdersApi.getOrder.mockResolvedValue({
            ...BASE_ORDER,
            channel: "WEB",
            status: "AWAITING_OFFERS"
        });

        renderAt("/orders/12");

        expect(
            await screen.findByRole("heading", { level: 1, name: "Hydraulika" })
        ).toBeInTheDocument();

        const menu = within(screen.getByRole("navigation", { name: "Menu główne" }));
        expect(menu.getByRole("link", { name: "Moje zlecenia" })).toHaveAttribute(
            "aria-current",
            "page"
        );
        expect(menu.getByRole("link", { name: "Zlecenia telefoniczne" })).not.toHaveAttribute(
            "aria-current"
        );
        expect(screen.getByRole("link", { name: /Wróć do moich zleceń/ })).toHaveAttribute(
            "href",
            "/orders"
        );
    });
});
