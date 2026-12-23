import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ProviderPoolRequestSchema } from "@getpaseo/protocol/credential-pool";
import type { MutableDaemonConfig, MutableDaemonConfigPatch } from "@getpaseo/protocol/messages";
import type { FetchLike, GetLike } from "./oauth.js";
import { CredentialPoolRuntime } from "./runtime.js";
import { CredentialPoolService } from "./service.js";
import { CredentialPoolSessionPort } from "./session-port.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

let dir: string;
beforeEach(() => {
  dir = createTempDirSync("pool-service-", { cleanup: "manual" });
});
afterEach(() => removeTempDirSync(dir));

function reply(status: number, body: unknown) {
  return { status, headers: { get: () => null }, text: async () => JSON.stringify(body) };
}

function setup(
  responses: Array<ReturnType<typeof reply>> = [],
  profiles: Array<ReturnType<typeof reply>> = [],
) {
  const providers: Record<string, Record<string, unknown>> = {};
  const fetch: FetchLike = async () => {
    const next = responses.shift();
    if (!next) throw new Error("unexpected request");
    return next;
  };
  const profileRequests: Array<{ url: string; authorization?: string }> = [];
  // No test reaches a provider: an unscripted profile read answers 404.
  const profileFetch: GetLike = async (url, init) => {
    profileRequests.push({ url, authorization: init.headers.Authorization });
    return profiles.shift() ?? reply(404, {});
  };
  const runtime = new CredentialPoolRuntime({
    home: path.join(dir, "pool"),
    paseoHome: dir,
    store: {
      get: () => ({ providers }) as unknown as MutableDaemonConfig,
      patch: (patch: MutableDaemonConfigPatch) => {
        for (const [id, value] of Object.entries(patch.providers ?? {}))
          providers[id] = { ...providers[id], ...(value as Record<string, unknown>) };
        for (const id of patch.removeProviders ?? []) delete providers[id];
        return { providers } as unknown as MutableDaemonConfig;
      },
    },
    logger: { warn: () => undefined, debug: () => undefined },
    fetch,
    profileFetch,
    env: {},
    homeDir: path.join(dir, "nohome"),
  });
  const service = new CredentialPoolService({ runtime, hermesHome: path.join(dir, "hermes") });
  let n = 0;
  const call = (input: Record<string, unknown>) => {
    const msg = ProviderPoolRequestSchema.parse({
      type: "provider.pool.request",
      requestId: `r${(n += 1)}`,
      ...input,
    });
    return service.handle(msg).then((response) => response.payload);
  };
  const port = new CredentialPoolSessionPort({
    service,
    emit: () => undefined,
    allowed: () => true,
  });
  return { call, providers, runtime, port, profileRequests };
}

