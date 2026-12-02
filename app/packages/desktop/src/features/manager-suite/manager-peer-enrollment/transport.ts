import type { DaemonTransport } from "@getpaseo/client/internal/daemon-client-transport-types";
import type { TransportWebSocket } from "../../../daemon/local-transport.js";

/** Adapts existing Main sockets without opening a renderer IPC session. */
export function managerPeerTransport(socket: TransportWebSocket): DaemonTransport {
  const opens = new Set<() => void>();
  const messages = new Set<(data: unknown, binary: boolean) => void>();
  const closes = new Set<(event?: unknown) => void>();
  const errors = new Set<(event?: unknown) => void>();
  socket.once("open", () => {
    for (const handler of opens) handler();
  });
  socket.on("message", (data, binary) => {
    const value = binary ? Uint8Array.from(data as Buffer).buffer : data.toString();
    for (const handler of messages) handler(value, binary);
  });
  socket.on("close", (code, reason) => {
    for (const handler of closes) handler({ code, reason: reason?.toString() });
    opens.clear();
    messages.clear();
    closes.clear();
    errors.clear();
  });
  socket.on("error", (error) => {
    for (const handler of errors) handler(error);
  });
  const subscribe = <T>(listeners: Set<T>, listener: T) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  return {
    getConnectionRoute: socket.getConnectionRoute,
    send: (data) =>
      socket.send(
        typeof data === "string"
          ? data
          : Buffer.from(data instanceof Uint8Array ? data : new Uint8Array(data)),
        (error) => {
          if (error) for (const handler of errors) handler(error);
        },
      ),
    close: () => socket.close(),
    onOpen: (handler) => subscribe(opens, handler),
    onMessage: (handler) => subscribe(messages, handler),
    onClose: (handler) => subscribe(closes, handler),
    onError: (handler) => subscribe(errors, handler),
  };
}
