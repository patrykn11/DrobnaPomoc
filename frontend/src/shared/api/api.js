import axios from "axios";
import { expireSession } from "./session";

const baseURL = import.meta.env.VITE_API_URL || "/api";

const api = axios.create({
    baseURL,
    headers: {
        "Content-Type": "application/json"
    }
});

const refreshApi = axios.create({ baseURL });

let pendingRefresh = null;

async function requestNewTokens() {
    const refreshToken = localStorage.getItem("refreshToken");
    const response = await refreshApi.post("/token/refresh/", { refresh: refreshToken });

    // Użytkownik mógł się w międzyczasie wylogować - nie przywracamy wtedy sesji
    if (localStorage.getItem("refreshToken") !== refreshToken) {
        throw new Error("Sesja zmieniła się w trakcie odświeżania tokenu.");
    }

    localStorage.setItem("accessToken", response.data.access);
    localStorage.setItem("refreshToken", response.data.refresh || refreshToken);

    return response.data.access;
}

// Backend unieważnia refresh token po użyciu, więc równoległe żądania
// muszą współdzielić jedno odświeżenie
function refreshAccessToken() {
    if (!pendingRefresh) {
        pendingRefresh = requestNewTokens().finally(() => {
            pendingRefresh = null;
        });
    }

    return pendingRefresh;
}

api.interceptors.request.use((config) => {
    const accessToken = localStorage.getItem("accessToken");

    if (accessToken) {
        config.headers.Authorization = `Bearer ${accessToken}`;
    }

    return config;
});

api.interceptors.response.use(
    (response) => response,
    async (error) => {
        const originalRequest = error.config;

        if (error.response?.status !== 401) {
            return Promise.reject(error);
        }

        if (originalRequest._retry || !localStorage.getItem("refreshToken")) {
            expireSession();
            return Promise.reject(error);
        }

        originalRequest._retry = true;

        let accessToken;
        try {
            accessToken = await refreshAccessToken();
        } catch (refreshError) {
            // Błąd sieci lub serwera nie oznacza wygaśnięcia sesji
            if ([400, 401].includes(refreshError.response?.status)) {
                expireSession();
            }
            return Promise.reject(refreshError);
        }

        originalRequest.headers.Authorization = `Bearer ${accessToken}`;
        return api(originalRequest);
    }
);

export default api;
