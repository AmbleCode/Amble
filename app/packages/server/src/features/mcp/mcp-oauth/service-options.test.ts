import { Server as HttpServer } from "node:http";
import { connect, createServer, type Server } from "node:net";
import { networkInterfaces } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GuardedFetch } from "./network.js";
import { McpOauthService } from "./service.js";
import { McpOauthStore } from "./store.js";
import { createTempDir } from "../../../test-utils/temp-dir.js";

const SERVER_URL = "https://mcp.example.com/v1";
const SECRET = "typed-secret-value";

interface Call {
  url: string;
  body?: string;
}

function authorizationServer(calls: Call[]): GuardedFetch {
  return async (url, options) => {
    calls.push({ url, body: options?.body });
    const ok = (body: unknown) => ({ status: 200, headers: {}, body: JSON.stringify(body) });
    if (url.includes("oauth-protected-resource")) return { status: 404, headers: {}, body: "" };
    if (url.includes("oauth-authorization-server"))
      return ok({
        issuer: "https://mcp.example.com",
        authorization_endpoint: "https://mcp.example.com/authorize",
        token_endpoint: "https://mcp.example.com/token",
        registration_endpoint: "https://mcp.example.com/register",
        code_challenge_methods_supported: ["S256"],
      });
    if (url.endsWith("/register")) return ok({ client_id: "dyn-client" });
    if (url.endsWith("/token")) return ok({ access_token: "access-1", refresh_token: "refresh-1" });
    return { status: 404, headers: {}, body: "" };
  };
}

const held: Server[] = [];
const services: McpOauthService[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  for (const service of services.splice(0)) service.dispose();
  await Promise.all(
    held.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))),
  );
});

async function listening(): Promise<{ server: Server; port: number }> {
  const server = createServer();
  held.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address !== "object") throw new Error("no address");
  return { server, port: address.port };
}

async function freePort(): Promise<number> {
  const { server, port } = await listening();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  held.splice(held.indexOf(server), 1);
  return port;
}

async function setup() {
  const dir = await createTempDir("mcp-oauth-options-", { cleanup: "manual" });
  const store = new McpOauthStore(path.join(dir, "tokens.json"));
  const calls: Call[] = [];
  const opened: string[] = [];
  const service = new McpOauthService({
    store,
    fetch: authorizationServer(calls),
    openUrl: async (url) => void opened.push(url),
  });
  services.push(service);
  return { store, calls, opened, service };
}

const redirectOf = (url: string) => new URL(new URL(url).searchParams.get("redirect_uri")!);

async function finish(opened: string[]) {
  const authorize = new URL(opened.at(-1)!);
  const redirect = redirectOf(opened.at(-1)!);
  redirect.searchParams.set("code", "the-code");
  redirect.searchParams.set("state", authorize.searchParams.get("state")!);
  return fetch(redirect);
}

