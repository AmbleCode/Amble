import { readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  assertPublicHttpsUrl,
  createPinnedLookup,
  isBlockedAddress,
  type GuardedFetch,
} from "./network.js";
import { discoverAuthorizationServer, refreshRecord } from "./oauth.js";
import { createPkce } from "./pkce.js";
import { McpOauthService } from "./service.js";
import { McpOauthStore, McpOauthStoreError } from "./store.js";
import { createTempDir } from "../../../test-utils/temp-dir.js";

describe("network policy", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "169.254.169.254",
    "168.63.129.16",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "::1",
    "::",
    "fe80::1",
    "fd00::1",
    "::ffff:127.0.0.1",
    "::ffff:10.0.0.1",
    "::127.0.0.1",
    "::7f00:1",
    "64:ff9b::7f00:1",
    "not-an-ip",
  ])("blocks %s", (address) => expect(isBlockedAddress(address)).toBe(true));

  it.each(["8.8.8.8", "93.184.216.34", "172.32.0.1", "2606:4700:4700::1111"])(
    "allows public %s",
    (address) => expect(isBlockedAddress(address)).toBe(false),
  );

  it.each([
    "http://example.com/mcp",
    "https://user:pass@example.com/mcp",
    "https://localhost/mcp",
    "https://foo.localhost/mcp",
    "https://printer.local/mcp",
    "https://127.0.0.1/mcp",
    "https://[::1]/mcp",
    "https://[::127.0.0.1]/mcp",
    "https://[fe80::1%25eth0]/mcp",
    "https://169.254.169.254/latest",
    "ftp://example.com",
    "nonsense",
  ])("refuses %s", (url) =>
    expect(() => assertPublicHttpsUrl(url)).toThrow("MCP_OAUTH_URL_REFUSED"),
  );

  it("accepts a public https URL", () => {
    expect(assertPublicHttpsUrl("https://mcp.example.com/v1").hostname).toBe("mcp.example.com");
  });
});

describe("pinned lookup", () => {
  const publicAnswer = { address: "93.184.216.34", family: 4 };

  const run = (
    lookup: ReturnType<typeof createPinnedLookup>,
    options: { all: boolean },
  ): Promise<string | { address: string; family: number }[]> =>
    new Promise((resolve, reject) => {
      lookup("example.com", options, (error, address) => {
        if (error) reject(error);
        else resolve(address);
      });
    });

  it("answers with an array when Node asks for every address", async () => {
    const lookup = createPinnedLookup((_host, callback) => callback(null, [publicAnswer]));
    // Node 20+ sets autoSelectFamily, which asks with `all: true`; a bare string fails there.
    await expect(run(lookup, { all: true })).resolves.toEqual([publicAnswer]);
  });

  it("answers with one address when only one is requested", async () => {
    const lookup = createPinnedLookup((_host, callback) => callback(null, [publicAnswer]));
    await expect(run(lookup, { all: false })).resolves.toBe(publicAnswer.address);
  });

  it("refuses when any answer is private", async () => {
    const lookup = createPinnedLookup((_host, callback) =>
      callback(null, [publicAnswer, { address: "127.0.0.1", family: 4 }]),
    );
    await expect(run(lookup, { all: true })).rejects.toThrow("MCP_OAUTH_ADDRESS_REFUSED");
  });
});

