import { connect as netConnect, createServer, isIP, type Server, type Socket } from "node:net";
import { PLUGIN_FRAME_TUNNEL_BLOCKED, resolvePublicHost } from "./index.js";

/**
 * The only way out of an isolated frame's web view.
 *
 * The web view's session sends everything through this proxy, and its WebRTC policy forbids the
 * traffic that would bypass a proxy. That is what keeps ICE, STUN and TURN (UDP and TCP) from
 * reaching this computer or its networks, which no request filter or content policy can do: those
 * sockets are opened by Chromium's network service and raise no web request.
 *
 * It speaks `CONNECT` only. For a document with no network it refuses every request. For one with
 * the internet it connects to a name only when every address the name has is public, and connects
 * to an address it checked itself, so the address it checked is the address it connects to.
 */

export interface FrameProxyOptions {
  /** Whether any tunnel may be opened. False refuses all of them. */
  allow: boolean;
  /** Secret the web view's session answers the proxy's challenge with. */
  credential: string;
  resolve: (host: string) => Promise<readonly string[]>;
  localSubnets: () => readonly string[];
  warn: (message: string) => void;
  /** Opens the connection to an address already checked. */
  connect?: (port: number, address: string) => Socket;
}

export interface FrameProxy {
  /** Starts on a loopback port chosen by the system, and returns it. */
  listen(): Promise<number>;
  close(): void;
  server: Server;
}

const MAX_HEAD_BYTES = 8 * 1024;
const HEAD_TIMEOUT_MS = 10_000;
const CONNECT_TIMEOUT_MS = 15_000;

const REASONS: Record<number, string> = {
  200: "Connection Established",
  400: "Bad Request",
  403: "Forbidden",
  405: "Method Not Allowed",
  407: "Proxy Authentication Required",
  502: "Bad Gateway",
};

function reply(socket: Socket, status: number, extra = ""): void {
  socket.end(
    `HTTP/1.1 ${status} ${REASONS[status]}\r\n${extra}Content-Length: 0\r\nConnection: close\r\n\r\n`,
  );
}

/** `host:port` of a CONNECT target, with the host's brackets removed from an IPv6 literal. */
export function parseConnectTarget(target: string): { host: string; port: number } | null {
  const match = /^(?:\[([^\]]+)\]|([^:[\]]+)):(\d{1,5})$/u.exec(target);
  if (!match) return null;
  const host = match[1] ?? match[2]!;
  const port = Number(match[3]);
  if (!(port >= 1 && port <= 65_535)) return null;
  if (match[1] !== undefined && isIP(host) !== 6) return null;
  return { host, port };
}

function credentialMatches(header: string | undefined, credential: string): boolean {
  const match = /^Basic\s+(\S+)$/iu.exec(header ?? "");
  if (!match) return false;
  const decoded = Buffer.from(match[1]!, "base64").toString("utf8");
  return decoded === `frame:${credential}`;
}

/** Tries each checked address in turn, so an unreachable IPv6 one does not end the attempt. */
function open(
  addresses: readonly string[],
  port: number,
  connect: (port: number, address: string) => Socket,
): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const attempt = (index: number) => {
      const address = addresses[index];
      if (address === undefined) {
        reject(new Error("no address answered"));
        return;
      }
      const upstream = connect(port, address);
      const timer = setTimeout(() => upstream.destroy(new Error("timeout")), CONNECT_TIMEOUT_MS);
      upstream.once("connect", () => {
        clearTimeout(timer);
        upstream.removeAllListeners("error");
        resolve(upstream);
      });
      upstream.once("error", () => {
        clearTimeout(timer);
        upstream.destroy();
        attempt(index + 1);
      });
    };
    attempt(0);
  });
}

export function createFrameProxy(options: FrameProxyOptions): FrameProxy {
  const connect = options.connect ?? ((port, address) => netConnect({ port, host: address }));
  const refuse = (socket: Socket, status: number) => {
    options.warn(`[isolated-frame] ${PLUGIN_FRAME_TUNNEL_BLOCKED}`);
    reply(socket, status);
  };

  const server = createServer((client) => {
    let head = Buffer.alloc(0);
    client.on("error", () => client.destroy());
    client.setTimeout(HEAD_TIMEOUT_MS, () => client.destroy());

    const onData = (chunk: Buffer) => {
      head = Buffer.concat([head, chunk]);
      const end = head.indexOf("\r\n\r\n");
      if (end === -1) {
        if (head.length > MAX_HEAD_BYTES) {
          client.off("data", onData);
          reply(client, 400);
        }
        return;
      }
      client.off("data", onData);
      client.setTimeout(0);
      client.pause();
      const lines = head.subarray(0, end).toString("latin1").split("\r\n");
      const rest = head.subarray(end + 4);
      void handle(lines, rest);
    };
    client.on("data", onData);

    async function handle(lines: string[], rest: Buffer): Promise<void> {
      const request = /^CONNECT (\S+) HTTP\/1\.[01]$/u.exec(lines[0] ?? "");
      if (!request) {
        reply(client, 405);
        return;
      }
      const authorization = lines
        .slice(1)
        .find((line) => /^proxy-authorization:/iu.test(line))
        ?.replace(/^[^:]+:\s*/u, "");
      if (!credentialMatches(authorization, options.credential)) {
        reply(client, 407, 'Proxy-Authenticate: Basic realm="amble-frame"\r\n');
        return;
      }
      const target = parseConnectTarget(request[1]!);
      if (!options.allow || !target) {
        refuse(client, target ? 403 : 400);
        return;
      }
      const addresses = await resolvePublicHost(target.host, options);
      if (!addresses) {
        refuse(client, 403);
        return;
      }
      let upstream: Socket;
      try {
        upstream = await open(addresses, target.port, connect);
      } catch {
        reply(client, 502);
        return;
      }
      if (client.destroyed) {
        upstream.destroy();
        return;
      }
      upstream.on("error", () => client.destroy());
      client.on("close", () => upstream.destroy());
      upstream.on("close", () => client.destroy());
      client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      if (rest.length > 0) upstream.write(rest);
      client.pipe(upstream);
      upstream.pipe(client);
      client.resume();
    }
  });

  return {
    server,
    listen: () =>
      new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", () => {
          server.off("error", reject);
          resolve((server.address() as { port: number }).port);
        });
      }),
    close: () => server.close(),
  };
}
