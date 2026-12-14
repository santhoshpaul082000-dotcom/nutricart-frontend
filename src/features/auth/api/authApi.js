import { apiRequest } from "../../../shared/api/apiClient.js";
import { publishAuthEvent } from "../authEvents.js";

export async function login(credentials) {
  const result = await apiRequest("/api/auth/login", { method: "POST", body: credentials });
  publishAuthEvent("LOGIN_SUCCESS");
  return result;
}

export function register(payload) {
  return apiRequest("/api/auth/register", { method: "POST", body: payload });
}

export async function logout() {
  const result = await apiRequest("/api/auth/logout", { method: "POST", body: {} });
  publishAuthEvent("LOGOUT_SUCCESS");
  return result;
}

export function getMe() {
  return apiRequest("/api/auth/me");
}

export function getNutritionProfile() {
  return apiRequest("/api/auth/nutrition-profile");
}

export function updateNutritionProfile(nutritionProfile) {
  return apiRequest("/api/auth/nutrition-profile", {
    method: "PATCH",
    body: { nutritionProfile },
  });
}

export async function getContactProfile() {
  return apiRequest("/api/auth/contact-profile");
}

export async function updateContactProfile(contactProfile) {
  return apiRequest("/api/auth/contact-profile", { method: "PATCH", body: { contactProfile } });
}
