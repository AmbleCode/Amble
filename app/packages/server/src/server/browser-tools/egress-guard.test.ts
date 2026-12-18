import { createServer, request, type Server, type ServerResponse } from "node:http";
import { connect as netConnect, type AddressInfo, type Socket } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isBlockedAddress, startEgressGuard, type EgressGuard } from "./egress-guard.js";

describe("isBlockedAddress", () => {
  it.each([
    ["169.254.169.254", true],
    ["169.254.0.1", true],
    ["fe80::1", true],
    ["[fe80::1]", true],
    ["fd00:ec2::254", true],
    ["100.100.100.200", true],
    ["::ffff:169.254.169.254", true],
    ["::ffff:a9fe:a9fe", true],
    ["168.63.129.16", true],
    ["64:ff9b::a9fe:a9fe", true],
    ["64:ff9b::169.254.169.254", true],
    ["64:ff9b:1::a9fe:a9fe", true],
    ["64:ff9b::5db8:d822", false],
    ["93.184.216.34", false],
    ["127.0.0.1", false],
    ["::1", false],
    ["10.0.0.5", false],
  ])("%s -> %s", (address, blocked) => {
    expect(isBlockedAddress(address)).toBe(blocked);
  });
});

/** A connection that goes nowhere; the test only needs to see what was dialled. */
function deadSocket(): Socket {
  const socket = netConnect({ host: "127.0.0.1", port: 9 });
  socket.on("error", () => undefined);
  return socket;
}

async function allowedOnlyLookup(host: string) {
  return host === "allowed.example.test"
    ? [{ address: "127.0.0.1", family: 4 }]
    : [{ address: "169.254.169.254", family: 4 }];
}

function respondOk(_request: unknown, response: ServerResponse) {
  response.end("origin-ok");
}

function listen(server: Server): Promise<number> {
  return new Promise<number>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port));
  });
}

function closeServer(server: Server | undefined): Promise<void> {
  return new Promise<void>((resolve) => {
    if (server) server.close(() => resolve());
    else resolve();
  });
}

function httpGet(guard: EgressGuard, url: string, auth = authHeader(guard)) {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const req = request(
      {
        host: "127.0.0.1",
        port: proxyPort(guard),
        method: "GET",
        path: url,
        headers: { host: new URL(url).host, "proxy-authorization": auth },
      },
      (response) => {
        let body = "";
        response.on("data", (chunk) => (body += chunk));
        response.on("end", () => resolve({ status: response.statusCode ?? 0, body }));
      },
    );
    req.once("error", reject);
    req.end();
  });
}

function authHeader(guard: EgressGuard): string {
  const { username, password } = guard.proxy;
  return `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`;
}

function proxyPort(guard: EgressGuard): number {
  return Number(new URL(guard.proxy.server).port);
}

/** Sends a CONNECT through the guard and resolves with the proxy's status line code. */
function sendConnect(guard: EgressGuard, authority: string, auth = authHeader(guard)) {
  return new Promise<{ status: number; socket?: Socket }>((resolve, reject) => {
    const req = request({
      host: "127.0.0.1",
      port: proxyPort(guard),
      method: "CONNECT",
      path: authority,
      headers: { "proxy-authorization": auth },
    });
    req.once("connect", (response, socket) =>
      resolve({ status: response.statusCode ?? 0, socket }),
    );
    req.once("response", (response) => {
      response.resume();
      resolve({ status: response.statusCode ?? 0 });
    });
    req.once("error", reject);
    req.end();
  });
}

describe("egress guard", () => {
  const closers: Array<() => Promise<void>> = [];
  afterEach(async () => {
    await Promise.all(closers.splice(0).map((close) => close()));
  });
  async function start(options: Parameters<typeof startEgressGuard>[0]) {
    const guard = await startEgressGuard(options);
    closers.push(() => guard.close());
    return guard;
  }

  it("refuses a name that resolves to a blocked address and never dials it", async () => {
    const connect = vi.fn();
    const onBlocked = vi.fn();
    const guard = await start({
      lookup: async () => [{ address: "169.254.169.254", family: 4 }],
      connect,
      onBlocked,
    });
    const result = await sendConnect(guard, "rebind.example.test:80");
    expect(result.status).toBe(403);
    expect(connect).not.toHaveBeenCalled();
    expect(onBlocked).toHaveBeenCalledWith("address");
  });

  it("refuses when any answer is blocked, not only the first", async () => {
    const connect = vi.fn();
    const guard = await start({
      lookup: async () => [
        { address: "93.184.216.34", family: 4 },
        { address: "fe80::1", family: 6 },
      ],
      connect,
    });
    expect((await sendConnect(guard, "mixed.example.test:443")).status).toBe(403);
    expect(connect).not.toHaveBeenCalled();
  });

  it("connects to the address it validated, resolving the name once", async () => {
    // A rebinding server answers a public address first and a metadata address on the next lookup.
    const answers = [
      [{ address: "93.184.216.34", family: 4 }],
      [{ address: "169.254.169.254", family: 4 }],
    ];
    const lookup = vi.fn(async () => answers.shift() ?? []);
    const connect = vi.fn((_address: string, _port: number) => deadSocket());
    const guard = await start({ lookup, connect });
    await sendConnect(guard, "rebind.example.test:443");
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(connect).toHaveBeenCalledTimes(1);
    expect(connect).toHaveBeenCalledWith("93.184.216.34", 443);
  });

  it("refuses a name that does not resolve", async () => {
    const connect = vi.fn();
    const onBlocked = vi.fn();
    const guard = await start({
      lookup: async () => {
        throw new Error("ENOTFOUND");
      },
      connect,
      onBlocked,
    });
    expect((await sendConnect(guard, "nowhere.example.test:80")).status).toBe(403);
    expect(onBlocked).toHaveBeenCalledWith("unresolvable");
    expect(connect).not.toHaveBeenCalled();
  });

  it("refuses a literal blocked address without a lookup", async () => {
    const lookup = vi.fn();
    const connect = vi.fn();
    const guard = await start({ lookup, connect });
    expect((await sendConnect(guard, "169.254.169.254:80")).status).toBe(403);
    expect((await sendConnect(guard, "[fe80::1]:80")).status).toBe(403);
    expect(lookup).not.toHaveBeenCalled();
    expect(connect).not.toHaveBeenCalled();
  });

  it("requires the per-guard credentials", async () => {
    const connect = vi.fn();
    const guard = await start({
      lookup: async () => [{ address: "93.184.216.34", family: 4 }],
      connect,
    });
    expect((await sendConnect(guard, "example.test:443", "Basic d3Jvbmc6d3Jvbmc=")).status).toBe(
      407,
    );
    expect(connect).not.toHaveBeenCalled();
  });

  it("rejects a malformed authority", async () => {
    const guard = await start({ lookup: async () => [] });
    expect((await sendConnect(guard, "no-port")).status).toBe(400);
  });

  describe("plain HTTP", () => {
    let origin: Server | undefined;
    afterEach(async () => {
      await closeServer(origin);
      origin = undefined;
    });

    it("forwards to a validated address and blocks a name that resolves to a blocked one", async () => {
      const server = createServer(respondOk);
      origin = server;
      const port = await listen(server);
      const guard = await start({ lookup: allowedOnlyLookup });
      const allowed = `http://allowed.example.test:${port}/`;
      expect(await httpGet(guard, allowed)).toEqual({ status: 200, body: "origin-ok" });
      expect((await httpGet(guard, `http://alias.example.test:${port}/`)).status).toBe(403);
      expect((await httpGet(guard, allowed, "Basic AAAA")).status).toBe(407);
    });
  });
});
