import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import type { McpServerRegistry } from "@getpaseo/protocol/mcp-registry";
import type { McpOauthStatus } from "../../mcp/mcp-oauth/index.js";
import { applyMcpRegistryWrite } from "../../mcp/mcp-servers/index.js";
import { ConnectorAccountStore } from "./store.js";
import { CONNECTORS, findConnector } from "./catalog.js";
import { HIDDEN_CONNECTORS } from "./catalog-hidden.js";
import { ConnectorsError, ConnectorsService, managedServerName } from "./service.js";

const dirs: string[] = [];

async function fixture(options: { fetchOk?: boolean } = {}) {
  const dir = await mkdtemp(path.join(tmpdir(), "amble-connectors-"));
  dirs.push(dir);
  const registry: McpServerRegistry = {};
  const writes: string[] = [];
  const store = new ConnectorAccountStore(path.join(dir, "connectors", "accounts.json"));
  const starts: { name: string; serverUrl: string; scope?: string; clientId?: string }[] = [];
  const disconnected: string[] = [];
  let state: McpOauthStatus = { state: "pending" };
  let refreshed = 0;
  const storesClient = new Map<string, { clientId: string; clientSecret?: string }>();
  const oauth = {
    async start(input: {
      name: string;
      serverUrl: string;
      scope?: string;
      client?: { clientId: string; clientSecret?: string };
    }) {
      starts.push({
        name: input.name,
        serverUrl: input.serverUrl,
        ...(input.scope ? { scope: input.scope } : {}),
        ...(input.client ? { clientId: input.client.clientId } : {}),
      });
      if (input.client) storesClient.set(input.name, { ...input.client });
      state = { state: "pending" };
      return state;
    },
    async storedClient(name: string) {
      const client = storesClient.get(name);
      return client ? { ...client } : null;
    },
    async status() {
      return state;
    },
    async disconnect(name: string) {
      disconnected.push(name);
      state = { state: "disconnected" };
    },
    async authorizationHeader() {
      refreshed += 1;
      return state.state === "connected" ? "Bearer access-token" : null;
    },
  };
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const service = new ConnectorsService({
    accounts: store,
    oauth,
    registry: {
      read: () => registry,
      write: (write) => {
        const result = applyMcpRegistryWrite({ current: registry, write });
        if (result.ok) {
          for (const name of Object.keys(write.servers ?? {}))
            registry[name] = write.servers![name]!;
          for (const name of write.removeServers ?? []) delete registry[name];
          writes.push(JSON.stringify(write));
        }
        return result;
      },
    },
    fetch: async (url, init) => {
      calls.push({ url, headers: init.headers });
      return { ok: options.fetchOk ?? true, status: options.fetchOk === false ? 401 : 200 };
    },
    now: () => 1_000,
  });
  return {
    dir,
    registry,
    store,
    service,
    starts,
    disconnected,
    calls,
    writes,
    setOauthState: (next: McpOauthStatus) => {
      state = next;
    },
    refreshedCount: () => refreshed,
  };
}

afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

