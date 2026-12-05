import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import api from "../../../shared/api/api";
import { MyOffersPage } from "./MyOffersPage";

vi.mock("../../../shared/api/api", () => ({
    default: {
        get: vi.fn(),
        post: vi.fn()
    }
}));

const MY_OFFERS = [
    {
        id: 30,
        order: 5,
        price: "120.00",
        proposed_date: "2099-12-09",
        comment: "",
        status: "SUBMITTED",
        visit_id: null,
        order_city: "Warszawa",
        order_category_name: "Hydraulika",
        order_requested_date: "2099-12-10"
    },
    {
        id: 31,
        order: 6,
        price: "50.00",
        proposed_date: "2099-12-12",
        comment: "",
        status: "ACCEPTED",
        visit_id: 7,
        order_city: "Kraków",
        order_category_name: "Zakupy",
        order_requested_date: "2099-12-12"
    }
];

describe("MyOffersPage", () => {
    afterEach(() => {
        cleanup();
        vi.resetAllMocks();
    });

    it("pokazuje statusy, link do wizyty i pozwala wycofać złożoną ofertę", async () => {
        api.get.mockResolvedValueOnce({ data: MY_OFFERS });
        api.post.mockResolvedValueOnce({ data: { ...MY_OFFERS[0], status: "WITHDRAWN" } });
        render(
            <MemoryRouter>
                <MyOffersPage />
            </MemoryRouter>
        );

        const accepted = (await screen.findByRole("heading", { name: "Zakupy, Kraków" })).closest(
            "article"
        );
        expect(within(accepted).getByText("Zaakceptowana")).toBeInTheDocument();
        expect(within(accepted).getByRole("link", { name: "Zobacz wizytę" })).toHaveAttribute(
            "href",
            "/visits/7"
        );
        expect(within(accepted).queryByRole("button", { name: "Wycofaj ofertę" })).toBeNull();

        const submitted = screen
            .getByRole("heading", { name: "Hydraulika, Warszawa" })
            .closest("article");
        fireEvent.click(within(submitted).getByRole("button", { name: "Wycofaj ofertę" }));
        expect(api.post).not.toHaveBeenCalled();
        fireEvent.click(within(submitted).getByRole("button", { name: "Tak, wycofaj" }));

        expect(await within(submitted).findByText("Wycofana")).toBeInTheDocument();
        expect(api.post).toHaveBeenCalledWith("/offers/30/withdraw/");
        expect(within(submitted).queryByRole("button", { name: /wycofaj/i })).toBeNull();
    });
});
