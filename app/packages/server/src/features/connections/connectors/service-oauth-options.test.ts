import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:net";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { McpServerRegistry } from "@getpaseo/protocol/mcp-registry";
import { McpOauthService, McpOauthStore, type GuardedFetch } from "../../mcp/mcp-oauth/index.js";
import { applyMcpRegistryWrite } from "../../mcp/mcp-servers/index.js";
import { findConnector } from "./catalog.js";
import { ConnectorsService, managedServerName } from "./service.js";
import { ConnectorAccountStore } from "./store.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

// The real OAuth service and stores, with only the network and the browser faked.
const ID = "gmail";
const NAME = managedServerName(ID);
const ORIGIN = "https://gmailmcp.googleapis.com";
const SECRET = "client-secret-value-9f3";

const dirs: string[] = [];
const holders: Server[] = [];
const oauths: McpOauthService[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  for (const oauth of oauths.splice(0)) oauth.dispose();
  await Promise.all(
    holders
      .splice(0)
      .map((server) => new Promise<void>((resolve) => server.close(() => resolve()))),
  );
  for (const dir of dirs.splice(0)) await removeTempDir(dir);
});

const fetchFake: GuardedFetch = async (url) => {
  const ok = (body: unknown) => ({ status: 200, headers: {}, body: JSON.stringify(body) });
  if (url.includes("oauth-protected-resource")) return { status: 404, headers: {}, body: "" };
  if (url.includes("oauth-authorization-server"))
    return ok({
      issuer: ORIGIN,
      authorization_endpoint: `${ORIGIN}/authorize`,
      token_endpoint: `${ORIGIN}/token`,
      code_challenge_methods_supported: ["S256"],
    });
  if (url.endsWith("/token")) return ok({ access_token: "access-1", refresh_token: "refresh-1" });
  return { status: 404, headers: {}, body: "" };
};

async function fixture() {
  const dir = await createTempDir("amble-connector-oauth-", { cleanup: "manual" });
  dirs.push(dir);
  const accountsFile = path.join(dir, "connectors", "accounts.json");
  const tokens = new McpOauthStore(path.join(dir, "tokens.json"));
  const opened: string[] = [];
  const oauth = new McpOauthService({
    store: tokens,
    fetch: fetchFake,
    openUrl: async (url) => void opened.push(url),
  });
  oauths.push(oauth);
  const registry: McpServerRegistry = {};
  const service = new ConnectorsService({
    accounts: new ConnectorAccountStore(accountsFile),
    oauth,
    registry: {
      read: () => registry,
      write: (write) => {
        const result = applyMcpRegistryWrite({ current: registry, write });
        if (result.ok) {
          for (const name of Object.keys(write.servers ?? {}))
            registry[name] = write.servers![name]!;
          for (const name of write.removeServers ?? []) delete registry[name];
        }
        return result;
      },
    },
    now: () => 1_000,
  });
  const accountsText = () => readFile(accountsFile, "utf8").catch(() => "");
  return { service, oauth, tokens, opened, accountsText };
}

async function busyPort(): Promise<number> {
  const server = createServer();
  holders.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return (server.address() as { port: number }).port;
}

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

const typed = { connectorId: ID, clientId: "typed-client", clientSecret: SECRET } as const;
const clientIdOf = (url: string) => new URL(url).searchParams.get("client_id");