describe("CredentialPoolService", () => {
  it("adds a key, lists metadata only, and rejects a duplicate", async () => {
    const { call, providers } = setup();
    const added = await call({
      operation: "add-key",
      provider: "anthropic",
      label: "Work",
      apiKey: "sk-ant-secret",
    });
    expect(added.entries).toHaveLength(1);
    expect(JSON.stringify(added)).not.toContain("sk-ant-secret");
    expect(Object.keys(providers)[0]).toMatch(/^direct-key-pool-/);
    const again = await call({
      operation: "add-key",
      provider: "anthropic",
      label: "Work 2",
      apiKey: "sk-ant-secret",
    });
    expect(again.diagnostic).toContain("already saved");
    expect(again.entries).toHaveLength(1);
  });

  it("signs in with Anthropic using the pasted code", async () => {
    const { call } = setup([
      reply(200, { access_token: "tok", refresh_token: "rt", expires_in: 3600 }),
    ]);
    const started = await call({ operation: "login-start", provider: "anthropic" });
    expect(started.login).toMatchObject({ kind: "code" });
    expect(started.login?.url).toContain("code_challenge_method=S256");
    const missing = await call({ operation: "login-finish", flowId: started.login!.flowId });
    expect(missing.diagnostic).toContain("Paste the code");
    const state = new URL(started.login!.url).searchParams.get("state");
    const done = await call({
      operation: "login-finish",
      flowId: started.login!.flowId,
      code: `abc#${state}`,
      label: "Me",
    });
    expect(done.loginStatus).toBe("added");
    expect(done.entries[0]).toMatchObject({
      provider: "anthropic",
      label: "Me",
      authType: "oauth",
      source: "manual:oauth",
    });
    expect(JSON.stringify(done)).not.toContain("tok");
  });

  it("waits on a Codex device sign-in, then adds it", async () => {
    const { call } = setup([
      reply(200, { user_code: "ABCD-EFGH", device_auth_id: "dev1", interval: 5 }),
      reply(403, {}),
      reply(200, { authorization_code: "ac", code_verifier: "cv" }),
      reply(200, {
        access_token: "codex-access",
        refresh_token: "codex-refresh",
        expires_in: 3600,
      }),
    ]);
    const started = await call({ operation: "login-start", provider: "openai-codex" });
    expect(started.login).toMatchObject({ kind: "device", userCode: "ABCD-EFGH" });
    const pending = await call({ operation: "login-finish", flowId: started.login!.flowId });
    expect(pending.loginStatus).toBe("pending");
    expect(pending.entries).toHaveLength(0);
    const done = await call({ operation: "login-finish", flowId: started.login!.flowId });
    expect(done.loginStatus).toBe("added");
    expect(done.entries[0].provider).toBe("openai-codex");
  });

  it("reports an expired sign-in", async () => {
    const { call } = setup();
    const result = await call({ operation: "login-finish", flowId: "nope", code: "x" });
    expect(result.diagnostic).toContain("expired");
  });

  it("moves, sets a strategy, resets a dead entry and removes", async () => {
    const { call, runtime } = setup();
    await call({ operation: "add-key", provider: "anthropic", label: "A", apiKey: "k1" });
    const two = await call({
      operation: "add-key",
      provider: "anthropic",
      label: "B",
      apiKey: "k2",
    });
    const b = two.entries.find((entry) => entry.label === "B")!;
    const moved = await call({ operation: "move", provider: "anthropic", id: b.id, position: 0 });
    expect(moved.entries.map((entry) => entry.label)).toEqual(["B", "A"]);
    const strategy = await call({
      operation: "set-strategy",
      provider: "anthropic",
      strategy: "round_robin",
    });
    expect(strategy.strategies).toEqual({ anthropic: "round_robin" });
    runtime.pool.markFailure({
      provider: "anthropic",
      id: b.id,
      bench: {
        status: "dead",
        scope: "credential",
        ttlMs: null,
        reason: "terminal-authentication",
      },
    });
    const listed = await call({ operation: "list" });
    expect(listed.entries.find((entry) => entry.id === b.id)).toMatchObject({
      status: "dead",
      lastErrorReason: "terminal-authentication",
    });
    const reset = await call({ operation: "reset", provider: "anthropic", id: b.id });
    expect(reset.entries.find((entry) => entry.id === b.id)?.status).toBe("ok");
    const removed = await call({ operation: "remove", provider: "anthropic", id: b.id });
    expect(removed.entries).toHaveLength(1);
    const gone = await call({ operation: "remove", provider: "anthropic", id: b.id });
    expect(gone.diagnostic).toContain("no longer");
  });

  it("turns adoption on and off, borrowing and pruning the Claude Code login", async () => {
    const { call } = setup();
    // The runtime reads from its configured home, so point it at a real credentials file.
    const home = path.join(dir, "nohome", ".claude");
    mkdirSync(home, { recursive: true });
    writeFileSync(
      path.join(home, ".credentials.json"),
      JSON.stringify({ claudeAiOauth: { accessToken: "a", refreshToken: "r", expiresAt: 9e12 } }),
    );
    const on = await call({ operation: "set-adopt", enabled: true });
    expect(on.adoptExternalLogins).toBe(true);
    expect(on.entries[0]).toMatchObject({ source: "claude_code", borrowed: true });
    const off = await call({ operation: "set-adopt", enabled: false });
    expect(off.adoptExternalLogins).toBe(false);
    expect(off.entries).toHaveLength(0);
  });

  it("previews and imports a Hermes store", async () => {
    const { call } = setup();
    const missing = await call({ operation: "import-hermes", apply: false });
    expect(missing.hermes).toEqual({ found: false });
    const hermes = path.join(dir, "hermes");
    mkdirSync(hermes);
    writeFileSync(
      path.join(hermes, "auth.json"),
      JSON.stringify({
        credential_pool: {
          anthropic: [
            {
              auth_type: "api_key",
              source: "manual",
              label: "H",
              priority: 0,
              access_token: "sk-h",
            },
          ],
        },
      }),
    );
    const preview = await call({ operation: "import-hermes", apply: false });
    expect(preview.hermes).toMatchObject({ found: true, rows: 1 });
    expect(preview.entries).toHaveLength(0);
    const applied = await call({ operation: "import-hermes", apply: true });
    expect(applied.hermes).toMatchObject({ added: 1 });
    expect(applied.entries[0].label).toBe("H");
    expect(JSON.stringify(applied)).not.toContain("sk-h");
  });
});

