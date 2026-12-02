import type {
  WebSocketFactory,
  WebSocketLike,
} from "@getpaseo/client/internal/daemon-client-transport-types";

/**
 * The daemon client parks reconnects only for this exact refusal text. Native
 * WebSocket runtimes report the relay's HTTP 429 with their own wording
 * (`HTTP error 429`, `...was '429 Too Many Requests'`), so the transport
 * normalizes an observable refusal before the client reads the reason.
 */
export const RELAY_QUOTA_REASON = "Unexpected server response: 429";

// The relay also refuses an exhausted allowance after the upgrade, as a 1013 close whose
// reason names the allowance. It cannot succeed again until the window resets, so it parks
// the same way the upgrade-time 429 does.
const RELAY_QUOTA_TEXT = /\b429\b|too many requests|\bRELAY_(?:REQUEST_)?ALLOWANCE_EXHAUSTED\b/i;
const EVENT_PROPERTIES = ["onopen", "onmessage", "onerror", "onclose"] as const;

type SocketListener = (...args: unknown[]) => void;

export function createRelayQuotaReasonWebSocketFactory(
  factory: WebSocketFactory,
): WebSocketFactory {
  return (url, options) => wrapSocketForRelayQuotaReason(factory(url, options));
}

export function wrapSocketForRelayQuotaReason(socket: WebSocketLike): WebSocketLike {
  const wrappedByEvent = new Map<string, WeakMap<SocketListener, SocketListener>>();

  const toWrapped = (eventName: string, listener: SocketListener): SocketListener => {
    if (eventName !== "error" && eventName !== "close") {
      return listener;
    }
    let byListener = wrappedByEvent.get(eventName);
    if (!byListener) {
      byListener = new WeakMap();
      wrappedByEvent.set(eventName, byListener);
    }
    const existing = byListener.get(listener);
    if (existing) {
      return existing;
    }
    const wrapped = (event: unknown) => listener(normalizeRelayQuotaEvent(eventName, event));
    byListener.set(listener, wrapped);
    return wrapped;
  };

  const toOriginal = (eventName: string, listener: SocketListener): SocketListener =>
    wrappedByEvent.get(eventName)?.get(listener) ?? listener;

  const wrapped: WebSocketLike = {
    get readyState(): number {
      return socket.readyState;
    },
    send: (data) => {
      socket.send(data);
    },
    close: (code, reason) => {
      socket.close(code, reason);
    },
  };

  if ("binaryType" in socket) {
    Object.defineProperty(wrapped, "binaryType", {
      configurable: true,
      enumerable: true,
      get: () => socket.binaryType,
      set: (value: string | undefined) => {
        socket.binaryType = value;
      },
    });
  }

  // Keep each registration shape paired with its removal on the same map, so a
  // listener added through the wrapper can always be removed with its original
  // reference.
  if (typeof socket.addEventListener === "function") {
    wrapped.addEventListener = (event, listener) => {
      socket.addEventListener?.(event, toWrapped(event, listener));
    };
    wrapped.removeEventListener = (event, listener) => {
      socket.removeEventListener?.(event, toOriginal(event, listener));
    };
  }
  if (typeof socket.on === "function") {
    wrapped.on = (event, listener) => {
      socket.on?.(event, toWrapped(event, listener));
    };
  }
  if (typeof socket.off === "function") {
    wrapped.off = (event, listener) => {
      socket.off?.(event, toOriginal(event, listener));
    };
  }
  if (typeof socket.removeListener === "function") {
    wrapped.removeListener = (event, listener) => {
      socket.removeListener?.(event, toOriginal(event, listener));
    };
  }

  for (const property of EVENT_PROPERTIES) {
    if (!(property in socket)) {
      continue;
    }
    Object.defineProperty(wrapped, property, {
      configurable: true,
      enumerable: true,
      get: () => socket[property],
      set: (listener: SocketListener | null) => {
        socket[property] = listener ? toWrapped(property.slice(2), listener) : null;
      },
    });
  }

  return wrapped;
}

function normalizeRelayQuotaEvent(eventName: "error" | "close", event: unknown): unknown {
  const text = eventName === "close" ? readCloseText(event) : readErrorText(event);
  return text !== null && RELAY_QUOTA_TEXT.test(text) ? new Error(RELAY_QUOTA_REASON) : event;
}

function readErrorText(event: unknown): string | null {
  if (event instanceof Error) {
    return event.message;
  }
  if (typeof event === "string") {
    return event;
  }
  if (isRecord(event) && typeof event.message === "string" && event.message.trim().length > 0) {
    return event.message;
  }
  return null;
}

function readCloseText(event: unknown): string | null {
  if (isRecord(event) && typeof event.reason === "string" && event.reason.trim().length > 0) {
    return event.reason;
  }
  return readErrorText(event);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
