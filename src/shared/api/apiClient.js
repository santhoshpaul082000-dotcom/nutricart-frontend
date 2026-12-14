import { publishAuthEvent } from "../../features/auth/authEvents.js";

const configuredApiBaseUrl = (import.meta.env.VITE_API_BASE_URL || "").trim().replace(/\/+$/, "");

function isLoopbackApiBaseUrl(value) {
  try {
    const url = new URL(value);
    return ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  } catch {
    return false;
  }
}

// Production requests must use the frontend origin for host-only auth cookies.
// The local Docker Compose build opts into its localhost API explicitly.
const allowLoopbackApiBaseUrl = import.meta.env.VITE_ALLOW_LOOPBACK_API_BASE_URL === "true"
  && isLoopbackApiBaseUrl(configuredApiBaseUrl);
const API_BASE_URL = import.meta.env.PROD
  ? (configuredApiBaseUrl && configuredApiBaseUrl !== "/api" && !allowLoopbackApiBaseUrl
    ? "/api"
    : configuredApiBaseUrl || "/api")
  : "/api";

function isFormData(value) {
  return typeof FormData !== "undefined" && value instanceof FormData;
}

export class ApiError extends Error {
  constructor(message, { status = 0, code = "UNKNOWN_ERROR", details = null, requestId = null } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

function createRequestId() {
  return globalThis.crypto?.randomUUID?.() || `web-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function readCsrfCookie() {
  if (typeof document === "undefined") return "";
  const cookie = document.cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith("nc_csrf="));
  if (!cookie) return "";
  const value = cookie.slice("nc_csrf=".length);
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

async function executeRequest(path, { method = "GET", body, headers = {}, signal } = {}) {
  const requestHeaders = new Headers(headers);
  const requestId = createRequestId();
  requestHeaders.set("X-Request-ID", requestId);
  if (!["GET", "HEAD", "OPTIONS"].includes(method.toUpperCase()) && !requestHeaders.has("X-CSRF-Token")) {
    const csrfToken = readCsrfCookie();
    if (csrfToken) requestHeaders.set("X-CSRF-Token", csrfToken);
  }
  if (body !== undefined && !isFormData(body) && !requestHeaders.has("Content-Type")) {
    requestHeaders.set("Content-Type", "application/json");
  }

  let response;
  try {
    const requestPath = `${API_BASE_URL}${API_BASE_URL === "/api" && path.startsWith("/api/") ? path.slice(4) : path}`;
    response = await fetch(requestPath, {
      method,
      headers: requestHeaders,
      body: body === undefined || isFormData(body) || typeof body === "string" ? body : JSON.stringify(body),
      credentials: "include",
      signal,
    });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new ApiError("Network error: unable to reach the API server.", {
      status: 0,
      code: "NETWORK_ERROR",
      details: error.message,
      requestId,
    });
  }

  const responseText = await response.text();
  let data = null;
  if (responseText) {
    try {
      data = JSON.parse(responseText);
    } catch {
      data = { message: responseText };
    }
  }
  const responseId = response.headers.get("X-Request-ID") || requestId;

  if (!response.ok) {
    throw new ApiError(data?.detail || data?.message || `Request failed with status ${response.status}.`, {
      status: response.status,
      code: data?.code || `HTTP_${response.status}`,
      details: data,
      requestId: responseId,
    });
  }

  return data;
}

let refreshPromise;

function mayRefresh(path) {
  return !/^\/?api\/auth\/(login|register|refresh)(?:\/|$)/.test(path.replace(/^\//, ""));
}

export async function apiRequest(path, options = {}) {
  try {
    return await executeRequest(path, options);
  } catch (error) {
    if (error?.status !== 401 || !mayRefresh(path)) throw error;
    if (!refreshPromise) {
      refreshPromise = executeRequest("/api/auth/refresh", { method: "POST", body: {} })
        .catch((refreshError) => {
          if (refreshError?.status === 401) publishAuthEvent("SESSION_EXPIRED");
          throw refreshError;
        })
        .finally(() => { refreshPromise = null; });
    }
    try {
      await refreshPromise;
    } catch {
      throw error;
    }
    return executeRequest(path, options);
  }
}
