import { randomBytes, timingSafeEqual } from "node:crypto";
import { lookup as dnsLookup } from "node:dns/promises";
import { request as httpRequest, createServer, type IncomingMessage, type Server } from "node:http";
import { connect as netConnect, isIP, type AddressInfo, type Socket } from "node:net";
import type { Duplex } from "node:stream";
import { hostIpv4 } from "../../features/agent-session/bots/computer-policy/basic-policy.js";

/**
 * Connect-time egress guard for the headless browser.
 *
 * A destination check on the URL cannot see where a name resolves, and a second lookup by the
 * browser can answer differently from the first (DNS rebinding). The browser therefore sends every
 * request through this loopback proxy. The proxy resolves the name once, refuses the connection if
 * any answer is blocked, and dials the validated address itself, so the address that was checked is
 * the address that is connected to.
 */

const METADATA_ADDRESSES = new Set([
  "169.254.169.254",
  "100.100.100.200",
  "168.63.129.16",
  "fd00:ec2::254",
]);
const CONNECT_TIMEOUT_MS = 15_000;
const IDLE_TIMEOUT_MS = 120_000;

/** Normalises an IP literal: strips brackets and unwraps IPv4-mapped IPv6 (`::ffff:a.b.c.d`). */
function normaliseAddress(address: string): string {
  const bare = address.toLowerCase().replace(/^\[|\]$/g, "");
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(bare);
  if (mapped) return mapped[1] ?? bare;
  const mappedHex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(bare);
  if (mappedHex) {
    const high = Number.parseInt(mappedHex[1] ?? "0", 16);
    const low = Number.parseInt(mappedHex[2] ?? "0", 16);
    return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
  }
  return bare;
}

/** True for an address a page must never reach: cloud metadata services and link-local ranges. */
export function isBlockedAddress(address: string): boolean {
  const value = normaliseAddress(address);
  if (METADATA_ADDRESSES.has(value)) return true;
  if (isIP(value) === 4) return value.startsWith("169.254.");
  // NAT64 and other IPv6 forms that carry an IPv4 address are judged by that address.
  // The URL parser rewrites a dotted tail as hex, which is the form hostIpv4 reads.
  const canonical = isIP(value) === 6 ? URL.parse(`http://[${value}]`)?.hostname : undefined;
  const wrapped = canonical ? hostIpv4(canonical) : null;
  if (wrapped) return isBlockedAddress(wrapped.join("."));
  // Link-local IPv6 (fe80::/10).
  return /^fe[89ab][0-9a-f]:/i.test(value);
}

export interface ResolvedAddress {
  address: string;
  family: number;
}

export interface EgressGuardOptions {
  /** Resolves a name to every address it answers with. Injectable for tests. */
  lookup?: (hostname: string) => Promise<ResolvedAddress[]>;
  /** Opens the upstream connection to an already validated address. Injectable for tests. */
  connect?: (address: string, port: number) => Socket;
  /** Called once per refused destination, with no URL, host name or payload. */
  onBlocked?: (reason: "address" | "unresolvable" | "malformed") => void;
  /** Read at each connection: true while Amble permissions off lets it go anywhere. */
  unrestricted?: () => boolean;
}

export interface EgressGuard {
  /** Proxy settings for the browser. Credentials are random per guard. */
  proxy: { server: string; username: string; password: string; bypass: string };
  close(): Promise<void>;
}

const defaultLookup = (hostname: string): Promise<ResolvedAddress[]> =>
  dnsLookup(hostname, { all: true, verbatim: true });

const defaultConnect = (address: string, port: number): Socket =>
  netConnect({ host: address, port });

/** Resolves and validates a destination. Throws when any answer is blocked or there is none. */
async function validate(
  host: string,
  options: Required<Pick<EgressGuardOptions, "lookup">> & EgressGuardOptions,
): Promise<ResolvedAddress> {
  const literal = normaliseAddress(host);
  const answers: ResolvedAddress[] = isIP(literal)
    ? [{ address: literal, family: isIP(literal) }]
    : await options.lookup(host).catch(() => []);
  if (answers.length === 0) {
    options.onBlocked?.("unresolvable");
    throw new GuardRefusal("unresolvable");
  }
  // Any blocked answer refuses the destination: a mixed answer is how rebinding hides one.
  if (!options.unrestricted?.() && answers.some((answer) => isBlockedAddress(answer.address))) {
    options.onBlocked?.("address");
    throw new GuardRefusal("address");
  }
  return answers[0] as ResolvedAddress;
}

class GuardRefusal extends Error {
  public readonly reason: "address" | "unresolvable" | "malformed";
  constructor(reason: "address" | "unresolvable" | "malformed") {
    super(reason);
    this.reason = reason;
  }
}