describe("account email and names (ADR-0344)", () => {
  async function claudeSignIn(
    call: ReturnType<typeof setup>["call"],
    label?: string,
  ): Promise<Awaited<ReturnType<ReturnType<typeof setup>["call"]>>> {
    const started = await call({ operation: "login-start", provider: "anthropic" });
    const state = new URL(started.login!.url).searchParams.get("state");
    return call({
      operation: "login-finish",
      flowId: started.login!.flowId,
      code: `abc#${state}`,
      ...(label ? { label } : {}),
    });
  }
  const token = (extra: Record<string, unknown> = {}) =>
    reply(200, { access_token: "tok", refresh_token: "rt", expires_in: 3600, ...extra });

  it("names a Claude sign-in with the email from the token exchange", async () => {
    const { call, providers, profileRequests } = setup([
      token({ account: { uuid: "u1", email_address: "me@example.com" } }),
    ]);
    const done = await claudeSignIn(call);
    expect(done.entries[0]).toMatchObject({ label: "me@example.com", email: "me@example.com" });
    expect(profileRequests).toHaveLength(0);
    // The projected connection carries the name everywhere the connection appears.
    expect(providers[`cli-account-pool-${done.entries[0].id}`]?.label).toBe("me@example.com");
  });

  it("reads the email from the account profile with the login's own token", async () => {
    const { call, profileRequests } = setup(
      [token()],
      [reply(200, { account: { email: "profile@example.com" } })],
    );
    const done = await claudeSignIn(call);
    expect(done.entries[0]).toMatchObject({
      label: "profile@example.com",
      email: "profile@example.com",
    });
    expect(profileRequests).toEqual([
      { url: "https://api.anthropic.com/api/oauth/profile", authorization: "Bearer tok" },
    ]);
  });

  it("keeps a chosen name and still records the email", async () => {
    const { call } = setup([token({ account: { email_address: "me@example.com" } })]);
    const done = await claudeSignIn(call, "Work");
    expect(done.entries[0]).toMatchObject({ label: "Work", email: "me@example.com" });
  });

  it("numbers the fallback name when no email can be read", async () => {
    const { call } = setup([token(), reply(200, { access_token: "t2" })]);
    const first = await claudeSignIn(call);
    const second = await claudeSignIn(call);
    expect(first.entries.map((entry) => entry.label)).toEqual(["Claude login"]);
    expect(second.entries.map((entry) => entry.label)).toEqual(["Claude login", "Claude login 2"]);
    expect(second.entries.every((entry) => entry.email === undefined)).toBe(true);
  });

  it("fills the email in once for logins still named generically, keeping chosen names", async () => {
    const { call, runtime, providers, profileRequests } = setup(
      [],
      [
        reply(200, { account: { email: "old@example.com" } }),
        reply(200, { account: { email: "chosen@example.com" } }),
      ],
    );
    const generic = runtime.pool.addEntry({
      provider: "anthropic",
      label: "Claude login",
      authType: "oauth",
      source: "manual:oauth",
      accessToken: "old-token",
    }).entry;
    runtime.pool.addEntry({
      provider: "anthropic",
      label: "Home",
      authType: "oauth",
      source: "manual:oauth",
      accessToken: "home-token",
    });
    await runtime.tick();
    await runtime.tick();
    const listed = await call({ operation: "list" });
    expect(listed.entries.map(({ label, email }) => ({ label, email }))).toEqual([
      { label: "old@example.com", email: "old@example.com" },
      { label: "Home" },
    ]);
    // One profile read, for the generic name only, and only once.
    expect(profileRequests).toEqual([
      { url: "https://api.anthropic.com/api/oauth/profile", authorization: "Bearer old-token" },
    ]);
    expect(providers[`cli-account-pool-${generic.id}`]?.label).toBe("old@example.com");
  });

  it("keeps a rename through restarts and token refresh", async () => {
    const { call, runtime, providers, port } = setup([
      token({ account: { email_address: "me@example.com" } }),
    ]);
    const done = await claudeSignIn(call);
    const entry = done.entries[0];
    const id = `cli-account-pool-${entry.id}`;
    const edit = { operation: "edit-account", id, name: "Personal" } as const;
    port.providerKeysApplied({ type: "provider.keys.request", requestId: "k", ...edit }, {});
    runtime.pool.setTokens("anthropic", entry.id, { accessToken: "tok-2", expiresAtMs: 9e12 });
    await runtime.tick();
    const listed = await call({ operation: "list" });
    expect(listed.entries[0]).toMatchObject({ label: "Personal", email: "me@example.com" });
    expect(providers[id]?.label).toBe("Personal");
  });
});

