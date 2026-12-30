import { WebSocket } from "ws";
import { createPaseoClient, type PaseoClientConfig, type DaemonTransport } from "@getpaseo/client";
import type { HostConnectionInput } from "./contracts";
import { currentLocalTarget } from "./local-connection";
import { assertLocalStudioTarget, createLocalStudioTransport } from "./studio-connection";
import { dialCurrentEndpoint } from "./studio-connection/local-transport/dial";
import { createAdmittedWebSocket } from "./runtime-admitted";

/** Raw transport for the full foundation client; admission stays in its bridge. */
export function createRuntimeTransport(
  input: HostConnectionInput,
  readTarget: typeof currentLocalTarget = currentLocalTarget,
): DaemonTransport {
  const { local } = input;
  if (local)
    return createLocalStudioTransport(
      { kind: "local", ...local },
      async () => (await readTarget(local)).socketPath,
    );
  const socket = new WebSocket(input.url, {
    maxPayload: 32 * 1024 * 1024,
    followRedirects: false,
    handshakeTimeout: 15_000,
  });
  socket.on("error", () => {});
  return {
    send: (data) => socket.send(data),
    close: (code, reason) => socket.close(code, reason),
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
      const listener = (data: import("ws").RawData, isBinary: boolean) => {
        const bytes = Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data as ArrayBuffer);
        handler(isBinary ? new Uint8Array(bytes) : bytes.toString("utf8"), isBinary);
      };
      socket.on("message", listener);
      return () => {
        socket.off("message", listener);
      };
    },
  };
}

/** Node transport for an explicitly selected host; never changes the global WebSocket. */
export function createRuntimeClient(
  config: PaseoClientConfig,
  input?: HostConnectionInput,
  readTarget: typeof currentLocalTarget = currentLocalTarget,
) {
  if (input?.local) assertLocalStudioTarget(input.local);
  if (
    input?.admitted &&
    (input.local ||
      input.password !== undefined ||
      input.url !== "ws://localhost/ws" ||
      !input.admitted.serverId)
  )
    throw new Error("AMBLE_STUDIO_INVALID_TARGET");
  return createPaseoClient({
    ...config,
    webSocketFactory: (url, options) =>
      input?.admitted
        ? createAdmittedWebSocket(input.admitted.createTransport())
        : // ws's IPC scheme preserves socketPath, so VS Code's HTTP wrapper leaves
          // the connection alone. The injected factory always uses the selected pipe.
          (new WebSocket(input?.local ? "ws+unix:/amble-local:/ws" : url, options?.protocols, {
            headers: options?.headers,
            maxPayload: 32 * 1024 * 1024,
            followRedirects: false,
            handshakeTimeout: 15_000,
            ...(input?.local
              ? {
                  // Read per attempt: a restarted Windows host has a new pipe name.
                  createConnection: dialCurrentEndpoint(
                    async () => (await readTarget(input.local!)).socketPath,
                  ),
                }
              : {}),
          }) as unknown as ReturnType<NonNullable<PaseoClientConfig["webSocketFactory"]>>),
  });
}
