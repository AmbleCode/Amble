import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { withFileLock } from "./file-lock.js";
import {
  finishAnthropicPkce,
  pollCodexDeviceLogin,
  refreshAnthropicOAuth,
  refreshCodexOAuth,
  startAnthropicPkce,
  type FetchLike,
} from "./oauth.js";
import { CredentialPool } from "./pool.js";
import { refreshPoolEntry } from "./refresh.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

let dir: string;
beforeEach(() => {
  dir = createTempDirSync("pool-refresh-", { cleanup: "manual" });
});
afterEach(() => removeTempDirSync(dir));

function reply(status: number, body: unknown, headers: Record<string, string> = {}) {
  return {
    status,
    headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
    text: async () => JSON.stringify(body),
  };
}

function scripted(responses: Array<ReturnType<typeof reply>>) {
  const calls: Array<{ url: string; body: string; headers: Record<string, string> }> = [];
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, body: init.body, headers: init.headers });
    const next = responses.shift();
    if (!next) throw new Error("unexpected request");
    return next;
  };
  return { fetch, calls };
}

describe("refreshAnthropicOAuth", () => {
  it("posts the pool client id with the axios user agent and keeps a missing refresh token", async () => {
    const { fetch, calls } = scripted([reply(200, { access_token: "new", expires_in: 100 })]);
    const result = await refreshAnthropicOAuth("old-refresh", { fetch, now: () => 1000 });
    expect(result).toEqual({
      accessToken: "new",
      refreshToken: "old-refresh",
      expiresAtMs: 101_000,
    });
    expect(calls[0].url).toBe("https://platform.claude.com/v1/oauth/token");
    expect(calls[0].headers["User-Agent"]).toBe("axios/1.7.9");
    expect(calls[0].body).toContain("client_id=9d1c250a-e61b-44d9-88ed-5944d1962f5e");
  });

  it("falls back to the second endpoint on a transient error but never replays a dead grant", async () => {
    const transient = scripted([reply(500, {}), reply(200, { access_token: "ok" })]);
    expect((await refreshAnthropicOAuth("r", { fetch: transient.fetch })).accessToken).toBe("ok");
    const dead = scripted([reply(400, { error: "invalid_grant" })]);
    await expect(refreshAnthropicOAuth("r", { fetch: dead.fetch })).rejects.toMatchObject({
      reloginRequired: true,
    });
    expect(dead.calls).toHaveLength(1);
  });
});

// A lifetime counts from when the request started, so a computer that sleeps
// while it is in flight does not wake up holding an "hour-long" token that already expired.
describe("OAuth token lifetimes", () => {
  function slow(body: unknown) {
    let clock = 1_000;
    const fetch: FetchLike = async () => {
      clock += 50_000;
      return reply(200, body);
    };
    return { fetch, now: () => clock };
  }

  it("counts an Anthropic refresh from the start of the request", async () => {
    const deps = slow({ access_token: "new", expires_in: 100 });
    expect((await refreshAnthropicOAuth("r", deps)).expiresAtMs).toBe(101_000);
  });

  it("counts a Codex refresh from the start of the request", async () => {
    const deps = slow({ access_token: "new", expires_in: 100 });
    expect((await refreshCodexOAuth("r", deps)).expiresAtMs).toBe(101_000);
  });

  it("counts an Anthropic sign-in from the start of the exchange", async () => {
    const deps = slow({ access_token: "new", refresh_token: "r", expires_in: 100 });
    const start = startAnthropicPkce();
    const result = await finishAnthropicPkce(`code#${start.state}`, start, deps);
    expect(result.expiresAtMs).toBe(101_000);
  });

  it("counts a Codex sign-in from the start of the token exchange", async () => {
    let clock = 1_000;
    const fetch: FetchLike = async (url) => {
      if (url.includes("deviceauth"))
        return reply(200, { authorization_code: "c", code_verifier: "v" });
      clock += 50_000;
      return reply(200, { access_token: "new", expires_in: 100 });
    };
    const result = await pollCodexDeviceLogin(
      { deviceAuthId: "d", userCode: "u" } as Parameters<typeof pollCodexDeviceLogin>[0],
      { fetch, now: () => clock },
    );
    expect(result?.expiresAtMs).toBe(101_000);
  });
});

