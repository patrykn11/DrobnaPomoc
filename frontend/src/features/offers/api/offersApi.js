import api from "../../../shared/api/api";

const OffersApi = {
    getOpenOrders: async () => {
        const response = await api.get("/offers/open-orders/");
        return response.data;
    },

    getMyOffers: async () => {
        const response = await api.get("/offers/my/");
        return response.data;
    },

    submitOffer: async (orderId, payload) => {
        const response = await api.post(`/orders/${orderId}/offers/`, payload);
        return response.data;
    },

    withdrawOffer: async (offerId) => {
        const response = await api.post(`/offers/${offerId}/withdraw/`);
        return response.data;
    },

    getVisit: async (visitId) => {
        const response = await api.get(`/visits/${visitId}/`);
        return response.data;
    },

    startVisit: async (visitId) => {
        const response = await api.post(`/visits/${visitId}/start/`);
        return response.data;
    },

    payCommission: async (visitId) => {
        const response = await api.post(`/visits/${visitId}/pay-commission/`);
        return response.data;
    },

    finishVisit: async (visitId) => {
        const response = await api.post(`/visits/${visitId}/finish/`);
        return response.data;
    },

    cancelVisit: async (visitId, payload) => {
        const response = await api.post(`/visits/${visitId}/cancel/`, payload);
        return response.data;
    },

    confirmVisit: async (
        visitId,
        step,
        answer,
        { complaint_description = "", complaint_photo = null } = {}
    ) => {
        if (complaint_photo) {
            const formData = new FormData();
            formData.append("step", step);
            formData.append("answer", answer);
            if (complaint_description) {
                formData.append("complaint_description", complaint_description);
            }
            formData.append("complaint_photo", complaint_photo);
            const response = await api.post(`/visits/${visitId}/confirm/`, formData, {
                headers: { "Content-Type": "multipart/form-data" }
            });
            return response.data;
        }

        const payload = complaint_description
            ? { step, answer, complaint_description }
            : { step, answer };
        const response = await api.post(`/visits/${visitId}/confirm/`, payload);
        return response.data;
    },

    reviewVisit: async (visitId, payload) => {
        const response = await api.post(`/visits/${visitId}/review/`, payload);
        return response.data;
    }
};

export default OffersApi;
