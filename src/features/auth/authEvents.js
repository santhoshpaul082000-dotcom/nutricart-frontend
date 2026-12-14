export const AUTH_CHANNEL_NAME = "nutricart-auth-channel";
export const AUTH_EVENT_TYPES = Object.freeze([
  "LOGIN_SUCCESS",
  "LOGOUT_SUCCESS",
  "SESSION_EXPIRED",
  "AUTH_STATE_CHANGED",
]);

const LOCAL_EVENT_NAME = "nutricart-auth-event";
const listeners = new Set();
let channel;

function isAuthEvent(value) {
  return Boolean(value && typeof value === "object" && AUTH_EVENT_TYPES.includes(value.type));
}

function notify(event) {
  for (const listener of listeners) listener(event);
}

function getChannel() {
  if (channel || typeof globalThis.BroadcastChannel !== "function") return channel;
  try {
    channel = new BroadcastChannel(AUTH_CHANNEL_NAME);
    channel.addEventListener("message", ({ data }) => {
      if (isAuthEvent(data)) notify(data);
    });
  } catch {
    channel = null;
  }
  return channel;
}

export function publishAuthEvent(type) {
  if (!AUTH_EVENT_TYPES.includes(type)) return;
  const event = Object.freeze({ type, occurredAt: Date.now() });
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(LOCAL_EVENT_NAME, { detail: event }));
  }
  getChannel()?.postMessage(event);
}

export function subscribeToAuthEvents(listener) {
  listeners.add(listener);
  const onLocalEvent = (event) => {
    if (isAuthEvent(event.detail)) listener(event.detail);
  };
  if (typeof window !== "undefined") window.addEventListener(LOCAL_EVENT_NAME, onLocalEvent);
  getChannel();
  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined") window.removeEventListener(LOCAL_EVENT_NAME, onLocalEvent);
    if (listeners.size === 0 && channel) {
      channel.close();
      channel = null;
    }
  };
}