describe("one account across the pool and the saved connection lists (ADR-0341)", () => {
  const BENCH = { status: "dead", scope: "credential", ttlMs: null } as const;
  const DEAD = { ...BENCH, reason: "terminal-authentication" } as const;

  function savedKey(providers: Record<string, Record<string, unknown>>, id: string) {
    providers[id] = {
      extends: "claude",
      label: id,
      enabled: true,
      params: { ambleDirectKey: true, ambleDirectKeyProvider: "claude" },
      env: { ANTHROPIC_API_KEY: "fixture" },
    };
  }

  it("removes the saved connection with a mirrored entry, so it stays removed", async () => {
    const { call, providers, runtime } = setup();
    savedKey(providers, "direct-key-a");
    await runtime.tick();
    const [entry] = (await call({ operation: "list" })).entries;
    await call({ operation: "remove", provider: entry.provider, id: entry.id });
    await runtime.tick();
    expect(providers["direct-key-a"]).toBeUndefined();
    expect((await call({ operation: "list" })).entries).toEqual([]);
  });

  it("does not recreate a pool key removed from the saved-key list", async () => {
    const { call, providers, runtime } = setup();
    const added = await call({
      operation: "add-key",
      provider: "anthropic",
      label: "Work",
      apiKey: "fixture-key",
    });
    const id = `direct-key-pool-${added.entries[0].id}`;
    delete providers[id];
    runtime.forgetConnection(id);
    await runtime.tick();
    expect(providers[id]).toBeUndefined();
    expect((await call({ operation: "list" })).entries).toEqual([]);
  });

  it("keeps the person's off switch, and undoes only its own on reset", async () => {
    const { call, providers, runtime } = setup();
    const added = await call({
      operation: "add-key",
      provider: "anthropic",
      label: "Work",
      apiKey: "fixture-key",
    });
    const entryId = added.entries[0].id;
    const id = `direct-key-pool-${entryId}`;
    const reset = () => call({ operation: "reset", provider: "anthropic", id: entryId });

    providers[id].enabled = true;
    expect(runtime.recordBench(id, DEAD)).toBe(true);
    expect(providers[id].enabled).toBe(false);
    expect(runtime.health(id)).toBe("dead");
    await reset();
    expect(providers[id].enabled).toBe(true);
    expect(runtime.health(id)).toBe("ready");

    providers[id].enabled = false;
    runtime.recordBench(id, DEAD);
    await reset();
    expect(providers[id].enabled).toBe(false);
  });

  it("keeps a pool key replaced through the saved-key list", async () => {
    const { call, providers, runtime, port } = setup();
    const added = await call({
      operation: "add-key",
      provider: "anthropic",
      label: "Work",
      apiKey: "fixture-old",
    });
    const id = `direct-key-pool-${added.entries[0].id}`;
    const edit = { operation: "edit", id, name: "Home", apiKey: "fixture-new" } as const;
    port.providerKeysApplied({ type: "provider.keys.request", requestId: "k", ...edit }, {});
    await runtime.tick();
    expect(providers[id]).toMatchObject({
      label: "Home",
      env: { ANTHROPIC_API_KEY: "fixture-new" },
    });
  });

  it("lists a key as soon as its own flow saves it", async () => {
    const { call, providers, port } = setup();
    savedKey(providers, "direct-key-a");
    port.providerKeysApplied(
      {
        type: "provider.keys.request",
        requestId: "k",
        operation: "save",
        provider: "claude",
        name: "direct-key-a",
        apiKey: "fixture",
      },
      {},
    );
    expect((await call({ operation: "list" })).entries).toHaveLength(1);
  });

  it("reports the bench holding a connection", async () => {
    const { providers, runtime } = setup();
    savedKey(providers, "direct-key-a");
    await runtime.tick();
    expect(runtime.cooling("unheld")).toBeUndefined();
    expect(runtime.cooling("direct-key-a")).toBeNull();
    runtime.recordBench(
      "direct-key-a",
      { status: "exhausted", scope: "model", ttlMs: 60_000, reason: "rate" },
      "opus",
    );
    expect(runtime.cooling("direct-key-a")).toBeNull();
    expect(runtime.cooling("direct-key-a", "opus")).toMatchObject({ reason: "rate" });
    runtime.recordBench("direct-key-a", DEAD);
    expect(runtime.cooling("direct-key-a")?.until).toBe(Number.POSITIVE_INFINITY);
  });

  it("reports the order a new chat should try accounts in", async () => {
    const { call, providers, runtime } = setup();
    for (const id of ["direct-key-a", "direct-key-b", "direct-key-c"]) savedKey(providers, id);
    await runtime.tick();
    const entries = (await call({ operation: "list" })).entries;
    await call({ operation: "move", provider: "anthropic", id: entries[2].id, position: 0 });
    runtime.recordBench("direct-key-a", {
      status: "exhausted",
      scope: "credential",
      ttlMs: 60_000,
      reason: "rate",
    });
    expect((await call({ operation: "list" })).startOrder).toEqual([
      "direct-key-c",
      "direct-key-b",
      "direct-key-a",
    ]);
    await call({ operation: "set-strategy", provider: "anthropic", strategy: "round_robin" });
    runtime.recordSuccess("direct-key-c");
    expect((await call({ operation: "list" })).startOrder?.[0]).toBe("direct-key-b");
  });

  it("describes the saved connection behind each entry", async () => {
    const { call, providers, runtime } = setup();
    savedKey(providers, "direct-key-a");
    providers["cli-account-open"] = {
      extends: "opencode",
      label: "Open",
      enabled: false,
      params: { ambleCliAccount: true, ambleCliAccountService: "openai" },
    };
    await runtime.tick();
    const listed = await call({ operation: "list" });
    expect(listed.describesConnections).toBe(true);
    expect(listed.entries.map((entry) => entry.connection)).toEqual(
      expect.arrayContaining([
        {
          id: "direct-key-a",
          provider: "claude",
          kind: "key",
          enabled: true,
          cliSignIn: false,
        },
        {
          id: "cli-account-open",
          provider: "opencode",
          kind: "account",
          enabled: false,
          cliSignIn: true,
        },
      ]),
    );
    expect(JSON.stringify(listed)).not.toContain("fixture");
  });

  it("saves benches for a mirrored connection and ranks by pool order", async () => {
    const { call, providers, runtime } = setup();
    savedKey(providers, "direct-key-a");
    savedKey(providers, "direct-key-b");
    await runtime.tick();
    const entries = (await call({ operation: "list" })).entries;
    await call({ operation: "move", provider: "anthropic", id: entries[1].id, position: 0 });
    const ids = ["direct-key-a", "direct-key-b", "unheld"];
    expect(runtime.rank(ids, "direct-key-a")).toEqual(["direct-key-b", "direct-key-a", "unheld"]);
    expect(runtime.rank(["unheld"], "unheld")).toBeNull();
    runtime.recordBench("direct-key-a", {
      status: "exhausted",
      scope: "credential",
      ttlMs: 60_000,
      reason: "usage",
    });
    expect(runtime.health("direct-key-a")).toBe("cooling");
    expect(runtime.health("unheld")).toBeUndefined();
    await expect(runtime.refresh("direct-key-a")).resolves.toBe(false);
  });
});