describe("a fixed sign-in return port", () => {
  it("returns to the exact loopback address asked for and completes there", async () => {
    const { service, opened } = await setup();
    const port = await freePort();
    expect(
      await service.start({ name: "docs", serverUrl: SERVER_URL, callbackPort: port }),
    ).toEqual({ state: "pending" });
    expect(redirectOf(opened[0]!).href).toBe(`http://127.0.0.1:${port}/callback`);
    expect((await finish(opened)).status).toBe(200);
    expect(await service.status("docs")).toMatchObject({ state: "connected" });
  });

  it("uses a free port when none is asked for", async () => {
    const { service, opened } = await setup();
    await service.start({ name: "docs", serverUrl: SERVER_URL });
    expect(redirectOf(opened[0]!).port).not.toBe("");
    expect(redirectOf(opened[0]!).hostname).toBe("127.0.0.1");
  });

  it("fails clearly when the port is busy and never moves to another one", async () => {
    const { service, opened, calls } = await setup();
    const { port } = await listening();
    const listens = vi.spyOn(HttpServer.prototype, "listen");
    const status = await service.start({ name: "docs", serverUrl: SERVER_URL, callbackPort: port });
    // It tried the one port it was given, again after a short wait, and no other port.
    expect(listens.mock.calls.length).toBeGreaterThan(1);
    for (const call of listens.mock.calls) expect(call[0]).toBe(port);
    expect(status).toEqual({ state: "failed", code: "MCP_OAUTH_PORT_BUSY" });
    expect(await service.status("docs")).toEqual({ state: "failed", code: "MCP_OAUTH_PORT_BUSY" });
    // The browser was never opened and no client was registered on a different address.
    expect(opened).toEqual([]);
    expect(calls.some((call) => call.url.endsWith("/register"))).toBe(false);
  });

  it("can start again on the same port after its own earlier attempt", async () => {
    const { service, opened } = await setup();
    const port = await freePort();
    await service.start({ name: "docs", serverUrl: SERVER_URL, callbackPort: port });
    expect(
      await service.start({ name: "docs", serverUrl: SERVER_URL, callbackPort: port }),
    ).toEqual({ state: "pending" });
    expect(redirectOf(opened[1]!).port).toBe(String(port));
  });

  it.each([0, 80, 1023, 65_536, 1.5, Number.NaN])("refuses port %s", async (port) => {
    const { service, opened, calls } = await setup();
    expect(
      await service.start({ name: "docs", serverUrl: SERVER_URL, callbackPort: port }),
    ).toEqual({ state: "failed", code: "MCP_OAUTH_PORT_INVALID" });
    expect(opened).toEqual([]);
    // It was refused before any request left this computer.
    expect(calls).toEqual([]);
  });
});

describe("the sign-in listener is reachable from this computer only", () => {
  it("binds 127.0.0.1 and nothing wider, with or without a fixed port", async () => {
    const { service } = await setup();
    const listens = vi.spyOn(HttpServer.prototype, "listen");
    await service.start({ name: "docs", serverUrl: SERVER_URL });
    await service.start({ name: "docs", serverUrl: SERVER_URL, callbackPort: await freePort() });
    expect(listens.mock.calls.length).toBeGreaterThanOrEqual(2);
    for (const call of listens.mock.calls) expect(call[1]).toBe("127.0.0.1");
  });

  const external = Object.values(networkInterfaces())
    .flat()
    .find((entry) => entry && entry.family === "IPv4" && !entry.internal)?.address;

  // Needs a non-loopback IPv4 address on this computer; the bound-address test above always runs.
  it.skipIf(!external)("refuses a connection made to this computer's network address", async () => {
    const { service } = await setup();
    const port = await freePort();
    await service.start({ name: "docs", serverUrl: SERVER_URL, callbackPort: port });
    const attempt = (host: string) =>
      new Promise<string>((resolve) => {
        const socket = connect({ host, port, timeout: 2000 });
        socket.once("connect", () => {
          socket.destroy();
          resolve("connected");
        });
        socket.once("timeout", () => {
          socket.destroy();
          resolve("timeout");
        });
        socket.once("error", (error: NodeJS.ErrnoException) => resolve(error.code ?? "error"));
      });
    expect(await attempt("127.0.0.1")).toBe("connected");
    // A listener bound wider would answer here. A host firewall may drop the packet instead of
    // refusing it, so a timeout counts as unreachable too; only a connection is a failure.
    expect(["ECONNREFUSED", "timeout"]).toContain(await attempt(external!));
  });
});

