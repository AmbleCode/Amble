import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import pino from "pino";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { MutableDaemonConfig, MutableDaemonConfigPatch } from "@getpaseo/protocol/messages";
import { buildProviderRegistry } from "../../../server/agent/provider-registry.js";
import { CredentialPool } from "./pool.js";
import { poolAccountHome, projectPool, type ProfileStore } from "./projection.js";
import { CredentialPoolRuntime } from "./runtime.js";
import type { FetchLike } from "./oauth.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

let dir: string;
beforeEach(() => {
  dir = createTempDirSync("pool-project-", { cleanup: "manual" });
});
afterEach(() => removeTempDirSync(dir));

function fakeStore(): ProfileStore & { providers: Record<string, Record<string, unknown>> } {
  const providers: Record<string, Record<string, unknown>> = {};
  return {
    providers,
    get: () => ({ providers }) as unknown as MutableDaemonConfig,
    patch: (patch: MutableDaemonConfigPatch) => {
      for (const [id, value] of Object.entries(patch.providers ?? {}))
        providers[id] = { ...providers[id], ...(value as Record<string, unknown>) };
      for (const id of patch.removeProviders ?? []) delete providers[id];
      return { providers } as unknown as MutableDaemonConfig;
    },
  };
}

describe("projectPool", () => {
  // The host rebuilds its agent registry on every profile change, and adapters refuse settings
  // they do not know. A profile they refuse is never saved.
  it("writes profiles the host's agent adapters accept", () => {
    const pool = new CredentialPool({ home: path.join(dir, "pool") });
    for (const provider of ["openrouter", "opencode", "anthropic", "openai"])
      pool.addEntry({
        provider,
        label: provider,
        authType: "api_key",
        source: "manual",
        accessToken: `fixture-${provider}`,
      });
    for (const provider of ["anthropic", "openai-codex"])
      pool.addEntry({
        provider,
        label: `${provider} login`,
        authType: "oauth",
        source: "manual:oauth",
        accessToken: `fixture-${provider}-login`,
      });
    const store = fakeStore();
    const { projected } = projectPool({ pool, store, paseoHome: dir });
    expect(projected).toHaveLength(6);
    const registry = buildProviderRegistry(pino({ level: "silent" }), {
      providerOverrides: store.providers as never,
    });
    expect(Object.keys(registry)).toEqual(expect.arrayContaining(projected));
  });

  it("writes a Claude login home without a refresh token and exposes a native account profile", () => {
    const pool = new CredentialPool({ home: path.join(dir, "pool") });
    const { entry } = pool.addEntry({
      provider: "anthropic",
      label: "me@example.com",
      authType: "oauth",
      source: "manual:oauth",
      accessToken: "sk-ant-oat-access",
      refreshToken: "refresh-secret",
      expiresAtMs: 123,
    });
    const store = fakeStore();
    const result = projectPool({ pool, store, paseoHome: dir });
    expect(result.projected).toEqual([`cli-account-pool-${entry.id}`]);
    const profile = store.providers[`cli-account-pool-${entry.id}`] as {
      extends: string;
      enabled: boolean;
      params: Record<string, unknown>;
      env: Record<string, string>;
    };
    expect(profile).toMatchObject({ extends: "claude", enabled: true });
    expect(profile.params.ambleCliAccount).toBe(true);
    const home = poolAccountHome(dir, "claude", entry.id);
    expect(profile.env.CLAUDE_CONFIG_DIR).toBe(home);
    const written = readFileSync(path.join(home, ".credentials.json"), "utf8");
    expect(written).toContain("sk-ant-oat-access");
    expect(written).not.toContain("refresh-secret");
  });

  it("writes a Codex auth.json with the id token and an empty refresh token", () => {
    const pool = new CredentialPool({ home: path.join(dir, "pool") });
    const { entry } = pool.addEntry({
      provider: "openai-codex",
      label: "codex",
      authType: "oauth",
      source: "device_code",
      accessToken: "codex-access",
      refreshToken: "codex-refresh",
      idToken: "codex-id",
      accountId: "acct",
    });
    projectPool({ pool, store: fakeStore(), paseoHome: dir });
    const auth = JSON.parse(
      readFileSync(path.join(poolAccountHome(dir, "codex", entry.id), "auth.json"), "utf8"),
    );
    expect(auth.tokens).toEqual({
      id_token: "codex-id",
      access_token: "codex-access",
      refresh_token: "",
      account_id: "acct",
    });
  });

  // Codex reloads its whole app server when auth.json changes, which fails the turn in flight
  // ("application network permission was revoked"). Every 60 s pass must not count as a change.
  it("leaves a Codex login home untouched while its token is unchanged", () => {
    const pool = new CredentialPool({ home: path.join(dir, "pool") });
    const { entry } = pool.addEntry({
      provider: "openai-codex",
      label: "codex",
      authType: "oauth",
      source: "device_code",
      accessToken: "codex-access",
      idToken: "codex-id",
      accountId: "acct",
    });
    const store = fakeStore();
    const home = poolAccountHome(dir, "codex", entry.id);
    projectPool({ pool, store, paseoHome: dir, now: () => 1_000 });
    const first = readFileSync(path.join(home, "auth.json"), "utf8");
    const firstMtime = statSync(path.join(home, "auth.json")).mtimeMs;
    const firstConfigMtime = statSync(path.join(home, "config.toml")).mtimeMs;

    projectPool({ pool, store, paseoHome: dir, now: () => 61_000 });
    expect(readFileSync(path.join(home, "auth.json"), "utf8")).toBe(first);
    expect(statSync(path.join(home, "auth.json")).mtimeMs).toBe(firstMtime);
    expect(statSync(path.join(home, "config.toml")).mtimeMs).toBe(firstConfigMtime);

    pool.setTokens("openai-codex", entry.id, { accessToken: "codex-access-2" });
    projectPool({ pool, store, paseoHome: dir, now: () => 121_000 });
    const auth = JSON.parse(readFileSync(path.join(home, "auth.json"), "utf8"));
    expect(auth.tokens.access_token).toBe("codex-access-2");
    expect(auth.last_refresh).toBe(new Date(121_000).toISOString());
  });

  it("leaves a Claude login home untouched while its token is unchanged", () => {
    const pool = new CredentialPool({ home: path.join(dir, "pool") });
    const { entry } = pool.addEntry({
      provider: "anthropic",
      label: "claude",
      authType: "oauth",
      source: "device_code",
      accessToken: "claude-access",
    });
    const store = fakeStore();
    const home = poolAccountHome(dir, "claude", entry.id);
    const file = path.join(home, ".credentials.json");
    projectPool({ pool, store, paseoHome: dir, now: () => 1_000 });
    const first = readFileSync(file, "utf8");
    const firstMtime = statSync(file).mtimeMs;

    projectPool({ pool, store, paseoHome: dir, now: () => 61_000 });
    expect(readFileSync(file, "utf8")).toBe(first);
    expect(statSync(file).mtimeMs).toBe(firstMtime);

    pool.setTokens("anthropic", entry.id, { accessToken: "claude-access-2" });
    projectPool({ pool, store, paseoHome: dir, now: () => 121_000 });
    expect(JSON.parse(readFileSync(file, "utf8")).claudeAiOauth.accessToken).toBe(
      "claude-access-2",
    );
  });

  it("switches a dead login off", () => {
    const pool = new CredentialPool({ home: path.join(dir, "pool") });
    const { entry } = pool.addEntry({
      provider: "anthropic",
      label: "x",
      authType: "oauth",
      source: "manual:oauth",
      accessToken: "a",
    });
    const store = fakeStore();
    projectPool({ pool, store, paseoHome: dir });
    pool.markFailure({
      provider: "anthropic",
      id: entry.id,
      bench: {
        status: "dead",
        scope: "credential",
        ttlMs: null,
        reason: "terminal-authentication",
      },
    });
    projectPool({ pool, store, paseoHome: dir });
    expect(store.providers[`cli-account-pool-${entry.id}`].enabled).toBe(false);
  });

  it("projects an API key as an inactive saved key and keeps a later enable", () => {
    const pool = new CredentialPool({ home: path.join(dir, "pool") });
    const { entry } = pool.addEntry({
      provider: "anthropic",
      label: "key",
      authType: "api_key",
      source: "manual",
      accessToken: "sk-ant-api",
    });
    const store = fakeStore();
    projectPool({ pool, store, paseoHome: dir });
    const id = `direct-key-pool-${entry.id}`;
    expect(store.providers[id]).toMatchObject({
      extends: "claude",
      enabled: false,
      env: { ANTHROPIC_API_KEY: "sk-ant-api" },
    });
    store.providers[id].enabled = true;
    projectPool({ pool, store, paseoHome: dir });
    expect(store.providers[id].enabled).toBe(true);
  });

  it("removes the profile and the login, and keeps the conversations, with the entry", () => {
    const pool = new CredentialPool({ home: path.join(dir, "pool") });
    const { entry } = pool.addEntry({
      provider: "anthropic",
      label: "x",
      authType: "oauth",
      source: "manual:oauth",
      accessToken: "a",
    });
    const store = fakeStore();
    projectPool({ pool, store, paseoHome: dir });
    const home = poolAccountHome(dir, "claude", entry.id);
    expect(existsSync(home)).toBe(true);
    const conversation = path.join(home, "projects", "chat.jsonl");
    mkdirSync(path.dirname(conversation), { recursive: true });
    writeFileSync(conversation, "{}");
    pool.removeEntry("anthropic", entry.id);
    const result = projectPool({ pool, store, paseoHome: dir });
    expect(result.removed).toEqual([`cli-account-pool-${entry.id}`]);
    expect(store.providers[`cli-account-pool-${entry.id}`]).toBeUndefined();
    expect(existsSync(path.join(home, ".credentials.json"))).toBe(false);
    expect(existsSync(conversation)).toBe(true);
  });

  it("projects a borrowed Claude Code login from its own file and never stores the token", () => {
    const fs = { mkdirSync, writeFileSync };
    fs.mkdirSync(path.join(dir, ".claude"));
    fs.writeFileSync(
      path.join(dir, ".claude", ".credentials.json"),
      JSON.stringify({
        claudeAiOauth: { accessToken: "borrowed", refreshToken: "rt", expiresAt: 9e12 },
      }),
    );
    const pool = new CredentialPool({ home: path.join(dir, "pool") });
    pool.setAdoptExternalLogins(true);
    pool.addEntry({
      provider: "anthropic",
      label: "Claude Code",
      authType: "oauth",
      source: "claude_code",
    });
    const store = fakeStore();
    const result = projectPool({ pool, store, paseoHome: dir, homeDir: dir, env: {} });
    expect(result.projected).toHaveLength(1);
    expect(result.skipped).toEqual([]);
  });
});

