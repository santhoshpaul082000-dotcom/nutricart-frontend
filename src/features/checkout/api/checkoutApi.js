import { apiRequest } from "../../../shared/api/apiClient.js";

export const checkoutApi = {
  list: async ({ page = 1, limit = 20, signal } = {}) => {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) });
    return (await apiRequest(`/api/checkout?${params}`, { signal })).orders;
  },
  create: (body, idempotencyKey) => apiRequest("/api/checkout", {
    method: "POST", body, headers: { "Idempotency-Key": idempotencyKey },
  }),
  get: async (orderId, signal) => (await apiRequest(`/api/checkout/${encodeURIComponent(orderId)}`, { signal })).checkout,
  cancel: async (orderId) => (await apiRequest(`/api/checkout/${encodeURIComponent(orderId)}/cancel`, { method: "POST", body: {} })).checkout,
};
