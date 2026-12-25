// Claude Code's sign-in in the macOS Keychain: read only after the person allows the copy, never
// removed on a failed read, and its refresh token never used.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import pino from "pino";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { MutableDaemonConfig, MutableDaemonConfigPatch } from "@getpaseo/protocol/messages";
import type { ProviderPoolInput } from "@getpaseo/protocol/credential-pool";
import {
  claudeCodeKeychainService,
  ClaudeCodeKeychain,
  securityKeychain,
  type KeychainItem,
  type KeychainPort,
} from "./claude-keychain.js";
import { readClaudeCodeCredentials, readClaudeCodeLogin } from "./external-credentials.js";
import type { FetchLike } from "./oauth.js";
import { POOL_FILE_NAME } from "./pool.js";
import { poolAccountHome, type ProfileStore } from "./projection.js";
import { refreshPoolEntry } from "./refresh.js";
import { CredentialPoolRuntime } from "./runtime.js";
import { CredentialPoolService } from "./service.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const FAR = 9e12;
const login = (name: string, expiresAt = FAR, refresh = `${name}-refresh`) =>
  JSON.stringify({
    claudeAiOauth: { accessToken: `${name}-access`, refreshToken: refresh, expiresAt },
  });

let dir: string;
beforeEach(() => {
  dir = createTempDirSync("pool-keychain-", { cleanup: "manual" });
});
afterEach(() => removeTempDirSync(dir));

function signInFile(text: string): void {
  mkdirSync(path.join(dir, ".claude"), { recursive: true });
  writeFileSync(path.join(dir, ".claude", ".credentials.json"), text);
}

/** A Keychain whose answer the test sets, recording every question. */
function fakeKeychain(initial: KeychainItem) {
  const state = { item: initial, secretReads: 0, existsChecks: 0 };
  const port: KeychainPort = {
    async readSecret() {
      state.secretReads += 1;
      return state.item;
    },
    async exists() {
      state.existsChecks += 1;
      return state.item.status === "found" ? { status: "found" } : state.item;
    },
  };
  return { state, port };
}

const found = (secret: string): KeychainItem => ({ status: "found", secret });

describe("the security command", () => {
  function recorded(code: number | null, stdout = "") {
    const calls: Array<[string, string[]]> = [];
    const port = securityKeychain(async (file, args) => {
      calls.push([file, args]);
      return { code, stdout };
    });
    return { port, calls };
  }

  it("is run by its absolute path, asking for the secret only when told to", async () => {
    const { port, calls } = recorded(0, "secret\n");
    expect(await port.readSecret("item")).toEqual({ status: "found", secret: "secret" });
    expect(await port.exists("item")).toEqual({ status: "found" });
    expect(calls).toEqual([
      ["/usr/bin/security", ["find-generic-password", "-s", "item", "-w"]],
      ["/usr/bin/security", ["find-generic-password", "-s", "item"]],
    ]);
  });

  it("tells an item that is not there from one it could not read", async () => {
    expect(await recorded(44).port.readSecret("item")).toEqual({ status: "missing" });
    // Locked, denied, canceled, timed out, and an empty answer.
    for (const code of [36, 51, 128, null])
      expect(await recorded(code).port.readSecret("item")).toEqual({ status: "unreadable" });
    expect(await recorded(0, "\n").port.readSecret("item")).toEqual({ status: "unreadable" });
  });

  it("names the item the way Claude Code does for a custom config folder", () => {
    const folder = path.join(dir, "other");
    const hash = createHash("sha256").update(folder).digest("hex").slice(0, 8);
    expect(claudeCodeKeychainService({ env: {} })).toBe("Claude Code-credentials");
    expect(claudeCodeKeychainService({ env: { CLAUDE_CONFIG_DIR: folder } })).toBe(
      `Claude Code-credentials-${hash}`,
    );
  });
});

