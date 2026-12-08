import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "../../../app/App";
import { useAuth } from "../../auth/useAuth";
import OrdersApi from "../api/ordersApi";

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
const PHONE_ORDER = { ...BASE_ORDER, channel: "PHONE", status: "AWAITING_CONTRACTOR" };
const WEB_ORDER = { ...BASE_ORDER, channel: "WEB", status: "AWAITING_OFFERS" };

function renderAt(pathname) {
    useAuth.mockReturnValue({
        user: CONSULTANT,
        logout: vi.fn(),
        isAuthenticated: true,
        isLoading: false
    });
    OrdersApi.getOrderOffers.mockResolvedValue([]);

    return render(
        <MemoryRouter initialEntries={[pathname]}>
            <AppRoutes />
        </MemoryRouter>
    );
}

function expectActiveMenu(label) {
    const menu = within(screen.getByRole("navigation", { name: "Menu główne" }));
    expect(menu.getByRole("link", { name: label })).toHaveAttribute("aria-current", "page");
    expect(menu.getAllByRole("link", { current: "page" })).toHaveLength(1);
}

describe("Nawigacja zleceń telefonicznych", () => {
    afterEach(() => {
        cleanup();
        vi.resetAllMocks();
    });

    it("zachowuje aktywne menu telefoniczne po wejściu w szczegóły i wraca do listy", async () => {
        OrdersApi.getCategories.mockResolvedValue([]);
        OrdersApi.getPhoneOrders.mockResolvedValue([PHONE_ORDER]);
        OrdersApi.getOrder.mockResolvedValue(PHONE_ORDER);

        renderAt("/consultant/phone-orders");

        const detailsLink = await screen.findByRole("link", { name: "Szczegóły zlecenia" });
        expect(detailsLink).toHaveAttribute("href", "/consultant/phone-orders/12");
        fireEvent.click(detailsLink);
        expect(
            await screen.findByRole("heading", { level: 1, name: "Hydraulika" })
        ).toBeInTheDocument();
        expectActiveMenu("Zlecenia telefoniczne");

        fireEvent.click(screen.getByRole("link", { name: /Wróć do zleceń telefonicznych/ }));
        expect(await screen.findByRole("link", { name: "Szczegóły zlecenia" })).toBeInTheDocument();
        expect(
            screen.getByRole("heading", { level: 1, name: "Zlecenia telefoniczne" })
        ).toBeInTheDocument();
    });

    it("rozpoznaje link otwarty w nowej karcie bez stanu nawigacji, także podczas ładowania", async () => {
        OrdersApi.getCategories.mockResolvedValue([]);
        OrdersApi.getPhoneOrders.mockResolvedValue([PHONE_ORDER]);
        const list = renderAt("/consultant/phone-orders");
        const href = (await screen.findByRole("link", { name: "Szczegóły zlecenia" })).getAttribute(
            "href"
        );
        list.unmount();

        let resolveOrder;
        OrdersApi.getOrder.mockReturnValue(
            new Promise((resolve) => {
                resolveOrder = resolve;
            })
        );
        renderAt(href);

        expect(screen.getByRole("status")).toHaveTextContent("Ładowanie szczegółów zlecenia...");
        expectActiveMenu("Zlecenia telefoniczne");
        expect(screen.getByRole("link", { name: /Wróć do zleceń telefonicznych/ })).toHaveAttribute(
            "href",
            "/consultant/phone-orders"
        );

        await act(async () => resolveOrder(PHONE_ORDER));
        expect(
            await screen.findByRole("heading", { level: 1, name: "Hydraulika" })
        ).toBeInTheDocument();
        expectActiveMenu("Zlecenia telefoniczne");
        expect(screen.getByRole("link", { name: /Wróć do zleceń telefonicznych/ })).toHaveAttribute(
            "href",
            "/consultant/phone-orders"
        );
    });

    it("zachowuje aktywne Moje zlecenia dla własnego zlecenia WEB konsultanta", async () => {
        OrdersApi.getOrder.mockResolvedValue(WEB_ORDER);
        renderAt("/orders/12");

        expect(
            await screen.findByRole("heading", { level: 1, name: "Hydraulika" })
        ).toBeInTheDocument();
        expectActiveMenu("Moje zlecenia");
        expect(screen.getByRole("link", { name: /Wróć do moich zleceń/ })).toHaveAttribute(
            "href",
            "/orders"
        );
    });
});
