// A desktop-managed host listens on a pipe or Unix socket that only its own account can open.
// This adds 127.0.0.1 beside it, for browsers, SSH and VPN forwarding and other local tools.
//
// Any local process, including another account on a shared computer, can open a loopback port,
// and a TCP daemon without a password treats every such connection as its owner. So this port
// answers nothing but the health check until a daemon password is set.
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { Duplex } from "node:stream";
import type { Logger } from "pino";

export interface DesktopLoopback {
  port: number;
  close(): Promise<void>;
}

type Refusal = "PASSWORD_REQUIRED" | "HOST_NOT_ALLOWED";

function refusal(
  request: IncomingMessage,
  hasPassword: boolean,
  isPreviewHost: (host: string | undefined) => boolean,
): Refusal | null {
  // Previews, by local alias (`<script>--<repo>.localhost`) or public link, are answered before
  // any password check, so they are not reachable through this port.
  const host = (request.headers.host ?? "").toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
  if (host.endsWith(".localhost") || isPreviewHost(request.headers.host)) return "HOST_NOT_ALLOWED";
  if (hasPassword) return null;
  return request.method === "GET" && request.url === "/api/health" && !request.headers.upgrade
    ? null
    : "PASSWORD_REQUIRED";
}

/** Only a desktop-managed host on a pipe or socket adds the port; "0" in the setting closes it. */
export function wantsDesktopLoopback(input: {
  desktopManaged: boolean | undefined;
  listenType: "tcp" | "socket" | "pipe";
  setting: string | undefined;
}): boolean {
  return input.desktopManaged === true && input.listenType !== "tcp" && input.setting !== "0";
}

/**
 * Admits a request or upgrade, then hands it to `target`, which applies the same Host, Origin
 * and password checks as any TCP daemon. Returns null when the port cannot be bound.
 */
export async function startDesktopLoopback(input: {
  target: Server;
  hasPassword: () => boolean;
  /** Whether the service proxy, not the daemon, would answer this Host. */
  isPreviewHost: (host: string | undefined) => boolean;
  port: number;
  logger: Pick<Logger, "info" | "warn">;
}): Promise<DesktopLoopback | null> {
  const { target, hasPassword, isPreviewHost, logger } = input;
  const upgraded = new Set<Duplex>();
  const server = createServer((request, response) => {
    const refused = refusal(request, hasPassword(), isPreviewHost);
    if (!refused) {
      target.emit("request", request, response);
      return;
    }
    response.writeHead(403, { "content-type": "application/json", connection: "close" });
    response.end(
      JSON.stringify({
        error:
          refused === "PASSWORD_REQUIRED"
            ? "Set a daemon password to connect on this port"
            : "Invalid Host header",
      }),
    );
  });
  server.on("upgrade", (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    if (refusal(request, hasPassword(), isPreviewHost)) {
      socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
      return;
    }
    upgraded.add(socket);
    socket.once("close", () => upgraded.delete(socket));
    target.emit("upgrade", request, socket, head);
  });
  try {
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(input.port, "127.0.0.1", () => {
        server.off("error", reject);
        resolve();
      });
    });
  } catch (error) {
    // Another daemon or program has the port. The desktop app does not depend on it.
    logger.warn({ err: error, port: input.port }, "Desktop loopback port is not available");
    return null;
  }
  const address = server.address();
  const port = address && typeof address === "object" ? address.port : input.port;
  logger.info({ port }, "Also listening on 127.0.0.1 for clients with the daemon password");
  return {
    port,
    async close() {
      for (const socket of upgraded) socket.destroy();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
