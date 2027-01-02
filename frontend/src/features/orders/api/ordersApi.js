import api from "../../../shared/api/api";

const OrdersApi = {
    getCategories: async () => {
        const response = await api.get("/categories/");
        return response.data;
    },

    getMyOrders: async () => {
        const response = await api.get("/orders/");
        return response.data;
    },

    getOrder: async (orderId) => {
        const response = await api.get(`/orders/${orderId}/`);
        return response.data;
    },

    getPhoneOrders: async () => {
        const response = await api.get("/orders/phone/");
        return response.data;
    },

    createPhoneOrder: async (payload) => {
        const response = await api.post("/orders/phone/", payload);
        return response.data;
    },

    createOrder: async (payload) => {
        const config =
            payload instanceof FormData
                ? { headers: { "Content-Type": "multipart/form-data" } }
                : undefined;
        const response = await api.post("/orders/", payload, config);
        return response.data;
    },

    cancelOrder: async (orderId) => {
        const response = await api.post(`/orders/${orderId}/cancel/`);
        return response.data;
    },

    getOrderOffers: async (orderId) => {
        const response = await api.get(`/orders/${orderId}/offers/`);
        return response.data;
    },

    getRecipients: async () => {
        const response = await api.get("/recipients/");
        return response.data;
    },

    saveRecipient: async (payload) => {
        const response = await api.post("/recipients/", payload);
        return response.data;
    },

    deleteRecipient: async (recipientId) => {
        await api.delete(`/recipients/${recipientId}/`);
    },

    acceptOffer: async (offerId, paymentMethod) => {
        const response = await api.post(`/offers/${offerId}/accept/`, {
            payment_method: paymentMethod
        });
        return response.data;
    }
};

export default OrdersApi;
