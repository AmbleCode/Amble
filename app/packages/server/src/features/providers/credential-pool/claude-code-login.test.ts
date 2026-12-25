// Claude Code's shared sign-in file: it is never half written, a file that cannot be read is not a
// sign-out, and tokens a refresh already paid for are kept until they can be saved.
import { existsSync, linkSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import pino from "pino";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { MutableDaemonConfig, MutableDaemonConfigPatch } from "@getpaseo/protocol/messages";
import { writeClaudeCodeCredentials } from "./external-credentials.js";
import type { FetchLike } from "./oauth.js";
import { CredentialPool } from "./pool.js";
import { poolAccountHome, projectPool, type ProfileStore } from "./projection.js";
import { refreshPoolEntry } from "./refresh.js";
import { CredentialPoolRuntime } from "./runtime.js";
import { seedPool } from "./seed.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const CORRUPT = '{"claudeAiOauth": {"accessTo';
const FAR = 9e12;

let dir: string;
let file: string;
beforeEach(() => {
  dir = createTempDirSync("pool-claude-login-", { cleanup: "manual" });
  file = path.join(dir, ".claude", ".credentials.json");
  mkdirSync(path.dirname(file), { recursive: true });
});
afterEach(() => removeTempDirSync(dir));

function signIn(name: string, expiresAt = FAR): void {
  writeFileSync(
    file,
    JSON.stringify({
      claudeAiOauth: {
        accessToken: `${name}-access`,
        refreshToken: `${name}-refresh`,
        expiresAt,
        scopes: ["user:inference"],
      },
      mcpOAuth: { kept: true },
    }),
  );
}

const saved = () => JSON.parse(readFileSync(file, "utf8"));

function fakeStore(): ProfileStore & { providers: Record<string, unknown> } {
  const providers: Record<string, unknown> = {};
  return {
    providers,
    get: () => ({ providers }) as unknown as MutableDaemonConfig,
    patch: (patch: MutableDaemonConfigPatch) => {
      Object.assign(providers, patch.providers ?? {});
      for (const id of patch.removeProviders ?? []) delete providers[id];
      return { providers } as unknown as MutableDaemonConfig;
    },
  };
}

function adopted() {
  const home = path.join(dir, "pool");
  const pool = new CredentialPool({ home });
  pool.setAdoptExternalLogins(true);
  seedPool(pool, { homeDir: dir, env: {} });
  const entry = pool.findBySource("anthropic", "claude_code")!;
  return { home, pool, entry };
}

/** A token endpoint that answers once; `during` runs while the request is out. */
function rotating(during: () => void = () => {}) {
  const calls: string[] = [];
  const fetch: FetchLike = async (_url, init) => {
    calls.push(init.body);
    if (calls.length > 1) throw new Error("the refresh token is already spent");
    during();
    return {
      status: 200,
      headers: { get: () => null },
      text: async () =>
        JSON.stringify({
          access_token: "new-access",
          refresh_token: "new-refresh",
          expires_in: 3600,
        }),
    };
  };
  return { fetch, calls };
}

describe("writing the shared sign-in", () => {
  const tokens = { accessToken: "new-access", refreshToken: "new-refresh", expiresAtMs: FAR };

  it("replaces the file in one step and keeps every other key", () => {
    signIn("old");
    // A second name for the same file sees an in-place write, and not a replacement.
    const before = path.join(dir, "before.json");
    linkSync(file, before);
    writeClaudeCodeCredentials(tokens, { homeDir: dir, env: {} });
    expect(readFileSync(before, "utf8")).toContain("old-refresh");
    expect(saved()).toMatchObject({
      claudeAiOauth: { refreshToken: "new-refresh", scopes: ["user:inference"] },
      mcpOAuth: { kept: true },
    });
  });

  it("refuses to write over a file it cannot read", () => {
    writeFileSync(file, CORRUPT);
    expect(() => writeClaudeCodeCredentials(tokens, { homeDir: dir, env: {} })).toThrow();
    expect(readFileSync(file, "utf8")).toBe(CORRUPT);
  });
});

describe("a sign-in file that cannot be read", () => {
  function projected() {
    signIn("old");
    const state = adopted();
    const store = fakeStore();
    const project = () =>
      projectPool({ pool: state.pool, store, paseoHome: dir, homeDir: dir, env: {} });
    project();
    const home = poolAccountHome(dir, "claude", state.entry.id);
    const session = path.join(home, "session.jsonl");
    writeFileSync(session, "history");
    const id = `cli-account-pool-${state.entry.id}`;
    return { ...state, store, project, home, session, id };
  }

  it("keeps the account, its connection and the chat's session files", () => {
    const f = projected();
    writeFileSync(file, CORRUPT);
    expect(seedPool(f.pool, { homeDir: dir, env: {} }).pruned).toEqual([]);
    expect(f.project().removed).toEqual([]);
    expect(f.store.providers[f.id]).toBeDefined();
    expect(existsSync(f.session)).toBe(true);
    expect(readFileSync(path.join(f.home, ".credentials.json"), "utf8")).toContain("old-access");
  });

  it("still signs out when the file is gone or holds no sign-in", () => {
    for (const signOut of [
      () => rmSync(file),
      () => writeFileSync(file, JSON.stringify({ mcpOAuth: {} })),
    ]) {
      const f = projected();
      signOut();
      expect(seedPool(f.pool, { homeDir: dir, env: {} }).pruned).toEqual([f.entry.id]);
      expect(f.project().removed).toEqual([f.id]);
    }
  });
});

describe("tokens a refresh already paid for", () => {
  function refreshing(during: () => void) {
    signIn("old", 1);
    const state = adopted();
    const api = rotating(during);
    const reported: string[] = [];
    const refresh = () =>
      refreshPoolEntry(state.pool, "anthropic", state.entry.id, {
        home: state.home,
        fetch: api.fetch,
        homeDir: dir,
        env: {},
        report: (code) => reported.push(code),
      });
    return { ...state, api, refresh, reported };
  }

  it("saves them once the file can be read again, without a second request", async () => {
    const f = refreshing(() => writeFileSync(file, CORRUPT));
    expect(await f.refresh()).toEqual({ kind: "benched" });
    expect(readFileSync(file, "utf8")).toBe(CORRUPT);
    expect(f.reported).toEqual(["CREDENTIAL_POOL_CLAUDE_LOGIN_UNSAVED"]);

    signIn("old", 1);
    expect(await f.refresh()).toEqual({ kind: "refreshed", accessToken: "new-access" });
    expect(saved().claudeAiOauth.refreshToken).toBe("new-refresh");
    expect(f.api.calls).toHaveLength(1);
  });

  it("are saved by the next pass of the running host", async () => {
    signIn("old", 1);
    const api = rotating(() => writeFileSync(file, CORRUPT));
    const runtime = new CredentialPoolRuntime({
      home: path.join(dir, "pool"),
      paseoHome: dir,
      store: fakeStore(),
      logger: pino({ level: "silent" }),
      homeDir: dir,
      env: {},
      fetch: api.fetch,
      profileFetch: async () => ({ status: 404, text: async () => "" }) as never,
    });
    runtime.pool.setAdoptExternalLogins(true);
    await runtime.tick();
    expect(api.calls).toHaveLength(1);

    // Restored with an expiry far away, so only the saved rotation can change the file.
    signIn("old");
    await runtime.tick();
    expect(saved().claudeAiOauth.refreshToken).toBe("new-refresh");
    expect(api.calls).toHaveLength(1);
    runtime.dispose();
  });

  it("are saved when adopting other tools' logins is turned off during the request", async () => {
    let pool: CredentialPool | undefined;
    const f = refreshing(() => pool!.setAdoptExternalLogins(false));
    pool = f.pool;
    expect(await f.refresh()).toEqual({ kind: "refreshed", accessToken: "new-access" });
    expect(saved().claudeAiOauth.refreshToken).toBe("new-refresh");
  });

  it("are dropped when the person has signed in again meanwhile", async () => {
    const f = refreshing(() => writeFileSync(file, CORRUPT));
    await f.refresh();
    signIn("other");
    expect(await f.refresh()).toEqual({ kind: "adopted", accessToken: "other-access" });
    expect(saved().claudeAiOauth.refreshToken).toBe("other-refresh");
  });

  it("do not bring back a sign-in that was removed", async () => {
    const f = refreshing(() => writeFileSync(file, CORRUPT));
    await f.refresh();
    rmSync(file);
    expect(await f.refresh()).toEqual({ kind: "unavailable", reason: "signed-out" });
    expect(existsSync(file)).toBe(false);
  });
});