describe("CredentialPoolRuntime", () => {
  const logger = { warn: () => undefined, debug: () => undefined };

  it("refreshes an expiring login, then projects the new token", async () => {
    const store = fakeStore();
    const requests: string[] = [];
    const fetch: FetchLike = async (url) => {
      requests.push(url);
      return {
        status: 200,
        headers: { get: () => null },
        text: async () =>
          JSON.stringify({ access_token: "fresh", refresh_token: "rotated", expires_in: 3600 }),
      };
    };
    const runtime = new CredentialPoolRuntime({
      home: path.join(dir, "pool"),
      paseoHome: dir,
      store,
      logger,
      fetch,
      env: {},
      homeDir: path.join(dir, "empty-home"),
      now: () => 1_000,
    });
    const { entry } = runtime.pool.addEntry({
      provider: "anthropic",
      label: "x",
      authType: "oauth",
      source: "manual:oauth",
      accessToken: "stale",
      refreshToken: "old-refresh",
      expiresAtMs: 2_000,
    });
    await runtime.tick();
    expect(requests).toHaveLength(1);
    expect(runtime.pool.get("anthropic", entry.id)).toMatchObject({
      accessToken: "fresh",
      refreshToken: "rotated",
    });
    const home = poolAccountHome(dir, "claude", entry.id);
    expect(readFileSync(path.join(home, ".credentials.json"), "utf8")).toContain("fresh");
    runtime.dispose();
  });

  it("leaves a login with plenty of life alone and mirrors saved connections", async () => {
    const store = fakeStore();
    store.providers["direct-key-abc"] = {
      extends: "claude",
      label: "Saved",
      enabled: true,
      params: { ambleDirectKey: true, ambleDirectKeyProvider: "claude" },
      env: { ANTHROPIC_API_KEY: "sk" },
    };
    const runtime = new CredentialPoolRuntime({
      home: path.join(dir, "pool"),
      paseoHome: dir,
      store,
      logger,
      fetch: async () => {
        throw new Error("no network expected");
      },
      env: {},
      homeDir: path.join(dir, "empty-home"),
      now: () => 0,
    });
    runtime.pool.addEntry({
      provider: "anthropic",
      label: "x",
      authType: "oauth",
      source: "manual:oauth",
      accessToken: "ok",
      refreshToken: "r",
      expiresAtMs: 10 * 60 * 60_000,
    });
    await runtime.tick();
    const labels = runtime.pool.list("anthropic").map((entry) => entry.label);
    expect(labels).toEqual(["x", "Saved"]);
    runtime.dispose();
  });

  describe("bridge", () => {
    function opened(fetch: FetchLike) {
      const store = fakeStore();
      const runtime = new CredentialPoolRuntime({
        home: path.join(dir, "pool"),
        paseoHome: dir,
        store,
        logger,
        fetch,
        env: {},
        homeDir: path.join(dir, "empty-home"),
        now: () => 1_000,
      });
      const { entry } = runtime.pool.addEntry({
        provider: "anthropic",
        label: "x",
        authType: "oauth",
        source: "manual:oauth",
        accessToken: "stale",
        refreshToken: "rt",
        expiresAtMs: 9e12,
      });
      runtime.projectNow();
      return { store, runtime, entry, id: `cli-account-pool-${entry.id}` };
    }
    const noNetwork: FetchLike = async () => {
      throw new Error("no network expected");
    };

    it("refreshes the login behind a projected connection and projects the new token", async () => {
      const { runtime, entry, id } = opened(async () => ({
        status: 200,
        headers: { get: () => null },
        text: async () =>
          JSON.stringify({ access_token: "fresh", refresh_token: "rt2", expires_in: 60 }),
      }));
      expect(await runtime.refresh(id)).toBe(true);
      expect(runtime.pool.get("anthropic", entry.id)?.accessToken).toBe("fresh");
      expect(
        readFileSync(
          path.join(poolAccountHome(dir, "claude", entry.id), ".credentials.json"),
          "utf8",
        ),
      ).toContain("fresh");
      runtime.dispose();
    });

    it("reports false for a rejected grant and marks the pool entry dead", async () => {
      const { runtime, entry, id, store } = opened(async () => ({
        status: 400,
        headers: { get: () => null },
        text: async () => JSON.stringify({ error: "invalid_grant" }),
      }));
      expect(await runtime.refresh(id)).toBe(false);
      expect(runtime.pool.get("anthropic", entry.id)?.lastStatus).toBe("dead");
      expect(store.providers[id].enabled).toBe(false);
      runtime.dispose();
    });

    it("persists a dead bench from failover and switches the connection off at once", () => {
      const { runtime, entry, id, store } = opened(noNetwork);
      runtime.recordBench(id, {
        status: "dead",
        scope: "credential",
        ttlMs: null,
        reason: "terminal-authentication",
      });
      expect(runtime.pool.get("anthropic", entry.id)?.lastStatus).toBe("dead");
      expect(store.providers[id].enabled).toBe(false);
      runtime.dispose();
    });

    it("persists a model-scoped bench on the entry", () => {
      const { runtime, entry, id } = opened(noNetwork);
      runtime.recordBench(
        id,
        { status: "exhausted", scope: "model", ttlMs: 3_600_000, reason: "rate" },
        "opus",
      );
      expect(runtime.pool.peek("anthropic", { model: "opus" })).toBeUndefined();
      expect(runtime.pool.peek("anthropic", { model: "sonnet" })?.id).toBe(entry.id);
      runtime.dispose();
    });

    it("ignores connections the pool did not project", async () => {
      const { runtime } = opened(noNetwork);
      expect(await runtime.refresh("cli-account-someone-else")).toBe(false);
      runtime.recordBench("direct-key-abc", {
        status: "dead",
        scope: "credential",
        ttlMs: null,
        reason: "terminal-authentication",
      });
      runtime.dispose();
    });
  });
});