// Cases adapted from Hermes Agent tests/hermes_cli/test_provider_auth_health.py (MIT, Copyright
// (c) 2025 Nous Research) at 7c55a190c: a sign-in that stops working is announced once, a
// working one is not news, and it is announced again after it recovers. Label: hermes-conduit.
describe("sign-in health announcements (hermes-conduit)", () => {
  async function signedIn() {
    const context = setup([
      reply(200, { access_token: "tok", refresh_token: "rt", expires_in: 3600 }),
    ]);
    const started = await context.call({ operation: "login-start", provider: "anthropic" });
    const state = new URL(started.login!.url).searchParams.get("state");
    const done = await context.call({
      operation: "login-finish",
      flowId: started.login!.flowId,
      code: `abc#${state}`,
      label: "Me",
    });
    return { ...context, entry: done.entries[0]! };
  }

  it("announces a dead sign-in once and a recovered one once, never a healthy first sight", async () => {
    const { runtime, entry } = await signedIn();
    const seen: Array<{ status: string; entryId: string; reason?: string }> = [];
    runtime.onAuthHealth((change) => seen.push(change));
    runtime.announceAuthHealth();
    expect(seen).toEqual([]);
    runtime.pool.markFailure({
      provider: entry.provider,
      id: entry.id,
      bench: { status: "dead", reason: "terminal-authentication" },
    } as never);
    runtime.announceAuthHealth();
    runtime.announceAuthHealth();
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ status: "stale", entryId: entry.id });
    expect(JSON.stringify(seen)).not.toContain("tok");
    runtime.pool.resetStatus(entry.provider, entry.id);
    runtime.announceAuthHealth();
    expect(seen.map((change) => change.status)).toEqual(["stale", "healthy"]);
  });

  it("pushes to a session that may manage the pool, and stops after dispose", async () => {
    const { runtime, entry, call, providers } = await signedIn();
    void call;
    void providers;
    const emitted: unknown[] = [];
    const port = new CredentialPoolSessionPort({
      service: new CredentialPoolService({ runtime, hermesHome: path.join(dir, "hermes") }),
      emit: (message) => emitted.push(message),
      allowed: () => true,
    });
    runtime.announceAuthHealth();
    runtime.pool.markFailure({
      provider: entry.provider,
      id: entry.id,
      bench: { status: "dead", reason: "terminal-authentication" },
    } as never);
    runtime.announceAuthHealth();
    expect(emitted).toMatchObject([
      { type: "provider.auth.changed", payload: { status: "stale" } },
    ]);
    port.dispose();
    runtime.pool.resetStatus(entry.provider, entry.id);
    runtime.announceAuthHealth();
    expect(emitted).toHaveLength(1);
  });
});