describe("a fixed return port and a kept client, through the connector service", () => {
  test("the return address and the client ID are kept; the secret is not in the summary or the file", async () => {
    const f = await fixture();
    const port = await freePort();
    const result = await f.service.connect({ ...typed, callbackPort: port });
    expect(result.ok).toBe(true);
    expect(result.account).toMatchObject({
      state: "pending",
      clientId: "typed-client",
      callbackPort: port,
      clientReusable: true,
    });
    expect(new URL(new URL(f.opened[0]!).searchParams.get("redirect_uri")!).port).toBe(
      String(port),
    );
    expect(JSON.stringify(result)).not.toContain(SECRET);
    expect(await f.accountsText()).toContain("typed-client");
    expect(await f.accountsText()).not.toContain(SECRET);
  });

  test("sign-in can start again from the kept client alone", async () => {
    const f = await fixture();
    await f.service.connect(typed);
    const again = await f.service.connect({ connectorId: ID, reuseClient: true });
    expect(again.ok).toBe(true);
    expect(clientIdOf(f.opened[1]!)).toBe("typed-client");
    expect(again.account.clientId).toBe("typed-client");
  });

  test("reuse with nothing kept asks for a client instead of starting", async () => {
    const f = await fixture();
    await expect(f.service.connect({ connectorId: ID, reuseClient: true })).rejects.toMatchObject({
      code: "CONNECTOR_OAUTH_CLIENT_REQUIRED",
    });
    expect(f.opened).toEqual([]);
  });

  test("a busy port fails with its own code, keeps the client for the retry, and never moves", async () => {
    const f = await fixture();
    const result = await f.service.connect({ ...typed, callbackPort: await busyPort() });
    expect(result.ok).toBe(false);
    expect(result.diagnostic).toBe("MCP_OAUTH_PORT_BUSY");
    expect(result.account).toMatchObject({ state: "failed", clientId: "typed-client" });
    expect(f.opened).toEqual([]);
    // Retry on a free port without retyping anything.
    const port = await freePort();
    const retry = await f.service.connect({
      connectorId: ID,
      reuseClient: true,
      callbackPort: port,
    });
    expect(retry.ok).toBe(true);
    expect(new URL(new URL(f.opened[0]!).searchParams.get("redirect_uri")!).port).toBe(
      String(port),
    );
  });

  test("Cancel sign-in (a disconnect) drops the client ID, the port and the kept secret", async () => {
    const f = await fixture();
    await f.service.connect({ ...typed, callbackPort: await freePort() });
    const cancelled = await f.service.disconnect(ID);
    expect(cancelled.account.clientId).toBeUndefined();
    expect(cancelled.account.callbackPort).toBeUndefined();
    expect(cancelled.account.clientReusable ?? false).toBe(false);
    expect(await f.accountsText()).not.toContain("typed-client");
    expect(await f.oauth.hasClient(NAME)).toBe(false);
    await expect(f.service.connect({ connectorId: ID, reuseClient: true })).rejects.toMatchObject({
      code: "CONNECTOR_OAUTH_CLIENT_REQUIRED",
    });
    const rows = await f.service.catalog();
    expect(rows.find((row) => row.definition.id === ID)?.account.clientId).toBeUndefined();
  });

  test("Remove drops the record and the kept client", async () => {
    const f = await fixture();
    await f.service.connect({ ...typed, callbackPort: await freePort() });
    const removed = await f.service.delete(ID);
    expect(removed.account.clientId).toBeUndefined();
    expect(await f.accountsText()).not.toContain("typed-client");
    expect(await f.oauth.hasClient(NAME)).toBe(false);
  });

  test("a token record kept for another server does not make the client reusable", async () => {
    const f = await fixture();
    await f.service.connect(typed);
    await f.oauth.disconnect(NAME);
    await f.tokens.set(NAME, {
      serverUrl: "https://elsewhere.example.com/mcp",
      tokenEndpoint: "https://elsewhere.example.com/token",
      clientId: "other-client",
      clientSecret: "other-secret",
      accessToken: "a",
    });
    const account = (await f.service.catalog()).find((row) => row.definition.id === ID)!.account;
    expect(account.clientReusable).toBe(false);
  });

  test("the secret reaches no summary, no account file and no output", async () => {
    const written: string[] = [];
    const capture = (...args: unknown[]) => void written.push(args.map(String).join(" "));
    for (const method of ["log", "info", "warn", "error", "debug"] as const)
      vi.spyOn(console, method).mockImplementation(capture);
    vi.spyOn(process.stdout, "write").mockImplementation((chunk) => (capture(chunk), true));
    vi.spyOn(process.stderr, "write").mockImplementation((chunk) => (capture(chunk), true));
    const f = await fixture();
    const seen: unknown[] = [];
    seen.push(await f.service.connect({ ...typed, callbackPort: await busyPort() }));
    seen.push(await f.service.connect({ connectorId: ID, reuseClient: true }));
    seen.push(await f.service.catalog());
    seen.push(await f.service.test(ID).catch(String));
    seen.push(await f.oauth.status(NAME));
    seen.push(f.opened);
    seen.push(await f.service.disconnect(ID));
    seen.push(await f.accountsText());
    expect(JSON.stringify(seen)).not.toContain(SECRET);
    expect(written.join(" | ")).not.toContain(SECRET);
  });

  test("the catalogue publishes the new hints and they validate", () => {
    expect(findConnector(ID)).toMatchObject({
      featuredRank: 1,
      consoleUrl: "https://console.cloud.google.com/apis/credentials",
    });
  });
});