describe("OAuth onboarding goes through the existing registry and host sign-in", () => {
  test("connect saves an ordinary MCP entry and reports pending, not ready", async () => {
    const f = await fixture();
    const result = await f.service.connect({ connectorId: "notion" });
    expect(result.ok).toBe(true);
    expect(result.account.state).toBe("pending");
    expect(result.account.verified).toBe(false);
    expect(f.registry[managedServerName("notion")]).toMatchObject({
      type: "http",
      url: "https://mcp.notion.com/mcp",
    });
    expect(f.starts).toEqual([
      { name: managedServerName("notion"), serverUrl: "https://mcp.notion.com/mcp" },
    ]);
  });

  test("a host that cannot sign in fails closed without writing a server", async () => {
    const f = await fixture();
    const noOauth = new ConnectorsService({
      accounts: f.store,
      registry: { read: () => f.registry, write: () => ({ ok: true, snapshot: { servers: [] } }) },
    });
    await expect(noOauth.connect({ connectorId: "notion" })).rejects.toMatchObject({
      code: "CONNECTOR_OAUTH_UNAVAILABLE",
    });
    expect(f.registry).toEqual({});
  });

  test("a vendor that requires the Owner's own OAuth client refuses without one", async () => {
    const f = await fixture();
    await expect(f.service.connect({ connectorId: "google-drive" })).rejects.toMatchObject({
      code: "CONNECTOR_OAUTH_CLIENT_REQUIRED",
    });
    const withClient = await f.service.connect({
      connectorId: "google-drive",
      clientId: "client-id",
      clientSecret: "client-secret",
    });
    expect(withClient.ok).toBe(true);
    expect(f.starts[0]?.clientId).toBe("client-id");
    expect(JSON.stringify(withClient)).not.toContain("client-secret");
  });

  test("GitHub registers no client, so its sign-in needs the Owner's own OAuth app", async () => {
    const f = await fixture();
    await expect(f.service.connect({ connectorId: "github" })).rejects.toMatchObject({
      code: "CONNECTOR_OAUTH_CLIENT_REQUIRED",
    });
    expect(f.registry).toEqual({});
  });

  test("a saved server at an app's former address can be replaced", async () => {
    const f = await fixture();
    f.registry[managedServerName("mem0")] = { type: "http", url: "https://mcp.mem0.ai/mcp" };
    await f.service.connect({ connectorId: "mem0" });
    expect(f.registry[managedServerName("mem0")]).toMatchObject({
      url: "https://mcp.mem0.ai/mcp/",
    });
  });

  test("disconnect removes a managed server saved at an app's former address", async () => {
    const f = await fixture();
    await f.service.connect({ connectorId: "mem0" });
    f.registry[managedServerName("mem0")] = { type: "http", url: "https://mcp.mem0.ai/mcp" };
    await f.service.disconnect("mem0");
    expect(f.registry[managedServerName("mem0")]).toBeUndefined();
  });

  test("test and refresh report a completed sign-in only when the host has a token", async () => {
    const f = await fixture();
    await f.service.connect({ connectorId: "notion" });
    const pending = await f.service.test("notion");
    expect(pending.ok).toBe(false);
    expect(pending.account.verified).toBe(false);

    f.setOauthState({ state: "connected", expiresAt: 9_999 });
    const connected = await f.service.test("notion");
    expect(connected.ok).toBe(true);
    expect(connected.account).toMatchObject({ state: "connected", verified: true });

    const refreshed = await f.service.refresh("notion");
    expect(refreshed.ok).toBe(true);
    expect(f.refreshedCount()).toBe(1);
  });

  test("disconnect deletes the token, removes the managed server and keeps no account", async () => {
    const f = await fixture();
    await f.service.connect({ connectorId: "notion" });
    f.setOauthState({ state: "connected" });
    const result = await f.service.disconnect("notion");
    expect(f.disconnected).toEqual([managedServerName("notion")]);
    expect(f.registry[managedServerName("notion")]).toBeUndefined();
    expect(result.account.state).toBe("not-connected");
    expect(result.account.verified).toBe(false);
  });

  test("disconnect keeps an entry the Owner has since edited to another address", async () => {
    const f = await fixture();
    await f.service.connect({ connectorId: "notion" });
    f.registry[managedServerName("notion")] = {
      type: "http",
      url: "https://example.com/owner-edited",
    };
    await f.service.disconnect("notion");
    expect(f.registry[managedServerName("notion")]).toEqual({
      type: "http",
      url: "https://example.com/owner-edited",
    });
  });

  test("a same-named server this feature did not create is never overwritten", async () => {
    const f = await fixture();
    f.registry[managedServerName("notion")] = {
      type: "http",
      url: "https://example.com/other",
    };
    await expect(f.service.connect({ connectorId: "notion" })).rejects.toBeInstanceOf(
      ConnectorsError,
    );
    expect(f.registry[managedServerName("notion")]).toEqual({
      type: "http",
      url: "https://example.com/other",
    });
  });
});