describe("the cached answer", () => {
  function cached(item: KeychainItem) {
    const { state, port } = fakeKeychain(item);
    const flags = { adopting: true, allowed: true, now: 0 };
    const keychain = new ClaudeCodeKeychain({
      port,
      service: "item",
      adopting: () => flags.adopting,
      allowed: () => flags.allowed,
      now: () => flags.now,
    });
    return { keychain, state, flags };
  }

  it("asks once a minute, failures included, and again when a fresh answer is wanted", async () => {
    const f = cached({ status: "unreadable" });
    await Promise.all([f.keychain.refresh(), f.keychain.refresh()]);
    f.flags.now = 59_000;
    await f.keychain.refresh();
    expect(f.state.secretReads).toBe(1);
    await f.keychain.refresh(true);
    f.flags.now = 200_000;
    await f.keychain.refresh();
    expect(f.state.secretReads).toBe(3);
  });

  it("never reads the secret before the copy is allowed, and withholds it after", async () => {
    const f = cached(found(login("keychain")));
    f.flags.allowed = false;
    await f.keychain.refresh();
    expect(f.state).toMatchObject({ secretReads: 0, existsChecks: 1 });
    f.flags.allowed = true;
    await f.keychain.refresh();
    expect(f.keychain.snapshot()).toEqual(found(login("keychain")));
    f.flags.allowed = false;
    expect(f.keychain.snapshot()).toEqual({ status: "found" });
  });

  it("asks nothing while adopting other tools' logins is off", async () => {
    const f = cached(found(login("keychain")));
    f.flags.adopting = false;
    await f.keychain.refresh(true);
    expect(f.state).toMatchObject({ secretReads: 0, existsChecks: 0 });
  });
});

describe("choosing between the Keychain and the file ", () => {
  const read = (item: KeychainItem) =>
    readClaudeCodeLogin({
      adopt: true,
      env: {},
      homeDir: dir,
      keychain: { snapshot: () => item, refresh: async () => {} },
    });
  const chosen = (item: KeychainItem) => {
    const result = read(item);
    return result.status === "found" ? result.credentials : result.status;
  };

  it("uses the Keychain sign-in without its refresh token when there is no file", () => {
    expect(chosen(found(login("keychain")))).toMatchObject({
      accessToken: "keychain-access",
      refreshToken: "",
    });
  });

  it("prefers whichever is still valid, then the later expiry", () => {
    signInFile(login("file", FAR));
    expect(chosen(found(login("keychain", 1)))).toMatchObject({ accessToken: "file-access" });
    expect(chosen(found(login("keychain", FAR + 1)))).toMatchObject({
      accessToken: "keychain-access",
      refreshToken: "",
    });
    signInFile(login("file", 1));
    expect(chosen(found(login("keychain", FAR)))).toMatchObject({
      accessToken: "keychain-access",
    });
  });

  it("lets the file be renewed only when the Keychain holds a different refresh token", () => {
    signInFile(login("file", FAR));
    expect(chosen(found(login("keychain", 1)))).toMatchObject({ refreshToken: "file-refresh" });
    expect(chosen(found(login("keychain", 1, "file-refresh")))).toMatchObject({
      accessToken: "file-access",
      refreshToken: "",
    });
  });

  it("never hands out the file's refresh token when the Keychain could not be read", () => {
    signInFile(login("file", 1));
    for (const item of [{ status: "unreadable" }, { status: "found" }, found("not json")] as const)
      expect(chosen(item)).toMatchObject({ accessToken: "file-access", refreshToken: "" });
  });

  it("does not call it signed out when the Keychain could not be read and there is no file", () => {
    for (const item of [{ status: "unreadable" }, { status: "found" }] as const)
      expect(read(item)).toEqual({ status: "unreadable" });
    expect(read({ status: "missing" })).toEqual({ status: "missing" });
    expect(read(found("{}"))).toEqual({ status: "missing" });
  });

  it("reads the file as it is when the Keychain holds no sign-in", () => {
    signInFile(login("file"));
    for (const item of [{ status: "missing" }, found("{}")] as const)
      expect(chosen(item)).toMatchObject({ refreshToken: "file-refresh" });
  });

  it("reads nothing while adopting is off", () => {
    expect(
      readClaudeCodeCredentials({
        adopt: false,
        env: {},
        homeDir: dir,
        keychain: { snapshot: () => found(login("keychain")), refresh: async () => {} },
      }),
    ).toBeNull();
  });
});

