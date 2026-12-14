import { afterEach, expect, it, vi } from "vitest";
import { AUTH_CHANNEL_NAME, publishAuthEvent, subscribeToAuthEvents } from "./authEvents.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("broadcasts only the named non-sensitive event and supports local listeners", () => {
  const instances = [];
  class TestBroadcastChannel {
    constructor(name) { this.name = name; this.handlers = new Set(); this.sent = []; instances.push(this); }
    addEventListener(type, handler) { if (type === "message") this.handlers.add(handler); }
    postMessage(value) { this.sent.push(value); }
    close() { this.closed = true; }
  }
  vi.stubGlobal("BroadcastChannel", TestBroadcastChannel);
  const listener = vi.fn();
  const unsubscribe = subscribeToAuthEvents(listener);

  publishAuthEvent("LOGIN_SUCCESS");

  expect(instances[0].name).toBe(AUTH_CHANNEL_NAME);
  expect(instances[0].sent).toHaveLength(1);
  expect(instances[0].sent[0].type).toBe("LOGIN_SUCCESS");
  expect(Object.keys(instances[0].sent[0]).sort()).toEqual(["occurredAt", "type"]);
  expect(listener).toHaveBeenCalledWith(expect.objectContaining({ type: "LOGIN_SUCCESS" }));
  instances[0].handlers.forEach((handler) => handler({ data: { type: "LOGOUT_SUCCESS", occurredAt: Date.now() } }));
  expect(listener).toHaveBeenCalledWith(expect.objectContaining({ type: "LOGOUT_SUCCESS" }));

  unsubscribe();
  expect(instances[0].closed).toBe(true);
});

it("ignores unsupported event types and works when BroadcastChannel is unavailable", () => {
  const listener = vi.fn();
  const unsubscribe = subscribeToAuthEvents(listener);
  publishAuthEvent("LOGIN_SUCCESS");
  publishAuthEvent("ACCESS_TOKEN");
  expect(listener).toHaveBeenCalledTimes(1);
  expect(listener).toHaveBeenCalledWith(expect.objectContaining({ type: "LOGIN_SUCCESS" }));
  unsubscribe();
});