describe("issuer and resource validation", () => {
  it("refuses authorization metadata whose issuer is not the metadata URL", async () => {
    const fetch: GuardedFetch = async (url) => {
      if (url.includes("oauth-authorization-server"))
        return {
          status: 200,
          headers: {},
          body: JSON.stringify({
            issuer: "https://other.example.com",
            authorization_endpoint: "https://a.example.com/authorize",
            token_endpoint: "https://a.example.com/token",
          }),
        };
      return { status: 404, headers: {}, body: "" };
    };
    await expect(discoverAuthorizationServer("https://a.example.com", fetch)).rejects.toThrow(
      "MCP_OAUTH_DISCOVERY_FAILED",
    );
  });

  it("ignores protected-resource metadata that names a different resource", async () => {
    const fetched: string[] = [];
    const fetch: GuardedFetch = async (url) => {
      fetched.push(url);
      if (url.includes("oauth-protected-resource"))
        return {
          status: 200,
          headers: {},
          body: JSON.stringify({
            resource: "https://victim.example.com/mcp",
            authorization_servers: ["https://other.example.com"],
          }),
        };
      if (url.includes("oauth-authorization-server"))
        return {
          status: 200,
          headers: {},
          body: JSON.stringify({
            issuer: "https://a.example.com",
            authorization_endpoint: "https://a.example.com/authorize",
            token_endpoint: "https://a.example.com/token",
          }),
        };
      return { status: 404, headers: {}, body: "" };
    };
    const metadata = await discoverAuthorizationServer("https://a.example.com/mcp", fetch);
    expect(metadata.issuer).toBe("https://a.example.com");
    expect(fetched.some((url) => new URL(url).hostname === "other.example.com")).toBe(false);
  });
});

describe("pkce", () => {
  it("produces an S256 challenge of the verifier", async () => {
    const { createHash } = await import("node:crypto");
    const { verifier, challenge } = createPkce();
    expect(verifier.length).toBeGreaterThanOrEqual(43);
    expect(challenge).toBe(createHash("sha256").update(verifier).digest("base64url"));
  });
});

async function tempStore() {
  const dir = await createTempDir("mcp-oauth-", { cleanup: "manual" });
  const file = path.join(dir, "tokens.json");
  return { file, store: new McpOauthStore(file) };
}

const record = {
  serverUrl: "https://mcp.example.com/v1",
  tokenEndpoint: "https://auth.example.com/token",
  clientId: "client",
  accessToken: "secret-access",
  refreshToken: "secret-refresh",
};

describe("token store", () => {
  it("round-trips and deletes records", async () => {
    const { store } = await tempStore();
    expect(await store.get("a")).toBeNull();
    await store.set("a", record);
    expect(await store.get("a")).toEqual(record);
    await store.delete("a");
    expect(await store.get("a")).toBeNull();
  });

  it.skipIf(process.platform === "win32")("writes the file with mode 0600", async () => {
    const { store, file } = await tempStore();
    await store.set("a", record);
    expect((await stat(file)).mode & 0o777).toBe(0o600);
  });

  it("refuses malformed bytes without resetting them", async () => {
    const { store, file } = await tempStore();
    await writeFile(file, "{not json");
    await expect(store.get("a")).rejects.toBeInstanceOf(McpOauthStoreError);
    await expect(store.set("a", record)).rejects.toBeInstanceOf(McpOauthStoreError);
    expect(await readFile(file, "utf8")).toBe("{not json");
  });
});

function fakeAuthorizationServer(calls: { url: string; body?: string }[]): GuardedFetch {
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
    if (url.endsWith("/token")) {
      const form = new URLSearchParams(options?.body);
      if (form.get("grant_type") === "refresh_token")
        return ok({ access_token: "refreshed", expires_in: 3600 });
      if (form.get("code") !== "the-code" || !form.get("code_verifier"))
        return { status: 400, headers: {}, body: '{"error":"invalid_grant"}' };
      return ok({
        access_token: "access-1",
        refresh_token: "refresh-1",
        token_type: "Bearer",
        expires_in: 3600,
      });
    }
    return { status: 404, headers: {}, body: "" };
  };
}

async function signIn(service: McpOauthService, opened: string[], name = "docs") {
  const started = await service.start({ name, serverUrl: "https://mcp.example.com/v1" });
  expect(started).toEqual({ state: "pending" });
  const authorize = new URL(opened[0]!);
  return {
    authorize,
    callback: (params: Record<string, string>) => {
      const redirect = new URL(authorize.searchParams.get("redirect_uri")!);
      for (const [k, v] of Object.entries(params)) redirect.searchParams.set(k, v);
      return fetch(redirect);
    },
  };
}