describe("API-key onboarding keeps the key write-only on the host", () => {
  test("connect stores the key and a Bearer header but never returns either", async () => {
    const f = await fixture();
    const result = await f.service.connect({ connectorId: "github", key: "ghp_secret_value" });
    expect(result.account).toMatchObject({ state: "connected", keySaved: true, verified: false });
    expect(JSON.stringify(result)).not.toContain("ghp_secret_value");
    expect(f.registry[managedServerName("github")]).toMatchObject({
      type: "http",
      url: "https://api.githubcopilot.com/mcp/",
      headers: { Authorization: "Bearer ghp_secret_value" },
    });
    const onDisk = await readFile(path.join(f.dir, "connectors", "accounts.json"), "utf8");
    expect(onDisk).toContain("ghp_secret_value");
    const rows = await f.service.catalog();
    expect(JSON.stringify(rows)).not.toContain("ghp_secret_value");
  });

  test("test uses the documented endpoint and the key only as a header", async () => {
    const f = await fixture();
    await f.service.connect({ connectorId: "github", key: "ghp_secret_value" });
    const result = await f.service.test("github");
    expect(result).toMatchObject({ ok: true });
    expect(f.calls).toEqual([
      {
        url: "https://api.github.com/user",
        headers: { Authorization: "Bearer ghp_secret_value" },
      },
    ]);
    expect(f.calls[0]?.url).not.toContain("ghp_secret_value");
  });

  test("a failed documented test reports the account as failed, not connected", async () => {
    const f = await fixture({ fetchOk: false });
    await f.service.connect({ connectorId: "github", key: "ghp_secret_value" });
    const result = await f.service.test("github");
    expect(result).toMatchObject({
      ok: false,
      diagnostic: "CONNECTOR_TEST_FAILED",
      account: { state: "failed", verified: false, keySaved: true },
    });
  });

  test("a key vendor without a documented test endpoint says the test was not performed", async () => {
    const f = await fixture();
    await f.service.connect({ connectorId: "notion", key: "ntn_secret" });
    const result = await f.service.test("notion");
    expect(result.ok).toBe(true);
    expect(result.diagnostic).toBe("CONNECTOR_TEST_UNSUPPORTED");
    expect(result.account.verified).toBe(false);
    expect(f.calls).toEqual([]);
  });

  test("disconnect and delete remove the key and the registry entry", async () => {
    const f = await fixture();
    await f.service.connect({ connectorId: "github", key: "ghp_secret_value" });
    await f.service.disconnect("github");
    expect(f.registry[managedServerName("github")]).toBeUndefined();
    const afterDisconnect = await f.service.catalog();
    const github = afterDisconnect.find((row) => row.definition.id === "github");
    expect(github?.account.keySaved).toBe(false);
    expect(JSON.stringify(afterDisconnect)).not.toContain("ghp_secret_value");

    await f.service.connect({ connectorId: "github", key: "ghp_second_value" });
    await f.service.delete("github");
    expect(f.registry[managedServerName("github")]).toBeUndefined();
    expect(await f.store.get("github")).toBeNull();
  });

  test("a key connector that documents no key auth refuses the key", async () => {
    const f = await fixture();
    await expect(f.service.connect({ connectorId: "jira", key: "some-key" })).rejects.toMatchObject(
      { code: "CONNECTOR_AUTH_UNSUPPORTED" },
    );
  });

  test("an empty key is refused before any registry write", async () => {
    const f = await fixture();
    await expect(f.service.connect({ connectorId: "github", key: "   " })).rejects.toMatchObject({
      code: "CONNECTOR_KEY_REQUIRED",
    });
    expect(f.writes).toEqual([]);
  });
});

