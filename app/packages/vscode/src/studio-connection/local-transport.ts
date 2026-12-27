import { connect } from "node:net";
import { dialCurrentEndpoint } from "./local-transport/dial";
import { WebSocket } from "ws";
import type { SelectedStudioConnection } from "./bridge";
import { bridgeError, type DaemonTransport } from "./wire";
import { assertLocalStudioTarget } from "./local-transport/assert-target";

/** Exact admitted pipe/socket only. No URL parameter, owner HTTP header, or TCP fallback. */
export function createLocalStudioTransport(
  selected: Readonly<Extract<SelectedStudioConnection, { kind: "local" }>>,
  /** The endpoint as published when the attempt starts, when the host may have restarted. */
  currentSocketPath?: () => Promise<string>,
): DaemonTransport {
  assertLocalStudioTarget(selected);
  const socketPath = selected.socketPath;
  const socket = new WebSocket("ws+unix:/amble-local:/ws", {
    createConnection: currentSocketPath
      ? dialCurrentEndpoint(currentSocketPath)
      : () => connect(socketPath),
    maxPayload: 32 * 1024 * 1024,
    followRedirects: false,
    handshakeTimeout: 15_000,
  });
  // Connecting close/error must remain handled even after bridge listeners detach.
  socket.on("error", () => {});
  return {
    send(data) {
      if (socket.readyState !== WebSocket.OPEN)
        throw bridgeError("AMBLE_STUDIO_TRANSPORT_NOT_OPEN");
      socket.send(data);
    },
    close(code, reason) {
      socket.close(code, reason);
    },
    onOpen(handler) {
      socket.on("open", handler);
      return () => {
        socket.off("open", handler);
      };
    },
    onError(handler) {
      socket.on("error", handler);
      return () => {
        socket.off("error", handler);
      };
    },
    onClose(handler) {
      const listener = (code: number, reason: Buffer) =>
        handler({ code, reason: reason.toString() });
      socket.on("close", listener);
      return () => {
        socket.off("close", listener);
      };
    },
    onMessage(handler) {
      const listener = (data: import("ws").RawData, binary: boolean) => {
        let bytes: Buffer;
        if (Array.isArray(data)) bytes = Buffer.concat(data);
        else if (data instanceof ArrayBuffer) bytes = Buffer.from(data);
        else bytes = data;
        handler(binary ? new Uint8Array(bytes) : bytes.toString("utf8"), binary);
      };
      socket.on("message", listener);
      return () => {
        socket.off("message", listener);
      };
    },
  };
}