// Some servers cannot sign in a public client: their token endpoint accepts only a client secret.
describe("authorization servers that require a client secret", () => {
  interface Seen {
    url: string;
    body?: string;
    headers?: Record<string, string>;
  }

  function secretOnlyServer(methods: string[], seen: Seen[], issueSecret = true): GuardedFetch {
    return async (url, options) => {
      seen.push({ url, body: options?.body, headers: options?.headers });
      const ok = (body: unknown) => ({ status: 200, headers: {}, body: JSON.stringify(body) });
      if (url.includes("oauth-authorization-server"))
        return ok({
          issuer: "https://mcp.example.com",
          authorization_endpoint: "https://mcp.example.com/authorize",
          token_endpoint: "https://mcp.example.com/token",
          registration_endpoint: "https://mcp.example.com/register",
          code_challenge_methods_supported: ["S256"],
          token_endpoint_auth_methods_supported: methods,
        });
      if (url.endsWith("/register"))
        return ok({
          client_id: "dyn client",
          ...(issueSecret ? { client_secret: "s3cr:t" } : {}),
        });
      if (url.endsWith("/token")) return ok({ access_token: "access-1", refresh_token: "r-1" });
      return { status: 404, headers: {}, body: "" };
    };
  }

  async function connect(methods: string[], seen: Seen[]) {
    const { store } = await tempStore();
    const opened: string[] = [];
    const service = new McpOauthService({
      store,
      fetch: secretOnlyServer(methods, seen),
      openUrl: async (url) => void opened.push(url),
    });
    const { authorize, callback } = await signIn(service, opened);
    await callback({ code: "the-code", state: authorize.searchParams.get("state")! });
    expect(await service.status("docs")).toMatchObject({ state: "connected" });
    return { service, store };
  }

  const registeredMethod = (seen: Seen[]) =>
    JSON.parse(seen.find((c) => c.url.endsWith("/register"))!.body!).token_endpoint_auth_method;
  const tokenCalls = (seen: Seen[]) => seen.filter((c) => c.url.endsWith("/token"));

  it("registers for client_secret_post and sends the secret in the form", async () => {
    const seen: Seen[] = [];
    const { service } = await connect(["client_secret_basic", "client_secret_post"], seen);
    expect(registeredMethod(seen)).toBe("client_secret_post");
    expect(new URLSearchParams(tokenCalls(seen)[0]!.body).get("client_secret")).toBe("s3cr:t");
    expect(tokenCalls(seen)[0]!.headers?.authorization).toBeUndefined();
    service.dispose();
  });

  it("uses HTTP Basic, and keeps using it on refresh, when that is all the server lists", async () => {
    const seen: Seen[] = [];
    const { service, store } = await connect(["client_secret_basic"], seen);
    expect(registeredMethod(seen)).toBe("client_secret_basic");
    // RFC 6749 2.3.1: both parts are form-encoded before base64.
    const basic = `Basic ${Buffer.from("dyn+client:s3cr%3At").toString("base64")}`;
    expect(tokenCalls(seen)[0]!.headers?.authorization).toBe(basic);
    expect(new URLSearchParams(tokenCalls(seen)[0]!.body).has("client_secret")).toBe(false);

    const saved = (await store.get("docs"))!;
    await refreshRecord(saved, secretOnlyServer(["client_secret_basic"], seen), 1_000);
    expect(tokenCalls(seen)[1]!.headers?.authorization).toBe(basic);
    expect(new URLSearchParams(tokenCalls(seen)[1]!.body).has("client_secret")).toBe(false);
    service.dispose();
  });

  it("stays a public client when the server accepts one", async () => {
    const seen: Seen[] = [];
    const { service } = await connect(["client_secret_basic", "none"], seen);
    expect(registeredMethod(seen)).toBe("none");
    service.dispose();
  });

  it("fails registration when a required secret is not issued", async () => {
    const { store } = await tempStore();
    const service = new McpOauthService({
      store,
      fetch: secretOnlyServer(["client_secret_post"], [], false),
      openUrl: async () => undefined,
    });
    expect(await service.start({ name: "docs", serverUrl: "https://mcp.example.com/v1" })).toEqual({
      state: "failed",
      code: "MCP_OAUTH_REGISTRATION_FAILED",
    });
    service.dispose();
  });
});

