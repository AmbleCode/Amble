import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FetchLike } from "./oauth.js";
import { CredentialPool } from "./pool.js";
import { refreshPoolEntry } from "./refresh.js";
import { seedPool } from "./seed.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

/**
 * Claude Code (checked against 2.1.332) refreshes while holding `<configDir>/.oauth_refresh.lock`
 * and the older `<configDir>.lock`, and writes its credentials under
 * `<configDir>/.storage-write.lock`. All three are `proper-lockfile` directories.
 */
let dir: string;
let configDir: string;
let credentials: string;
const NOW = 10_000_000;

beforeEach(() => {
  dir = createTempDirSync("pool-claude-lock-", { cleanup: "manual" });
  configDir = path.join(dir, ".claude");
  credentials = path.join(configDir, ".credentials.json");
  mkdirSync(configDir, { recursive: true });
  writeLogin("expired-access", "single-use-refresh", NOW - 1000);
});
afterEach(() => removeTempDirSync(dir));

function writeLogin(accessToken: string, refreshToken: string, expiresAt: number): void {
  writeFileSync(
    credentials,
    JSON.stringify({ claudeAiOauth: { accessToken, refreshToken, expiresAt } }),
  );
}

function savedRefreshToken(): string {
  return JSON.parse(readFileSync(credentials, "utf8")).claudeAiOauth.refreshToken;
}

const locks = () => ({
  refresh: path.join(configDir, ".oauth_refresh.lock"),
  legacy: `${configDir}.lock`,
  write: path.join(configDir, ".storage-write.lock"),
});

function tokenEndpoint(during?: () => void) {
  const posted: string[] = [];
  const fetch: FetchLike = async (_url, init) => {
    posted.push(init.body);
    during?.();
    return {
      status: 200,
      headers: { get: () => null },
      text: async () =>
        JSON.stringify({
          access_token: "amble-access",
          refresh_token: "amble-refresh",
          expires_in: 3600,
        }),
    };
  };
  return { fetch, posted };
}

function refresh(fetch: FetchLike, lockTimeoutMs = 5_000) {
  const home = path.join(dir, "pool");
  const pool = new CredentialPool({ home, now: () => NOW });
  pool.setAdoptExternalLogins(true);
  seedPool(pool, { env: {}, homeDir: dir, platform: "linux" });
  const entry = pool.findBySource("anthropic", "claude_code")!;
  return refreshPoolEntry(pool, "anthropic", entry.id, {
    fetch,
    home,
    homeDir: dir,
    env: {},
    platform: "linux",
    now: () => NOW,
    failedAccessToken: "expired-access",
    lockTimeoutMs,
  });
}

