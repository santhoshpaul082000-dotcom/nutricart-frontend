import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AuthSyncProvider } from "./AuthSyncProvider.jsx";
import { useAuthState } from "./authStateContext.js";
import { publishAuthEvent } from "./authEvents.js";
import { getMe } from "./api/authApi.js";

vi.mock("./api/authApi.js", () => ({ getMe: vi.fn() }));

const instances = [];
class TestBroadcastChannel {
  constructor(name) { this.name = name; this.listeners = new Set(); instances.push(this); }
  addEventListener(type, listener) { if (type === "message") this.listeners.add(listener); }
  postMessage(data) {
    for (const peer of instances) {
      if (peer !== this && peer.name === this.name) peer.listeners.forEach((listener) => listener({ data }));
    }
  }
  close() { this.closed = true; }
}

function StateLabel({ id }) {
  const { user, isLoading } = useAuthState();
  return <span data-testid={id}>{isLoading ? "loading" : user?.email || "signed out"}</span>;
}

afterEach(() => {
  cleanup();
  instances.length = 0;
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("verifies login events with the backend and synchronizes sign out across tabs", async () => {
  vi.stubGlobal("BroadcastChannel", TestBroadcastChannel);
  let authenticated = false;
  getMe.mockImplementation(async () => {
    if (!authenticated) throw { status: 401 };
    return { user: { id: "user-1", email: "buyer@example.com" } };
  });
  render(<><AuthSyncProvider><StateLabel id="tab-a" /></AuthSyncProvider><AuthSyncProvider><StateLabel id="tab-b" /></AuthSyncProvider></>);
  await waitFor(() => expect(screen.getByTestId("tab-a")).toHaveTextContent("signed out"));
  expect(screen.getByTestId("tab-b")).toHaveTextContent("signed out");

  authenticated = true;
  publishAuthEvent("LOGIN_SUCCESS");
  await waitFor(() => expect(screen.getByTestId("tab-a")).toHaveTextContent("buyer@example.com"));
  await waitFor(() => expect(screen.getByTestId("tab-b")).toHaveTextContent("buyer@example.com"));

  publishAuthEvent("LOGOUT_SUCCESS");
  await waitFor(() => expect(screen.getByTestId("tab-a")).toHaveTextContent("signed out"));
  expect(screen.getByTestId("tab-b")).toHaveTextContent("signed out");
});