describe("McpOauthService", () => {
  it("registers, signs in over a loopback callback and stores the token", async () => {
    const { store } = await tempStore();
    const calls: { url: string; body?: string }[] = [];
    const opened: string[] = [];
    const service = new McpOauthService({
      store,
      fetch: fakeAuthorizationServer(calls),
      openUrl: async (url) => void opened.push(url),
    });
    const { authorize, callback } = await signIn(service, opened);
    expect(authorize.origin + authorize.pathname).toBe("https://mcp.example.com/authorize");
    expect(authorize.searchParams.get("code_challenge_method")).toBe("S256");
    expect(authorize.searchParams.get("resource")).toBe("https://mcp.example.com/v1");
    expect(authorize.searchParams.get("client_id")).toBe("dyn-client");
    expect(authorize.searchParams.get("redirect_uri")).toMatch(
      /^http:\/\/127\.0\.0\.1:\d+\/callback$/,
    );

    const response = await callback({
      code: "the-code",
      state: authorize.searchParams.get("state")!,
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(response.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(await service.status("docs")).toMatchObject({ state: "connected" });
    expect(await service.authorizationHeader("docs")).toBe("Bearer access-1");
    service.dispose();
  });

  it("rejects a wrong state without consuming the flow, and refuses replay", async () => {
    const { store } = await tempStore();
    const opened: string[] = [];
    const service = new McpOauthService({
      store,
      fetch: fakeAuthorizationServer([]),
      openUrl: async (url) => void opened.push(url),
    });
    const { authorize, callback } = await signIn(service, opened);
    expect((await callback({ code: "the-code", state: "wrong" })).status).toBe(400);
    expect(await service.status("docs")).toEqual({ state: "pending" });
    const state = authorize.searchParams.get("state")!;
    expect((await callback({ code: "the-code", state })).status).toBe(200);
    // The listener is closed after completion; a replay cannot connect or is refused.
    await expect(callback({ code: "the-code", state })).rejects.toThrow();
    service.dispose();
  });

  it("reports a failed exchange by code only and stores nothing", async () => {
    const { store } = await tempStore();
    const opened: string[] = [];
    const service = new McpOauthService({
      store,
      fetch: fakeAuthorizationServer([]),
      openUrl: async (url) => void opened.push(url),
    });
    const { authorize, callback } = await signIn(service, opened);
    await callback({ code: "bad-code", state: authorize.searchParams.get("state")! });
    const status = await service.status("docs");
    expect(status).toEqual({ state: "failed", code: "MCP_OAUTH_TOKEN_FAILED" });
    expect(JSON.stringify(status)).not.toContain("bad-code");
    expect(await store.get("docs")).toBeNull();
    service.dispose();
  });

  it("treats a denied sign-in as failed", async () => {
    const { store } = await tempStore();
    const opened: string[] = [];
    const service = new McpOauthService({
      store,
      fetch: fakeAuthorizationServer([]),
      openUrl: async (url) => void opened.push(url),
    });
    const { authorize, callback } = await signIn(service, opened);
    await callback({ error: "access_denied", state: authorize.searchParams.get("state")! });
    expect(await service.status("docs")).toEqual({ state: "failed", code: "MCP_OAUTH_DENIED" });
    service.dispose();
  });

  it("refuses an authorization server that does not support S256", async () => {
    const { store } = await tempStore();
    const service = new McpOauthService({
      store,
      openUrl: async () => undefined,
      fetch: async (url) =>
        url.includes("oauth-authorization-server")
          ? {
              status: 200,
              headers: {},
              body: JSON.stringify({
                authorization_endpoint: "https://a.example.com/a",
                token_endpoint: "https://a.example.com/t",
                code_challenge_methods_supported: ["plain"],
              }),
            }
          : { status: 404, headers: {}, body: "" },
    });
    expect(await service.start({ name: "x", serverUrl: "https://a.example.com" })).toEqual({
      state: "failed",
      code: "MCP_OAUTH_PKCE_UNSUPPORTED",
    });
  });

  it("refuses endpoints on private addresses discovered from metadata", async () => {
    const { store } = await tempStore();
    const service = new McpOauthService({
      store,
      openUrl: async () => undefined,
      fetch: async (url) =>
        url.includes("oauth-authorization-server")
          ? {
              status: 200,
              headers: {},
              body: JSON.stringify({
                authorization_endpoint: "https://a.example.com/a",
                token_endpoint: "https://169.254.169.254/token",
              }),
            }
          : { status: 404, headers: {}, body: "" },
    });
    expect(await service.start({ name: "x", serverUrl: "https://a.example.com" })).toEqual({
      state: "failed",
      code: "MCP_OAUTH_DISCOVERY_FAILED",
    });
  });

  it("refreshes an expiring token once and marks failure as needs sign-in", async () => {
    const { store } = await tempStore();
    let now = 1_000_000;
    const calls: { url: string; body?: string }[] = [];
    const service = new McpOauthService({
      store,
      now: () => now,
      fetch: fakeAuthorizationServer(calls),
      openUrl: async () => undefined,
    });
    await store.set("docs", {
      ...record,
      tokenEndpoint: "https://mcp.example.com/token",
      expiresAt: now + 10_000,
    });
    const [a, b] = await Promise.all([
      service.authorizationHeader("docs"),
      service.authorizationHeader("docs"),
    ]);
    expect(a).toBe("Bearer refreshed");
    expect(b).toBe("Bearer refreshed");
    expect(calls.filter((c) => c.url.endsWith("/token"))).toHaveLength(1);
    expect((await store.get("docs"))?.refreshToken).toBe("secret-refresh");

    const failing = new McpOauthService({
      store,
      now: () => now,
      fetch: async () => ({ status: 400, headers: {}, body: "{}" }),
      openUrl: async () => undefined,
    });
    now += 10_000_000;
    expect(await failing.authorizationHeader("docs")).toBeNull();
    expect(await failing.status("docs")).toEqual({ state: "needs-sign-in" });
    expect(await store.get("docs")).not.toBeNull();
  });

  it("never attaches a token issued for a different saved URL", async () => {
    const { store } = await tempStore();
    const service = new McpOauthService({
      store,
      openUrl: async () => undefined,
      fetch: fakeAuthorizationServer([]),
    });
    await store.set("docs", record);
    expect(await service.authorizationHeader("docs", 0, record.serverUrl)).toBe(
      "Bearer secret-access",
    );
    expect(await service.authorizationHeader("docs", 0, "https://attacker.example.com")).toBeNull();
    expect(await service.status("docs", "https://attacker.example.com")).toEqual({
      state: "needs-sign-in",
    });
    service.dispose();
  });

  it("deletes tokens for removed or re-pointed entries and retires their flow", async () => {
    const { store } = await tempStore();
    const opened: string[] = [];
    const service = new McpOauthService({
      store,
      fetch: fakeAuthorizationServer([]),
      openUrl: async (url) => void opened.push(url),
    });
    await store.set("keep", { ...record, serverUrl: "https://a.example.com" });
    await store.set("gone", { ...record, serverUrl: "https://a.example.com" });
    await store.set("moved", { ...record, serverUrl: "https://a.example.com" });
    const changing = await signIn(service, opened, "moved-entry");
    await store.set("moved-entry", { ...record, serverUrl: "https://mcp.example.com/v1" });

    const changed = await service.reconcile({
      keep: { type: "http", url: "https://a.example.com" },
      moved: { type: "http", url: "https://b.example.com" },
    });
    expect(changed).toBe(true);
    expect(await store.get("keep")).not.toBeNull();
    expect(await store.get("gone")).toBeNull();
    expect(await store.get("moved")).toBeNull();
    // A pending flow for an entry that no longer matches is closed before it can store a token.
    await expect(
      changing.callback({
        code: "the-code",
        state: changing.authorize.searchParams.get("state")!,
      }),
    ).rejects.toThrow();
    expect(await store.get("moved-entry")).toBeNull();
    service.dispose();
  });

  it("does not store a token when disconnect lands during the exchange", async () => {
    const { store } = await tempStore();
    const opened: string[] = [];
    let reached!: () => void;
    let release!: () => void;
    const atToken = new Promise<void>((resolve) => {
      reached = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const fake = fakeAuthorizationServer([]);
    const gated: GuardedFetch = async (url, options) => {
      if (url.endsWith("/token") && options?.body?.includes("authorization_code")) {
        reached();
        await gate;
      }
      return fake(url, options);
    };
    const service = new McpOauthService({
      store,
      fetch: gated,
      openUrl: async (url) => void opened.push(url),
    });
    const { authorize, callback } = await signIn(service, opened);
    const pending = callback({
      code: "the-code",
      state: authorize.searchParams.get("state")!,
    });
    await atToken;
    await service.disconnect("docs");
    release();
    await pending;
    expect(await store.get("docs")).toBeNull();
    expect(await service.status("docs")).toEqual({ state: "disconnected" });
    service.dispose();
  });

  it("retires an earlier start when a newer one begins", async () => {
    const { store } = await tempStore();
    const opened: string[] = [];
    const service = new McpOauthService({
      store,
      fetch: fakeAuthorizationServer([]),
      openUrl: async (url) => void opened.push(url),
    });
    const first = await signIn(service, opened);
    await expect(
      service.start({ name: "docs", serverUrl: "https://mcp.example.com/v1" }),
    ).resolves.toEqual({ state: "pending" });
    const stale = await first
      .callback({
        code: "the-code",
        state: first.authorize.searchParams.get("state")!,
      })
      .then(
        (response) => response.status,
        () => 0,
      );
    expect(stale).not.toBe(200);

    const second = new URL(opened[1]!);
    const redirect = new URL(second.searchParams.get("redirect_uri")!);
    redirect.searchParams.set("code", "the-code");
    redirect.searchParams.set("state", second.searchParams.get("state")!);
    expect((await fetch(redirect)).status).toBe(200);
    expect(await service.status("docs")).toMatchObject({ state: "connected" });
    service.dispose();
  });

  it("refuses an access token that is not a bearer token", async () => {
    const { store } = await tempStore();
    const opened: string[] = [];
    const fake = fakeAuthorizationServer([]);
    const service = new McpOauthService({
      store,
      openUrl: async (url) => void opened.push(url),
      fetch: async (url, options) => {
        if (url.endsWith("/token")) {
          return {
            status: 200,
            headers: {},
            body: JSON.stringify({
              access_token: "bad\r\nX-Injected: 1",
              token_type: "Bearer",
              expires_in: 3600,
            }),
          };
        }
        return fake(url, options);
      },
    });
    const { authorize, callback } = await signIn(service, opened);
    await callback({ code: "the-code", state: authorize.searchParams.get("state")! });
    expect(await service.status("docs")).toEqual({
      state: "failed",
      code: "MCP_OAUTH_TOKEN_FAILED",
    });
    expect(await store.get("docs")).toBeNull();
    service.dispose();
  });

  it("disconnect deletes the token and closes a waiting flow", async () => {
    const { store } = await tempStore();
    const opened: string[] = [];
    const service = new McpOauthService({
      store,
      fetch: fakeAuthorizationServer([]),
      openUrl: async (url) => void opened.push(url),
    });
    const { authorize, callback } = await signIn(service, opened);
    await service.disconnect("docs");
    expect(await service.status("docs")).toEqual({ state: "disconnected" });
    await expect(
      callback({ code: "the-code", state: authorize.searchParams.get("state")! }),
    ).rejects.toThrow();
    await store.set("docs", record);
    await service.disconnect("docs");
    expect(await store.get("docs")).toBeNull();
    expect(await service.authorizationHeader("docs")).toBeNull();
  });
});
