import { afterEach, describe, expect, it, vi } from "vitest";
import api from "../../../shared/api/api";
import OrdersApi from "./ordersApi";

vi.mock("../../../shared/api/api", () => ({
    default: {
        get: vi.fn(),
        post: vi.fn()
    }
}));

describe("OrdersApi", () => {
    afterEach(() => {
        vi.clearAllMocks();
    });

    it("pobiera listę kategorii", async () => {
        const categories = [
            { id: 1, name: "Hydraulika", min_price: "100.00", max_price: "400.00" }
        ];
        api.get.mockResolvedValueOnce({ data: categories });

        const result = await OrdersApi.getCategories();

        expect(api.get).toHaveBeenCalledWith("/categories/");
        expect(result).toEqual(categories);
    });

    it("pobiera listę własnych zleceń", async () => {
        const orders = [{ id: 5, category_name: "Hydraulika", status: "AWAITING_OFFERS" }];
        api.get.mockResolvedValueOnce({ data: orders });

        const result = await OrdersApi.getMyOrders();

        expect(api.get).toHaveBeenCalledWith("/orders/");
        expect(result).toEqual(orders);
    });

    it("pobiera szczegóły zlecenia", async () => {
        const order = { id: 5, city: "Warszawa" };
        api.get.mockResolvedValueOnce({ data: order });

        const result = await OrdersApi.getOrder(5);

        expect(api.get).toHaveBeenCalledWith("/orders/5/");
        expect(result).toEqual(order);
    });

    it("pobiera wszystkie zlecenia telefoniczne dla konsultanta", async () => {
        const orders = [{ id: 12, channel: "PHONE", quoted_price: "120.00" }];
        api.get.mockResolvedValueOnce({ data: orders });

        const result = await OrdersApi.getPhoneOrders();

        expect(api.get).toHaveBeenCalledWith("/orders/phone/");
        expect(result).toEqual(orders);
    });

    it("tworzy zlecenie telefoniczne", async () => {
        const payload = {
            category: 1,
            description: "Cieknący kran",
            recipient_name: "Jan Kowalski",
            recipient_phone: "500600700",
            recipient_consent: true,
            quoted_price: "120.00"
        };
        api.post.mockResolvedValueOnce({ data: { id: 12, channel: "PHONE" } });

        const result = await OrdersApi.createPhoneOrder(payload);

        expect(api.post).toHaveBeenCalledWith("/orders/phone/", payload);
        expect(result).toMatchObject({ id: 12, channel: "PHONE" });
    });

    it("wysyła nowe zlecenie jako JSON bez zdjęcia", async () => {
        const payload = { category: 1, description: "Cieknący kran" };
        api.post.mockResolvedValueOnce({ data: { id: 10, ...payload } });

        const result = await OrdersApi.createOrder(payload);

        expect(api.post).toHaveBeenCalledWith("/orders/", payload, undefined);
        expect(result.id).toBe(10);
    });

    it("wysyła nowe zlecenie jako multipart/form-data gdy przekazano FormData", async () => {
        const formData = new FormData();
        formData.append("description", "Cieknący kran");
        api.post.mockResolvedValueOnce({ data: { id: 11 } });

        const result = await OrdersApi.createOrder(formData);

        expect(api.post).toHaveBeenCalledWith("/orders/", formData, {
            headers: { "Content-Type": "multipart/form-data" }
        });
        expect(result.id).toBe(11);
    });

    it("anuluje zlecenie", async () => {
        api.post.mockResolvedValueOnce({ data: { id: 5, status: "CANCELLED" } });

        const result = await OrdersApi.cancelOrder(5);

        expect(api.post).toHaveBeenCalledWith("/orders/5/cancel/");
        expect(result.status).toBe("CANCELLED");
    });

    it("pobiera oferty do zlecenia", async () => {
        const offers = [{ id: 2, price: "150.00", status: "SUBMITTED" }];
        api.get.mockResolvedValueOnce({ data: offers });

        const result = await OrdersApi.getOrderOffers(5);

        expect(api.get).toHaveBeenCalledWith("/orders/5/offers/");
        expect(result).toEqual(offers);
    });

    it("akceptuje ofertę z wybraną metodą płatności", async () => {
        const responseData = { offer: { id: 2, status: "ACCEPTED" }, visit_id: 9 };
        api.post.mockResolvedValueOnce({ data: responseData });

        const result = await OrdersApi.acceptOffer(2, "CASH");

        expect(api.post).toHaveBeenCalledWith("/offers/2/accept/", {
            payment_method: "CASH"
        });
        expect(result).toEqual(responseData);
    });
});