function splitAuthority(authority: string): { host: string; port: number } | null {
  const match = /^(?:\[([^\]]+)\]|([^:]+)):(\d{1,5})$/.exec(authority);
  const host = match?.[1] ?? match?.[2];
  const port = Number(match?.[3]);
  if (!host || !Number.isInteger(port) || port < 1 || port > 65_535) return null;
  return { host, port };
}

export async function startEgressGuard(options: EgressGuardOptions = {}): Promise<EgressGuard> {
  const resolved = { ...options, lookup: options.lookup ?? defaultLookup };
  const connect = options.connect ?? defaultConnect;
  const username = randomBytes(8).toString("hex");
  const password = randomBytes(24).toString("hex");
  const expected = Buffer.from(
    `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`,
  );
  const sockets = new Set<Duplex>();

  const authorised = (header: string | undefined): boolean => {
    const actual = Buffer.from(header ?? "");
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  };

  const server: Server = createServer((request, response) => {
    void forwardHttp(request, response);
  });
  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
  });

  async function forwardHttp(
    request: IncomingMessage,
    response: import("node:http").ServerResponse,
  ): Promise<void> {
    const deny = (status: number) => {
      response.writeHead(
        status,
        status === 407
          ? { connection: "close", "proxy-authenticate": 'Basic realm="amble"' }
          : { connection: "close" },
      );
      response.end();
    };
    if (!authorised(request.headers["proxy-authorization"])) return deny(407);
    let target: URL;
    try {
      target = new URL(request.url ?? "");
      if (target.protocol !== "http:") throw new Error("not http");
    } catch {
      options.onBlocked?.("malformed");
      return deny(400);
    }
    let destination: ResolvedAddress;
    try {
      destination = await validate(target.hostname, resolved);
    } catch {
      return deny(403);
    }
    const headers = { ...request.headers };
    delete headers["proxy-authorization"];
    delete headers["proxy-connection"];
    const upstream = httpRequest(
      {
        host: destination.address,
        family: destination.family,
        port: Number(target.port || 80),
        method: request.method,
        path: `${target.pathname}${target.search}`,
        headers,
        timeout: CONNECT_TIMEOUT_MS,
      },
      (reply) => {
        response.writeHead(reply.statusCode ?? 502, reply.headers);
        reply.pipe(response);
      },
    );
    upstream.on("timeout", () => upstream.destroy());
    upstream.on("error", () => {
      if (!response.headersSent) deny(502);
      else response.destroy();
    });
    request.pipe(upstream);
  }

  /** Joins the client to the validated upstream once it is connected. */
  function bridge(upstream: Socket, client: Duplex, head: Buffer): void {
    upstream.setTimeout(IDLE_TIMEOUT_MS, () => upstream.destroy());
    client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
    if (head.length > 0) upstream.write(head);
    upstream.pipe(client);
    client.pipe(upstream);
  }

  async function tunnel(request: IncomingMessage, client: Duplex, head: Buffer): Promise<void> {
    const refuse = (line: string) => {
      const challenge = line.startsWith("407") ? 'proxy-authenticate: Basic realm="amble"\r\n' : "";
      client.end(`HTTP/1.1 ${line}\r\n${challenge}connection: close\r\n\r\n`);
    };
    if (!authorised(request.headers["proxy-authorization"])) {
      refuse("407 Proxy Authentication Required");
      return;
    }
    const authority = splitAuthority(request.url ?? "");
    if (!authority) {
      options.onBlocked?.("malformed");
      refuse("400 Bad Request");
      return;
    }
    let destination: ResolvedAddress;
    try {
      destination = await validate(authority.host, resolved);
    } catch {
      refuse("403 Forbidden");
      return;
    }
    const upstream = connect(destination.address, authority.port);
    sockets.add(upstream);
    upstream.setTimeout(CONNECT_TIMEOUT_MS);
    upstream.once("close", () => sockets.delete(upstream));
    upstream.once("error", () => {
      if (!client.destroyed) refuse("502 Bad Gateway");
    });
    upstream.once("connect", () => bridge(upstream, client, head));
    client.once("error", () => upstream.destroy());
    client.once("close", () => upstream.destroy());
  }

  server.on("connect", (request: IncomingMessage, client: Duplex, head: Buffer) => {
    void tunnel(request, client, head);
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const { port } = server.address() as AddressInfo;
  return {
    proxy: {
      server: `http://127.0.0.1:${port}`,
      username,
      password,
      // Chromium bypasses a proxy for loopback and link-local literals unless told otherwise.
      bypass: "<-loopback>",
    },
    close: () =>
      new Promise<void>((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      }),
  };
}