describe("read-only access asks the vendor's own server for less", () => {
  test("Linear uses its documented read-only endpoint and saves that mode", async () => {
    const f = await fixture();
    const result = await f.service.connect({ connectorId: "linear", access: "read-only" });
    expect(result.account).toMatchObject({ state: "pending", access: "read-only" });
    expect(f.registry[managedServerName("linear")]).toMatchObject({
      type: "http",
      url: "https://mcp.linear.app/mcp/readonly",
    });
    expect(f.starts).toEqual([
      { name: managedServerName("linear"), serverUrl: "https://mcp.linear.app/mcp/readonly" },
    ]);
  });

  test("GitHub with a key uses its documented read-only endpoint", async () => {
    const f = await fixture();
    const result = await f.service.connect({
      connectorId: "github",
      key: "ghp_secret_value",
      access: "read-only",
    });
    expect(result.account).toMatchObject({ state: "connected", access: "read-only" });
    expect(f.registry[managedServerName("github")]).toMatchObject({
      type: "http",
      url: "https://api.githubcopilot.com/mcp/readonly",
      headers: { Authorization: "Bearer ghp_secret_value" },
    });
  });

  test("a scoped Google connector requests only its read-only scope", async () => {
    const f = await fixture();
    const result = await f.service.connect({
      connectorId: "google-drive",
      clientId: "client-id",
      clientSecret: "client-secret",
      access: "read-only",
    });
    expect(result.account).toMatchObject({ state: "pending", access: "read-only" });
    expect(f.starts).toEqual([
      {
        name: managedServerName("google-drive"),
        serverUrl: "https://drivemcp.googleapis.com/mcp/v1",
        scope: "https://www.googleapis.com/auth/drive.readonly",
        clientId: "client-id",
      },
    ]);
  });

  test("a connector without a documented read-only mode refuses the request before writing", async () => {
    const f = await fixture();
    await expect(
      f.service.connect({ connectorId: "notion", access: "read-only" }),
    ).rejects.toMatchObject({ code: "CONNECTOR_READ_ONLY_UNSUPPORTED" });
    expect(f.registry).toEqual({});
    expect(f.starts).toEqual([]);
    expect(f.writes).toEqual([]);
  });

  test("the catalogue advertises which apps accept read-only access", async () => {
    const f = await fixture();
    const rows = await f.service.catalog();
    const modes = (id: string) =>
      rows.find((row) => row.definition.id === id)?.definition.accessModes;
    expect(modes("linear")).toEqual(["read-only", "read-write"]);
    expect(modes("github")).toEqual(["read-only", "read-write"]);
    expect(modes("gmail")).toEqual(["read-only", "read-write"]);
    expect(modes("notion")).toEqual(["read-write"]);
  });

  test("changing access replaces this feature's own managed entry", async () => {
    const f = await fixture();
    await f.service.connect({ connectorId: "linear" });
    expect(f.registry[managedServerName("linear")]).toMatchObject({
      url: "https://mcp.linear.app/mcp",
    });
    const result = await f.service.connect({ connectorId: "linear", access: "read-only" });
    expect(result.account.access).toBe("read-only");
    expect(f.registry[managedServerName("linear")]).toMatchObject({
      url: "https://mcp.linear.app/mcp/readonly",
    });
  });

  test("changing a key connection's access reuses the host-held key", async () => {
    const f = await fixture();
    await f.service.connect({ connectorId: "github", key: "ghp_secret_value" });
    const result = await f.service.connect({ connectorId: "github", access: "read-only" });
    expect(result.account).toMatchObject({ state: "connected", access: "read-only" });
    expect(JSON.stringify(result)).not.toContain("ghp_secret_value");
    expect(f.registry[managedServerName("github")]).toMatchObject({
      url: "https://api.githubcopilot.com/mcp/readonly",
      headers: { Authorization: "Bearer ghp_secret_value" },
    });
  });

  test("changing an OAuth connection's access reuses the saved OAuth client", async () => {
    const f = await fixture();
    await f.service.connect({
      connectorId: "google-drive",
      clientId: "client-id",
      clientSecret: "client-secret",
    });
    const result = await f.service.connect({ connectorId: "google-drive", access: "read-only" });
    expect(result.account).toMatchObject({ state: "pending", access: "read-only" });
    expect(f.starts).toEqual([
      {
        name: managedServerName("google-drive"),
        serverUrl: "https://drivemcp.googleapis.com/mcp/v1",
        scope:
          "https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/drive.file",
        clientId: "client-id",
      },
      {
        name: managedServerName("google-drive"),
        serverUrl: "https://drivemcp.googleapis.com/mcp/v1",
        scope: "https://www.googleapis.com/auth/drive.readonly",
        clientId: "client-id",
      },
    ]);
    expect(JSON.stringify(result)).not.toContain("client-secret");
  });
});

