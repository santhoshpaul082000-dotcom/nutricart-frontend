import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
  document.cookie = "nc_csrf=; Max-Age=0; path=/";
});

async function loadApiRequest({ baseUrl = "", prod = false, allowLoopback = false } = {}) {
  vi.stubEnv("VITE_API_BASE_URL", baseUrl);
  vi.stubEnv("PROD", prod);
  vi.stubEnv("VITE_ALLOW_LOOPBACK_API_BASE_URL", allowLoopback ? "true" : "false");
  vi.resetModules();
  return (await import("./apiClient.js")).apiRequest;
}

describe("apiRequest CSRF behavior", () => {
  it("sends the readable CSRF cookie as a header for mutations with credentials", async () => {
    const apiRequest = await loadApiRequest();
    document.cookie = "nc_csrf=token%2Bvalue; path=/";
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await apiRequest("/api/seller/inventory/batches", { method: "POST", body: { lotCode: "L1" } });
    const [, options] = fetchMock.mock.calls[0];
    expect(fetchMock.mock.calls[0][0]).toBe("/api/seller/inventory/batches");
    expect(options.credentials).toBe("include");
    expect(options.headers.get("X-CSRF-Token")).toBe("token+value");
    expect(options.headers.has("X-Request-ID")).toBe(true);
  });

  it("does not add a CSRF header to safe requests or overwrite an explicit token", async () => {
    const apiRequest = await loadApiRequest();
    document.cookie = "nc_csrf=cookie-token; path=/";
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(new Response("{}", { status: 200 })));
    vi.stubGlobal("fetch", fetchMock);

    await apiRequest("/api/seller/inventory");
    expect(fetchMock.mock.calls[0][1].headers.has("X-CSRF-Token")).toBe(false);
    await apiRequest("/api/seller/inventory/batches", { method: "PATCH", headers: { "X-CSRF-Token": "explicit-token" }, body: {} });
    expect(fetchMock.mock.calls[1][1].headers.get("X-CSRF-Token")).toBe("explicit-token");
  });

  it("refreshes the current cookie session once after an unauthorized protected request", async () => {
    const apiRequest = await loadApiRequest();
    document.cookie = "nc_csrf=csrf-token; path=/";
    const unauthorized = () => new Response(JSON.stringify({ detail: "Authentication is required.", code: "UNAUTHORIZED" }), { status: 401 });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(unauthorized())
      .mockResolvedValueOnce(new Response("{}", { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ user: { id: "u1" } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(apiRequest("/api/auth/me")).resolves.toEqual({ user: { id: "u1" } });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[1][0]).toBe("/api/auth/refresh");
    expect(fetchMock.mock.calls[1][1].method).toBe("POST");
    expect(fetchMock.mock.calls[1][1].headers.get("X-CSRF-Token")).toBe("csrf-token");
    expect(fetchMock.mock.calls[2][0]).toBe("/api/auth/me");
  });

  it("uses the same-origin Vite proxy in development even when an external API URL is configured", async () => {
    const apiRequest = await loadApiRequest({ baseUrl: "https://nutricart-backend-vercel.vercel.app" });
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await apiRequest("/api/auth/me");
    expect(fetchMock.mock.calls[0][0]).toBe("/api/auth/me");
    expect(fetchMock.mock.calls[0][1].credentials).toBe("include");
  });

  it.each(["POST", "PUT", "PATCH", "DELETE"])("sends the CSRF cookie in the header for %s requests", async (method) => {
    const apiRequest = await loadApiRequest();
    document.cookie = "nc_csrf=csrf-token; path=/";
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(new Response("{}", { status: 200 })));
    vi.stubGlobal("fetch", fetchMock);

    await apiRequest("/api/auth/logout", { method, body: {} });
    expect(fetchMock.mock.calls[0][1].headers.get("X-CSRF-Token")).toBe("csrf-token");
  });

  it("keeps production API calls same-origin when a stale external base URL is configured", async () => {
    const apiRequest = await loadApiRequest({ baseUrl: "https://nutricart-backend-vercel.vercel.app", prod: true });
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await apiRequest("/api/auth/me");
    expect(fetchMock.mock.calls[0][0]).toBe("/api/auth/me");
    expect(fetchMock.mock.calls[0][1].credentials).toBe("include");
  });

  it("routes production localhost API overrides through /api unless Docker Compose opts in", async () => {
    const apiRequest = await loadApiRequest({ baseUrl: "http://localhost:8000", prod: true });
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await apiRequest("/api/auth/me");
    expect(fetchMock.mock.calls[0][0]).toBe("/api/auth/me");
  });

  it("preserves the localhost API URL when the production Docker Compose build opts in", async () => {
    const apiRequest = await loadApiRequest({ baseUrl: "http://localhost:8000", prod: true, allowLoopback: true });
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await apiRequest("/api/auth/me");
    expect(fetchMock.mock.calls[0][0]).toBe("http://localhost:8000/api/auth/me");
  });
});
