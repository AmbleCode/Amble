// A desktop-managed host listens on a pipe or Unix socket that only its own account can open.
// As Paseo does, it also listens on 127.0.0.1, for browsers, SSH and VPN forwarding and local
// tools. Connections there get what any TCP daemon gives them: the Host, Origin and password
// checks of the daemon itself. Without a daemon password, every program and account on the
// computer can control the daemon through this port.
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { Duplex } from "node:stream";
import type { Logger } from "pino";
import { DEFAULT_DAEMON_PORT } from "./daemon-config-layout.js";

export interface DesktopLoopback {
  port: number;
  close(): Promise<void>;
}

/**
 * The port to add, or null. Only a desktop-managed host on a pipe or socket adds one, and "0" in
 * the setting closes it. The default is Amble's daemon port, which a Paseo install does not use.
 */
export function desktopLoopbackPort(input: {
  desktopManaged: boolean | undefined;
  listenType: "tcp" | "socket" | "pipe";
  setting: string | undefined;
  port?: number;
}): number | null {
  if (input.desktopManaged !== true || input.listenType === "tcp" || input.setting === "0") {
    return null;
  }
  return input.port ?? DEFAULT_DAEMON_PORT;
}

/** The browser origins of the added port, as a TCP daemon trusts its own. */
export function desktopLoopbackOrigins(port: number | null): string[] {
  return port === null ? [] : [`http://localhost:${port}`, `http://127.0.0.1:${port}`];
}

/** Hands every request and upgrade to `target`. Returns null without a port it can bind. */
export async function startDesktopLoopback(input: {
  target: Server;
  port: number | null;
  logger: Pick<Logger, "info" | "warn">;
}): Promise<DesktopLoopback | null> {
  const { target, port: wanted, logger } = input;
  if (wanted === null) return null;
  const upgraded = new Set<Duplex>();
  const server = createServer((request, response) => {
    target.emit("request", request, response);
  });
  server.on("upgrade", (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    upgraded.add(socket);
    socket.once("close", () => upgraded.delete(socket));
    target.emit("upgrade", request, socket, head);
  });
  try {
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(wanted, "127.0.0.1", () => {
        server.off("error", reject);
        resolve();
      });
    });
  } catch (error) {
    // Another daemon or program has the port. The desktop app does not depend on it.
    logger.warn({ err: error, port: wanted }, "Desktop loopback port is not available");
    return null;
  }
  const address = server.address();
  const port = address && typeof address === "object" ? address.port : wanted;
  logger.info({ port }, "Also listening on 127.0.0.1");
  return {
    port,
    async close() {
      for (const socket of upgraded) socket.destroy();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
