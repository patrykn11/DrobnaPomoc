const listeners = new Set();

export function onSessionExpired(listener) {
    listeners.add(listener);

    return () => {
        listeners.delete(listener);
    };
}

export function expireSession() {
    localStorage.removeItem("accessToken");
    localStorage.removeItem("refreshToken");
    listeners.forEach((listener) => listener());
}