describe("refreshCodexOAuth", () => {
  it("treats 429 as quota, not a dead grant", async () => {
    const { fetch } = scripted([reply(429, {}, { "retry-after": "30" })]);
    await expect(refreshCodexOAuth("r", { fetch })).rejects.toMatchObject({
      quotaExhausted: true,
      reloginRequired: false,
      retryAfterSeconds: 30,
    });
  });

  it("requires relogin on 401 and on refresh_token_reused", async () => {
    await expect(
      refreshCodexOAuth("r", { fetch: scripted([reply(401, {})]).fetch }),
    ).rejects.toMatchObject({ reloginRequired: true });
    await expect(
      refreshCodexOAuth("r", {
        fetch: scripted([reply(400, { error: { code: "refresh_token_reused" } })]).fetch,
      }),
    ).rejects.toMatchObject({ reloginRequired: true, code: "refresh_token_reused" });
  });

  it("keeps the old refresh token when the response omits a new one", async () => {
    const { fetch } = scripted([reply(200, { access_token: "a", expires_in: 10 })]);
    expect(await refreshCodexOAuth(" r ", { fetch, now: () => 0 })).toMatchObject({
      accessToken: "a",
      refreshToken: "r",
      expiresAtMs: 10_000,
    });
  });
});

describe("Anthropic PKCE add", () => {
  it("builds the authorize URL and exchanges the pasted code", async () => {
    const start = startAnthropicPkce();
    expect(start.url).toContain("code_challenge_method=S256");
    expect(start.url).toContain("client_id=9d1c250a-e61b-44d9-88ed-5944d1962f5e");
    const { fetch, calls } = scripted([
      reply(200, { access_token: "a", refresh_token: "r", expires_in: 60 }),
    ]);
    const tokens = await finishAnthropicPkce(`the-code#${start.state}`, start, {
      fetch,
      now: () => 0,
    });
    expect(tokens).toEqual({ accessToken: "a", refreshToken: "r", expiresAtMs: 60_000 });
    expect(calls[0].body).toContain(start.verifier);
    await expect(finishAnthropicPkce("code#wrong", start, { fetch })).rejects.toThrow("state");
  });
});