describe("unknown and unavailable entries", () => {
  test("an unknown connector is a stable refusal", async () => {
    const f = await fixture();
    await expect(f.service.connect({ connectorId: "not-a-real-app" })).rejects.toMatchObject({
      code: "CONNECTOR_UNKNOWN",
    });
  });
});

describe("apps left off the list for the time being (owner decision 2026-11-29)", () => {
  const ids = async (f: Awaited<ReturnType<typeof fixture>>) =>
    (await f.service.catalog()).map((row) => row.definition.id);

  /** A connection saved by a release that still listed the app. */
  async function saved(
    f: Awaited<ReturnType<typeof fixture>>,
    connectorId: string,
    authKind: "oauth2" | "api-key",
  ) {
    const definition = findConnector(connectorId)!;
    if (definition.endpoint.kind !== "mcp") throw new Error("not an MCP entry");
    const name = managedServerName(connectorId);
    f.registry[name] = {
      type: "http",
      url: definition.endpoint.url,
      ...(authKind === "api-key" ? { headers: { Authorization: "Bearer saved-key" } } : {}),
    };
    await f.store.set({
      connectorId,
      authKind,
      state: "connected",
      connectedAt: 1,
      verified: false,
      managedServerName: name,
      ...(authKind === "api-key" ? { key: "saved-key" } : {}),
    });
  }

  test("a hidden app is not listed and takes no new connection", async () => {
    const f = await fixture();
    const listed = await ids(f);
    expect(listed).toHaveLength(CONNECTORS.length - Object.keys(HIDDEN_CONNECTORS).length);
    for (const id of Object.keys(HIDDEN_CONNECTORS)) expect(listed).not.toContain(id);

    await expect(f.service.connect({ connectorId: "figma" })).rejects.toMatchObject({
      code: "CONNECTOR_UNAVAILABLE",
    });
    await expect(
      f.service.connect({ connectorId: "hygraph", key: "new-key" }),
    ).rejects.toMatchObject({ code: "CONNECTOR_UNAVAILABLE" });
    expect(f.writes).toEqual([]);
    expect(f.starts).toEqual([]);
    expect(await f.store.all()).toEqual({});
  });

  test("a saved sign-in stays listed, usable and able to sign in again", async () => {
    const f = await fixture();
    await saved(f, "figma", "oauth2");
    f.setOauthState({ state: "connected" });
    expect(await ids(f)).toContain("figma");
    expect((await f.service.test("figma")).ok).toBe(true);
    expect((await f.service.refresh("figma")).ok).toBe(true);

    f.setOauthState({ state: "needs-sign-in" });
    await f.service.connect({ connectorId: "figma" });
    expect(f.starts).toHaveLength(1);
  });

  test("disconnecting a saved hidden app removes its server and takes it off the list", async () => {
    const f = await fixture();
    await saved(f, "figma", "oauth2");
    await f.service.disconnect("figma");
    expect(f.registry[managedServerName("figma")]).toBeUndefined();
    expect(await ids(f)).not.toContain("figma");
    await expect(f.service.connect({ connectorId: "figma" })).rejects.toMatchObject({
      code: "CONNECTOR_UNAVAILABLE",
    });
  });

  test("a saved key for a hidden app can be replaced, then removed", async () => {
    const f = await fixture();
    await saved(f, "hygraph", "api-key");
    expect(await ids(f)).toContain("hygraph");
    await f.service.connect({ connectorId: "hygraph", key: "replacement-key" });
    expect(f.registry[managedServerName("hygraph")]).toMatchObject({
      headers: { Authorization: "Bearer replacement-key" },
    });
    await f.service.delete("hygraph");
    expect(f.registry[managedServerName("hygraph")]).toBeUndefined();
    expect(await f.store.get("hygraph")).toBeNull();
    expect(await ids(f)).not.toContain("hygraph");
  });

  test("a saved entry the Owner removed under Tools can still be removed here", async () => {
    const f = await fixture();
    await saved(f, "slack", "oauth2");
    delete f.registry[managedServerName("slack")];
    expect(await ids(f)).toContain("slack");
    await f.service.delete("slack");
    expect(await ids(f)).not.toContain("slack");
  });
});
