import { afterEach, describe, expect, it, vi } from "vitest";
import api from "../../../shared/api/api";
import OffersApi from "./offersApi";

vi.mock("../../../shared/api/api", () => ({
    default: {
        get: vi.fn(),
        post: vi.fn()
    }
}));

describe("OffersApi", () => {
    afterEach(() => {
        vi.clearAllMocks();
    });

    it.each([
        ["getOpenOrders", [], "/offers/open-orders/"],
        ["getMyOffers", [], "/offers/my/"],
        ["getVisit", [9], "/visits/9/"]
    ])("%s pobiera dane", async (method, args, url) => {
        const data = [{ id: 1 }];
        api.get.mockResolvedValueOnce({ data });

        expect(await OffersApi[method](...args)).toEqual(data);
        expect(api.get).toHaveBeenCalledWith(url);
    });

    it("składa ofertę do zlecenia", async () => {
        const payload = { price: "150.00", proposed_date: "2026-12-10", comment: "" };
        api.post.mockResolvedValueOnce({ data: { id: 2, ...payload } });

        const result = await OffersApi.submitOffer(5, payload);

        expect(api.post).toHaveBeenCalledWith("/orders/5/offers/", payload);
        expect(result.id).toBe(2);
    });

    it("wycofuje ofertę", async () => {
        api.post.mockResolvedValueOnce({ data: { id: 2, status: "WITHDRAWN" } });

        const result = await OffersApi.withdrawOffer(2);

        expect(api.post).toHaveBeenCalledWith("/offers/2/withdraw/");
        expect(result.status).toBe("WITHDRAWN");
    });
});