describe("refreshPoolEntry", () => {
  function poolWithOwnLogin() {
    const home = path.join(dir, "pool");
    const pool = new CredentialPool({ home });
    const { entry } = pool.addEntry({
      provider: "anthropic",
      label: "login",
      authType: "oauth",
      source: "manual:oauth",
      accessToken: "old-access",
      refreshToken: "old-refresh",
    });
    return { home, pool, entry };
  }

  it("rotates the pair and stores it", async () => {
    const { home, pool, entry } = poolWithOwnLogin();
    const { fetch } = scripted([
      reply(200, { access_token: "new-access", refresh_token: "new-refresh", expires_in: 60 }),
    ]);
    const outcome = await refreshPoolEntry(pool, "anthropic", entry.id, {
      fetch,
      home,
      now: () => 0,
    });
    expect(outcome).toEqual({ kind: "refreshed", accessToken: "new-access" });
    expect(pool.get("anthropic", entry.id)).toMatchObject({
      accessToken: "new-access",
      refreshToken: "new-refresh",
    });
  });

  it("marks a dead grant dead and benches a transient failure", async () => {
    const { home, pool, entry } = poolWithOwnLogin();
    const dead = await refreshPoolEntry(pool, "anthropic", entry.id, {
      fetch: scripted([reply(400, { error: "invalid_grant" })]).fetch,
      home,
    });
    expect(dead.kind).toBe("dead");
    expect(pool.get("anthropic", entry.id)?.lastStatus).toBe("dead");

    const second = poolWithOwnLogin();
    const benched = await refreshPoolEntry(second.pool, "anthropic", second.entry.id, {
      fetch: scripted([reply(500, {}), reply(500, {})]).fetch,
      home: second.home,
    });
    expect(benched.kind).toBe("benched");
    expect(second.pool.get("anthropic", second.entry.id)?.lastStatus).toBe("exhausted");
  });

  it("adopts a pair a peer process rotated while it waited, without a second POST", async () => {
    const { home, pool, entry } = poolWithOwnLogin();
    const peer = new CredentialPool({ home });
    peer.setTokens("anthropic", entry.id, {
      accessToken: "peer-access",
      refreshToken: "peer-refresh",
    });
    const { fetch, calls } = scripted([]);
    expect(await refreshPoolEntry(pool, "anthropic", entry.id, { fetch, home })).toEqual({
      kind: "adopted",
      accessToken: "peer-access",
    });
    expect(calls).toHaveLength(0);
  });

  it("refreshes Claude Code's shared file in place and keeps its other fields", async () => {
    const pool = new CredentialPool({ home: path.join(dir, "pool") });
    pool.setAdoptExternalLogins(true);
    mkdirSync(path.join(dir, ".claude"));
    const file = path.join(dir, ".claude", ".credentials.json");
    writeFileSync(
      file,
      JSON.stringify({
        keep: true,
        claudeAiOauth: {
          accessToken: "stale",
          refreshToken: "claude-rt",
          expiresAt: 1,
          scopes: ["a"],
        },
      }),
    );
    const { entry } = pool.addEntry({
      provider: "anthropic",
      label: "Claude Code",
      authType: "oauth",
      source: "claude_code",
    });
    const { fetch } = scripted([
      reply(200, { access_token: "fresh", refresh_token: "rotated", expires_in: 3600 }),
    ]);
    const outcome = await refreshPoolEntry(pool, "anthropic", entry.id, {
      fetch,
      home: path.join(dir, "pool"),
      homeDir: dir,
      env: {},
      now: () => 0,
      failedAccessToken: "stale",
    });
    expect(outcome).toEqual({ kind: "refreshed", accessToken: "fresh" });
    const written = JSON.parse(readFileSync(file, "utf8"));
    expect(written.keep).toBe(true);
    expect(written.claudeAiOauth).toMatchObject({
      accessToken: "fresh",
      refreshToken: "rotated",
      scopes: ["a"],
    });
  });

  it("adopts a token Claude Code already refreshed instead of spending the refresh token", async () => {
    const pool = new CredentialPool({ home: path.join(dir, "pool") });
    pool.setAdoptExternalLogins(true);
    mkdirSync(path.join(dir, ".claude"));
    writeFileSync(
      path.join(dir, ".claude", ".credentials.json"),
      JSON.stringify({
        claudeAiOauth: { accessToken: "already-fresh", refreshToken: "rt", expiresAt: 9e12 },
      }),
    );
    const { entry } = pool.addEntry({
      provider: "anthropic",
      label: "Claude Code",
      authType: "oauth",
      source: "claude_code",
    });
    const { fetch, calls } = scripted([]);
    const outcome = await refreshPoolEntry(pool, "anthropic", entry.id, {
      fetch,
      home: path.join(dir, "pool"),
      homeDir: dir,
      env: {},
      failedAccessToken: "stale",
    });
    expect(outcome).toEqual({ kind: "adopted", accessToken: "already-fresh" });
    expect(calls).toHaveLength(0);
  });
});

describe("withFileLock", () => {
  it("serializes holders and releases on failure", async () => {
    const target = path.join(dir, "thing");
    const order: string[] = [];
    const first = withFileLock(target, 2000, async () => {
      order.push("a-start");
      await new Promise((resolve) => setTimeout(resolve, 60));
      order.push("a-end");
    });
    const second = withFileLock(target, 2000, async () => {
      order.push("b");
    });
    await Promise.all([first, second]);
    expect(order).toEqual(["a-start", "a-end", "b"]);
    await expect(
      withFileLock(target, 500, async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    await withFileLock(target, 500, async () => {});
  });

  it("takes over a stale lock", async () => {
    const target = path.join(dir, "stale");
    writeFileSync(`${target}.lock`, "999999");
    await withFileLock(target, 500, async () => {}, { staleMs: -1 });
  });
});
