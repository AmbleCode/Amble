import {
  bridgeError,
  dataSize,
  decodeData,
  encodeData,
  envelope,
  matches,
  PendingFrames,
  validCloseCode,
  type DaemonTransport,
  type DaemonTransportFactory,
  type PostStudioMessage,
  type StudioTransportIdentity,
  type StudioTransportMessage,
} from "./wire";
export type { StudioTransportIdentity, StudioTransportMessage, PostStudioMessage } from "./wire";

export interface StudioBrowserTransportDependencies {
  identity: StudioTransportIdentity;
  postMessage: PostStudioMessage;
  subscribe: (listener: (message: unknown) => void) => () => void;
}
/** Opaque address: never a selected endpoint or a credential-bearing URL. */
export function studioTransportUrl(identity: StudioTransportIdentity): string {
  return `amble-studio-transport://${encodeURIComponent(identity.channelId)}/${identity.generation}`;
}

/** Browser-safe injected transport; does not patch global WebSocket or create an Electron facade. */
export function createStudioTransportFactory(
  deps: StudioBrowserTransportDependencies,
): DaemonTransportFactory {
  const identity = Object.freeze({ ...deps.identity });
  const deliverToStudio = deps.postMessage.bind(deps);
  let nextSocketId = 0;
  return ({ url, headers, protocols }): DaemonTransport => {
    if (
      url !== studioTransportUrl(identity) ||
      (headers && Object.keys(headers).length) ||
      protocols?.length
    )
      throw bridgeError("AMBLE_STUDIO_TRANSPORT_CONFIG_DENIED");
    const base = envelope(identity, ++nextSocketId);
    let state: "connecting" | "open" | "closed" = "connecting";
    let sent = 0;
    let received = 0;
    const opens = new Set<() => void>();
    const messages = new Set<(data: unknown, binary: boolean) => void>();
    const errors = new Set<(event?: unknown) => void>();
    const closes = new Set<(event?: unknown) => void>();
    let unsubscribe: (() => void) | undefined;
    const pending = new PendingFrames(() => fail("AMBLE_STUDIO_ACK_TIMEOUT"));
    const finish = (code: number, reason: string): void => {
      if (state === "closed") return;
      state = "closed";
      pending.dispose();
      unsubscribe?.();
      for (const listener of closes) listener({ code, reason });
      opens.clear();
      messages.clear();
      errors.clear();
      closes.clear();
    };
    const post = (message: StudioTransportMessage): void => {
      try {
        Promise.resolve(deliverToStudio(message)).then(
          (accepted) => {
            if (accepted === false) fail("AMBLE_STUDIO_DELIVERY_FAILED");
            return undefined;
          },
          () => fail("AMBLE_STUDIO_DELIVERY_FAILED"),
        );
      } catch {
        fail("AMBLE_STUDIO_DELIVERY_FAILED");
      }
    };
    const fail = (code: string): void => {
      if (state === "closed") return;
      for (const listener of errors) listener(bridgeError(code));
      finish(code === "E2EE_UPDATE_REQUIRED" ? 4004 : 1008, code);
      post({ ...base, kind: "close", code: 1000 });
    };
    const receiveFrame = (value: Record<string, unknown>) => {
      if (state !== "open") {
        fail("AMBLE_STUDIO_INVALID_MESSAGE");
        return;
      }
      if (value.sequence !== received + 1 || typeof value.isBinary !== "boolean") {
        fail("AMBLE_STUDIO_INVALID_FRAME");
        return;
      }
      try {
        const data = decodeData(value.data);
        received++;
        for (const listener of messages) listener(data, value.isBinary);
        post({ ...base, kind: "ack", sequence: received });
      } catch {
        fail("AMBLE_STUDIO_INVALID_FRAME");
      }
    };
    const receiveError = (value: Record<string, unknown>) => {
      // Never display an arbitrary payload supplied through the message bus.
      fail(
        typeof value.code === "string" && /^[A-Z0-9_]{1,80}$/.test(value.code)
          ? value.code
          : "AMBLE_STUDIO_TRANSPORT_ERROR",
      );
    };
    const receiveClose = (value: Record<string, unknown>) => {
      const reason =
        value.reason === "Password required" ||
        value.reason === "Incorrect password" ||
        value.reason === "E2EE_UPDATE_REQUIRED"
          ? value.reason
          : "AMBLE_STUDIO_TRANSPORT_CLOSED";
      finish(typeof value.code === "number" ? value.code : 1006, reason);
    };
    unsubscribe = deps.subscribe((value) => {
      if (state === "closed" || !matches(value, identity) || value.socketId !== base.socketId)
        return;
      if (value.kind === "opened" && state === "connecting") {
        state = "open";
        for (const listener of opens) listener();
      } else if (value.kind === "message") receiveFrame(value);
      else if (value.kind === "ack") {
        if (!pending.ack(value.sequence)) fail("AMBLE_STUDIO_INVALID_ACK");
      } else if (value.kind === "error") {
        receiveError(value);
      } else if (value.kind === "closed") {
        receiveClose(value);
      } else fail("AMBLE_STUDIO_INVALID_MESSAGE");
    });
    // Match native WebSocket timing: factory returns before open/errors can fire.
    queueMicrotask(() => {
      if (state === "connecting") post({ ...base, kind: "open" });
    });
    const bind = <T>(listeners: Set<T>, handler: T) => {
      listeners.add(handler);
      return () => {
        listeners.delete(handler);
      };
    };
    return {
      send(data): void {
        if (state !== "open") throw bridgeError("AMBLE_STUDIO_TRANSPORT_NOT_OPEN");
        const encoded = encodeData(data);
        const sequence = sent + 1;
        try {
          pending.add(sequence, dataSize(encoded));
        } catch {
          fail("AMBLE_STUDIO_BACKPRESSURE");
          throw bridgeError("AMBLE_STUDIO_BACKPRESSURE");
        }
        sent = sequence;
        post({
          ...base,
          kind: "send",
          sequence,
          data: encoded,
          isBinary: typeof data !== "string",
        });
      },
      close(code): void {
        if (state === "closed") return;
        if (!validCloseCode(code)) throw bridgeError("AMBLE_STUDIO_INVALID_CLOSE_CODE");
        finish(code ?? 1000, "AMBLE_STUDIO_CLIENT_CLOSED");
        post({ ...base, kind: "close", ...(code === undefined ? {} : { code }) });
      },
      onOpen: (listener) => bind(opens, listener),
      onMessage: (listener) => bind(messages, listener),
      onError: (listener) => bind(errors, listener),
      onClose: (listener) => bind(closes, listener),
    };
  };
}