describe("refreshing the shared Claude Code login", () => {
  for (const name of ["refresh", "legacy"] as const) {
    it(`waits for Claude Code's ${name} lock and adopts its rotation without posting`, async () => {
      mkdirSync(locks()[name]);
      const claudeCode = setTimeout(() => {
        writeLogin("claude-access", "claude-refresh", NOW + 3_600_000);
        rmSync(locks()[name], { recursive: true });
      }, 250);
      const endpoint = tokenEndpoint();
      const outcome = await refresh(endpoint.fetch);
      clearTimeout(claudeCode);
      expect(outcome).toEqual({ kind: "adopted", accessToken: "claude-access" });
      expect(endpoint.posted).toHaveLength(0);
      expect(savedRefreshToken()).toBe("claude-refresh");
    });

    it(`sends nothing and benches nothing while the ${name} lock stays held`, async () => {
      mkdirSync(locks()[name]);
      const endpoint = tokenEndpoint();
      const outcome = await refresh(endpoint.fetch, 300);
      expect(outcome).toEqual({ kind: "unavailable", reason: "claude-code-busy" });
      expect(endpoint.posted).toHaveLength(0);
      expect(savedRefreshToken()).toBe("single-use-refresh");
      // The other lock must not be left behind.
      expect(existsSync(locks()[name === "refresh" ? "legacy" : "refresh"])).toBe(false);
    });
  }

  it("holds both refresh locks during the request and releases every lock after", async () => {
    const held: boolean[] = [];
    const endpoint = tokenEndpoint(() => {
      held.push(existsSync(locks().refresh), existsSync(locks().legacy));
    });
    expect((await refresh(endpoint.fetch)).kind).toBe("refreshed");
    expect(held).toEqual([true, true]);
    expect(savedRefreshToken()).toBe("amble-refresh");
    for (const lock of Object.values(locks())) expect(existsSync(lock)).toBe(false);
  });

  it("writes the new tokens only after Claude Code's write lock is free", async () => {
    let whileHeld = "";
    const releaseWriteLock = () => {
      whileHeld = savedRefreshToken();
      rmSync(locks().write, { recursive: true });
    };
    const endpoint = tokenEndpoint(() => {
      mkdirSync(locks().write);
      setTimeout(releaseWriteLock, 250);
    });
    expect((await refresh(endpoint.fetch)).kind).toBe("refreshed");
    expect(whileHeld).toBe("single-use-refresh");
    expect(savedRefreshToken()).toBe("amble-refresh");
  });

  it("takes over locks a crashed Claude Code left behind", async () => {
    const old = new Date(Date.now() - 5 * 60_000);
    for (const lock of [locks().refresh, locks().legacy]) {
      mkdirSync(lock);
      utimesSync(lock, old, old);
    }
    expect((await refresh(tokenEndpoint().fetch, 500)).kind).toBe("refreshed");
  });

  it("keeps its locks fresh so Claude Code does not treat them as abandoned", async () => {
    let before = 0;
    let after = 0;
    const home = path.join(dir, "pool");
    const pool = new CredentialPool({ home, now: () => NOW });
    pool.setAdoptExternalLogins(true);
    seedPool(pool, { env: {}, homeDir: dir, platform: "linux" });
    const entry = pool.findBySource("anthropic", "claude_code")!;
    const slow: FetchLike = async (url, init) => {
      before = statSync(locks().refresh).mtimeMs;
      await new Promise((resolve) => setTimeout(resolve, 300));
      after = statSync(locks().refresh).mtimeMs;
      return tokenEndpoint().fetch(url, init);
    };
    await refreshPoolEntry(pool, "anthropic", entry.id, {
      fetch: slow,
      home,
      homeDir: dir,
      env: {},
      platform: "linux",
      now: () => NOW,
      failedAccessToken: "expired-access",
      lockUpdateMs: 50,
    });
    expect(after).toBeGreaterThan(before);
  });

  it("keeps a sign-in that changed while the request was in flight", async () => {
    const endpoint = tokenEndpoint(() =>
      writeLogin("fresh-login-access", "fresh-login-refresh", NOW + 3_600_000),
    );
    expect(await refresh(endpoint.fetch)).toEqual({
      kind: "adopted",
      accessToken: "fresh-login-access",
    });
    expect(savedRefreshToken()).toBe("fresh-login-refresh");
  });

  it("does not bring back a sign-in removed while the request was in flight", async () => {
    const endpoint = tokenEndpoint(() => rmSync(credentials));
    expect(await refresh(endpoint.fetch)).toEqual({ kind: "unavailable", reason: "signed-out" });
    expect(existsSync(credentials)).toBe(false);
  });

  it("locks the folder CLAUDE_SECURESTORAGE_CONFIG_DIR names, as Claude Code does", async () => {
    const secure = path.join(dir, "secure");
    mkdirSync(secure);
    writeFileSync(path.join(secure, ".credentials.json"), readFileSync(credentials, "utf8"));
    const env = { CLAUDE_SECURESTORAGE_CONFIG_DIR: secure };
    const home = path.join(dir, "pool");
    const pool = new CredentialPool({ home, now: () => NOW });
    pool.setAdoptExternalLogins(true);
    seedPool(pool, { env, homeDir: dir, platform: "linux" });
    const entry = pool.findBySource("anthropic", "claude_code")!;
    const held: boolean[] = [];
    const endpoint = tokenEndpoint(() => {
      held.push(existsSync(path.join(secure, ".oauth_refresh.lock")));
    });
    await refreshPoolEntry(pool, "anthropic", entry.id, {
      fetch: endpoint.fetch,
      home,
      homeDir: dir,
      env,
      platform: "linux",
      now: () => NOW,
      failedAccessToken: "expired-access",
    });
    expect(held).toEqual([true]);
  });
});