describe("a client kept while sign-in is open", () => {
  const client = { clientId: "typed-client", clientSecret: SECRET };

  it("starts again with the kept client and needs nothing typed", async () => {
    const { service, opened, calls } = await setup();
    await service.start({ name: "docs", serverUrl: SERVER_URL, client });
    expect(await service.hasClient("docs")).toBe(true);
    expect(await service.start({ name: "docs", serverUrl: SERVER_URL, reuseClient: true })).toEqual(
      { state: "pending" },
    );
    expect(new URL(opened[1]!).searchParams.get("client_id")).toBe("typed-client");
    expect((await finish(opened)).status).toBe(200);
    const token = calls.find((call) => call.url.endsWith("/token"))!;
    expect(new URLSearchParams(token.body).get("client_secret")).toBe(SECRET);
    // No client was registered: the typed one was used both times.
    expect(calls.some((call) => call.url.endsWith("/register"))).toBe(false);
  });

  it("keeps it after a failed attempt so a retry needs nothing typed", async () => {
    const { service } = await setup();
    const { port } = await listening();
    expect(
      await service.start({ name: "docs", serverUrl: SERVER_URL, client, callbackPort: port }),
    ).toMatchObject({ state: "failed", code: "MCP_OAUTH_PORT_BUSY" });
    expect(await service.hasClient("docs")).toBe(true);
  });

  it("moves into the token record on success and then reuses it from there", async () => {
    const { service, store, opened } = await setup();
    await service.start({ name: "docs", serverUrl: SERVER_URL, client });
    await finish(opened);
    expect(await store.get("docs")).toMatchObject({
      clientId: "typed-client",
      clientSecret: SECRET,
    });
    expect(await service.hasClient("docs", SERVER_URL)).toBe(true);
    expect(await service.hasClient("docs", "https://other.example.com/mcp")).toBe(false);
    // The in-memory copy was dropped on success: with the token record gone, nothing is kept.
    await store.delete("docs");
    expect(await service.hasClient("docs")).toBe(false);
    await store.set("docs", {
      serverUrl: SERVER_URL,
      tokenEndpoint: "https://mcp.example.com/token",
      clientId: "typed-client",
      clientSecret: SECRET,
      accessToken: "a",
    });
    await service.start({ name: "docs", serverUrl: SERVER_URL, reuseClient: true });
    expect(new URL(opened.at(-1)!).searchParams.get("client_id")).toBe("typed-client");
  });

  it("is dropped by a disconnect, so reuse then asks for a client", async () => {
    const { service } = await setup();
    await service.start({ name: "docs", serverUrl: SERVER_URL, client });
    await service.disconnect("docs");
    expect(await service.hasClient("docs")).toBe(false);
    expect(await service.start({ name: "docs", serverUrl: SERVER_URL, reuseClient: true })).toEqual(
      { state: "failed", code: "MCP_OAUTH_CLIENT_REQUIRED" },
    );
  });

  it("is dropped when the saved entry goes away", async () => {
    const { service } = await setup();
    await service.start({ name: "docs", serverUrl: SERVER_URL, client });
    await service.reconcile({});
    expect(await service.hasClient("docs")).toBe(false);
  });

  it("never shows the secret in a status, an error, the browser address or any output", async () => {
    const written: string[] = [];
    const capture = (...args: unknown[]) => void written.push(args.map(String).join(" "));
    for (const method of ["log", "info", "warn", "error", "debug"] as const)
      vi.spyOn(console, method).mockImplementation(capture);
    vi.spyOn(process.stdout, "write").mockImplementation((chunk) => (capture(chunk), true));
    vi.spyOn(process.stderr, "write").mockImplementation((chunk) => (capture(chunk), true));
    const { service, opened } = await setup();
    const started = await service.start({ name: "docs", serverUrl: SERVER_URL, client });
    expect(JSON.stringify(started)).not.toContain(SECRET);
    expect(JSON.stringify(await service.status("docs"))).not.toContain(SECRET);
    expect(opened.join("\n")).not.toContain(SECRET);
    await service.disconnect("docs");
    const refused = await service.start({ name: "docs", serverUrl: SERVER_URL, reuseClient: true });
    expect(JSON.stringify(refused)).not.toContain(SECRET);
    expect(written.join(" | ")).not.toContain(SECRET);
  });

  it("does not reuse a token record kept for another server", async () => {
    const { service, store } = await setup();
    await store.set("docs", {
      serverUrl: "https://elsewhere.example.com/mcp",
      tokenEndpoint: "https://elsewhere.example.com/token",
      clientId: "other",
      clientSecret: "other-secret",
      accessToken: "a",
    });
    expect(await service.start({ name: "docs", serverUrl: SERVER_URL, reuseClient: true })).toEqual(
      { state: "failed", code: "MCP_OAUTH_CLIENT_REQUIRED" },
    );
  });
});
