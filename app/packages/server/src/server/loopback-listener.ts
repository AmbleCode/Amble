// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// A listener of its own on 127.0.0.1, for features a desktop-managed host (pipe or Unix socket only)
// has to offer to TCP clients.
import { createServer, type RequestListener, type Server } from "node:http";

export type LoopbackListenerState =
  | { kind: "stopped" }
  | { kind: "listening"; server: Server; port: number };

export async function listenOnLoopback(
  handler: RequestListener,
  port: number,
): Promise<Extract<LoopbackListenerState, { kind: "listening" }>> {
  const server = createServer(handler);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    await closeListener({ kind: "listening", server, port });
    throw new Error("Loopback listener did not expose a TCP port");
  }
  return { kind: "listening", server, port: address.port };
}

export async function closeListener(listener: LoopbackListenerState): Promise<void> {
  if (listener.kind !== "listening") return;
  listener.server.closeAllConnections();
  await new Promise<void>((resolve) => listener.server.close(() => resolve()));
}