describe("a host whose Claude Code sign-in is in the Keychain", () => {
  function host(item: KeychainItem = found(login("keychain"))) {
    const keychain = fakeKeychain(item);
    const providers: Record<string, unknown> = {};
    const store: ProfileStore = {
      get: () => ({ providers }) as unknown as MutableDaemonConfig,
      patch: (patch: MutableDaemonConfigPatch) => {
        Object.assign(providers, patch.providers ?? {});
        for (const id of patch.removeProviders ?? []) delete providers[id];
        return { providers } as unknown as MutableDaemonConfig;
      },
    };
    const requests: string[] = [];
    const fetch: FetchLike = async (url) => {
      requests.push(url);
      throw new Error("no request expected");
    };
    let time = 0;
    const runtime = new CredentialPoolRuntime({
      home: path.join(dir, "pool"),
      paseoHome: dir,
      store,
      logger: pino({ level: "silent" }),
      homeDir: dir,
      env: {},
      fetch,
      keychainPort: keychain.port,
      profileFetch: async () => ({ status: 404, text: async () => "" }) as never,
      usageFetch: async () => new Response("", { status: 500 }),
      now: () => time,
    });
    const service = new CredentialPoolService({ runtime, isAccountInUse: async () => false });
    const send = async (input: ProviderPoolInput) =>
      (await service.handle({ type: "provider.pool.request", requestId: "r", ...input })).payload;
    const nextPass = async () => {
      time += 61_000;
      await runtime.tick();
    };
    const entry = () => runtime.pool.findBySource("anthropic", "claude_code");
    const home = () => poolAccountHome(dir, "claude", entry()!.id);
    return { runtime, send, nextPass, entry, home, providers, requests, keychain: keychain.state };
  }

  const adopt = { operation: "set-adopt", enabled: true } as const;
  const adoptAndAllow = { ...adopt, allowKeychainCopy: true } as const;

  it("asks for approval first, and copies nothing without it", async () => {
    const h = host();
    expect((await h.send({ operation: "list" })).keychainCopy).toBe("needs-approval");
    expect((await h.send(adopt)).keychainCopy).toBe("needs-approval");
    await h.nextPass();
    expect(h.keychain.secretReads).toBe(0);
    expect(h.entry()).toBeUndefined();
    expect(existsSync(path.join(dir, "claude-accounts"))).toBe(false);
  });

  it("copies the access token, and never the refresh token, once the person allows it", async () => {
    const h = host();
    const response = await h.send(adoptAndAllow);
    expect(response.keychainCopy).toBe("allowed");
    const file = path.join(h.home(), ".credentials.json");
    const copy = readFileSync(file, "utf8");
    expect(copy).toContain("keychain-access");
    expect(copy).not.toContain("keychain-refresh");
    if (process.platform !== "win32") expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(readFileSync(path.join(dir, "pool", POOL_FILE_NAME), "utf8")).not.toContain("keychain-");
  });

  it("keeps the account, its folder and session files when a later read fails", async () => {
    const h = host();
    await h.send(adoptAndAllow);
    const session = path.join(h.home(), "session.jsonl");
    writeFileSync(session, "history");
    h.keychain.item = { status: "unreadable" };
    await h.nextPass();
    expect(h.entry()).toBeDefined();
    expect(existsSync(session)).toBe(true);
    expect(h.providers[`cli-account-pool-${h.entry()!.id}`]).toBeDefined();
  });

  it("signs out when the item is really gone", async () => {
    const h = host();
    await h.send(adoptAndAllow);
    h.keychain.item = { status: "missing" };
    await h.nextPass();
    expect(h.entry()).toBeUndefined();
  });

  it("removes the copy and asks again after adopting is turned off", async () => {
    const h = host();
    await h.send(adoptAndAllow);
    const file = path.join(h.home(), ".credentials.json");
    const off = await h.send({ operation: "set-adopt", enabled: false });
    expect(off.keychainCopy).toBe("needs-approval");
    expect(existsSync(file)).toBe(false);
    const reads = h.keychain.secretReads;
    await h.send(adopt);
    expect(h.keychain.secretReads).toBe(reads);
    expect(h.entry()).toBeUndefined();
  });

  it("ignores an approval sent while turning adopting off", async () => {
    const h = host();
    await h.send({ operation: "set-adopt", enabled: false, allowKeychainCopy: true });
    expect(h.runtime.pool.keychainCopyAllowed()).toBe(false);
    await h.send(adopt);
    expect(h.runtime.pool.keychainCopyAllowed()).toBe(false);
  });

  it("does not renew an old file sign-in while the Keychain cannot be read", async () => {
    signInFile(login("file", 1));
    const h = host({ status: "unreadable" });
    await h.send(adoptAndAllow);
    await h.nextPass();
    await refreshPoolEntry(h.runtime.pool, "anthropic", h.entry()!.id, {
      home: path.join(dir, "pool"),
      fetch: h.runtime.fetchImpl,
      ...h.runtime.externalEnv,
    });
    expect(h.requests).toEqual([]);
  });

  it("says nothing about a Keychain on a computer without one", async () => {
    const runtime = new CredentialPoolRuntime({
      home: path.join(dir, "pool"),
      paseoHome: dir,
      store: { get: () => ({ providers: {} }) as never, patch: () => ({}) as never },
      logger: pino({ level: "silent" }),
      homeDir: dir,
      env: {},
    });
    expect(runtime.keychainCopy()).toBeUndefined();
  });
});
