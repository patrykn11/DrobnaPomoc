import axios, { AxiosError } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const originalAdapter = axios.defaults.adapter;

function respond(config, status, data) {
    const response = { config, status, data, headers: {}, statusText: "" };

    if (status >= 400) {
        throw new AxiosError(`HTTP ${status}`, undefined, config, null, response);
    }

    return response;
}

describe("api", () => {
    let api;
    let onExpired;
    let onRefresh;
    let refreshCalls;
    let unsubscribe;

    beforeEach(async () => {
        localStorage.setItem("accessToken", "old-access");
        localStorage.setItem("refreshToken", "old-refresh");
        refreshCalls = 0;
        onRefresh = (config) =>
            respond(config, 200, { access: "new-access", refresh: "new-refresh" });

        axios.defaults.adapter = async (config) => {
            if (config.url === "/token/refresh/") {
                refreshCalls += 1;
                return onRefresh(config);
            }
            const authorized = config.headers.Authorization === "Bearer new-access";
            return respond(config, authorized ? 200 : 401, { url: config.url });
        };

        vi.resetModules();
        const session = await import("./session");
        onExpired = vi.fn();
        unsubscribe = session.onSessionExpired(onExpired);
        api = (await import("./api")).default;
    });

    afterEach(() => {
        unsubscribe();
        axios.defaults.adapter = originalAdapter;
        localStorage.clear();
    });

    it("równoległe żądania odświeżają token tylko raz", async () => {
        const responses = await Promise.all([api.get("/a/"), api.get("/b/")]);

        expect(responses.map((response) => response.data.url)).toEqual(["/a/", "/b/"]);
        expect(refreshCalls).toBe(1);
        expect(localStorage.getItem("refreshToken")).toBe("new-refresh");
        expect(onExpired).not.toHaveBeenCalled();
    });

    it("kończy sesję, gdy refresh token jest nieważny", async () => {
        onRefresh = (config) => respond(config, 401, {});

        await expect(api.get("/a/")).rejects.toMatchObject({ response: { status: 401 } });

        expect(onExpired).toHaveBeenCalled();
        expect(localStorage.getItem("accessToken")).toBeNull();
        expect(localStorage.getItem("refreshToken")).toBeNull();
    });

    it("nie kończy sesji przy błędzie sieci podczas odświeżania", async () => {
        onRefresh = (config) => {
            throw new AxiosError("Network Error", "ERR_NETWORK", config);
        };

        await expect(api.get("/a/")).rejects.toThrow("Network Error");

        expect(onExpired).not.toHaveBeenCalled();
        expect(localStorage.getItem("refreshToken")).toBe("old-refresh");
    });

    it("nie przywraca sesji, jeśli użytkownik wylogował się w trakcie odświeżania", async () => {
        onRefresh = (config) => {
            localStorage.clear();
            return respond(config, 200, { access: "new-access", refresh: "new-refresh" });
        };

        await expect(api.get("/a/")).rejects.toThrow();

        expect(localStorage.getItem("accessToken")).toBeNull();
        expect(localStorage.getItem("refreshToken")).toBeNull();
    });

    it("kończy sesję, gdy ponowione żądanie nadal zwraca 401", async () => {
        onRefresh = (config) => respond(config, 200, { access: "still-bad", refresh: "r2" });

        await expect(api.get("/a/")).rejects.toMatchObject({ response: { status: 401 } });

        expect(refreshCalls).toBe(1);
        expect(onExpired).toHaveBeenCalledTimes(1);
    });
});
