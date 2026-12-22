import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { importHermesPool, previewHermesImport } from "./hermes-import.js";
import { CredentialPool, POOL_FILE_NAME } from "./pool.js";
import { reconcilePool } from "./reconcile.js";
import { numberedEnvKeys, seedPool } from "./seed.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

let dir: string;
beforeEach(() => {
  dir = createTempDirSync("pool-seed-", { cleanup: "manual" });
});
afterEach(() => removeTempDirSync(dir));

function jwt(claims: Record<string, unknown>): string {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${encode({ alg: "none" })}.${encode(claims)}.sig`;
}

function writeClaude(home: string, oauth: Record<string, unknown>) {
  mkdirSync(path.join(home, ".claude"), { recursive: true });
  writeFileSync(
    path.join(home, ".claude", ".credentials.json"),
    JSON.stringify({ claudeAiOauth: oauth }),
  );
}

describe("seedPool", () => {
  it("adopts nothing from Claude Code or Codex while adoption is off", () => {
    writeClaude(dir, { accessToken: "a", refreshToken: "r", expiresAt: 1 });
    const pool = new CredentialPool({ home: path.join(dir, "pool") });
    expect(seedPool(pool, { homeDir: dir, env: {} }).added).toEqual([]);
  });

  it("borrows the Claude Code login and never persists its tokens", () => {
    writeClaude(dir, {
      accessToken: "claude-access",
      refreshToken: "claude-refresh",
      expiresAt: 9e12,
    });
    const home = path.join(dir, "pool");
    const pool = new CredentialPool({ home });
    pool.setAdoptExternalLogins(true);
    const result = seedPool(pool, { homeDir: dir, env: {} });
    expect(result.added).toHaveLength(1);
    expect(pool.list("anthropic")[0]).toMatchObject({ source: "claude_code", authType: "oauth" });
    const onDisk = readFileSync(path.join(home, POOL_FILE_NAME), "utf8");
    expect(onDisk).not.toContain("claude-access");
    expect(onDisk).not.toContain("claude-refresh");
  });

  it("prunes the borrowed login when Claude Code signs out", () => {
    writeClaude(dir, { accessToken: "a", refreshToken: "r", expiresAt: 9e12 });
    const pool = new CredentialPool({ home: path.join(dir, "pool") });
    pool.setAdoptExternalLogins(true);
    seedPool(pool, { homeDir: dir, env: {} });
    rmSync(path.join(dir, ".claude"), { recursive: true });
    expect(seedPool(pool, { homeDir: dir, env: {} }).pruned).toHaveLength(1);
    expect(pool.list("anthropic")).toEqual([]);
  });

  it("copies the Codex CLI tokens when unexpired and skips a second login to the same account", () => {
    const access = jwt({
      exp: Math.floor(Date.now() / 1000) + 3600,
      sub: "user-1",
      "https://api.openai.com/auth": { chatgpt_account_id: "acct-1" },
    });
    mkdirSync(path.join(dir, ".codex"));
    writeFileSync(
      path.join(dir, ".codex", "auth.json"),
      JSON.stringify({ tokens: { access_token: access, refresh_token: "codex-refresh" } }),
    );
    const pool = new CredentialPool({ home: path.join(dir, "pool") });
    pool.setAdoptExternalLogins(true);
    expect(seedPool(pool, { homeDir: dir, env: {} }).added).toHaveLength(1);
    expect(pool.list("openai-codex")[0]).toMatchObject({
      source: "device_code",
      refreshToken: "codex-refresh",
    });
    expect(seedPool(pool, { homeDir: dir, env: {} }).added).toHaveLength(0);
  });

  it("skips expired Codex CLI tokens", () => {
    mkdirSync(path.join(dir, ".codex"));
    writeFileSync(
      path.join(dir, ".codex", "auth.json"),
      JSON.stringify({
        tokens: { access_token: jwt({ exp: 1 }), refresh_token: "r" },
      }),
    );
    const pool = new CredentialPool({ home: path.join(dir, "pool") });
    pool.setAdoptExternalLogins(true);
    expect(seedPool(pool, { homeDir: dir, env: {} }).added).toEqual([]);
  });

  it("seeds numbered env keys without the adoption switch, warns, and prunes removed ones", () => {
    const pool = new CredentialPool({ home: path.join(dir, "pool") });
    const env = { OPENROUTER_API_KEY: "a", OPENROUTER_API_KEY_2: "b" };
    const first = seedPool(pool, { env });
    expect(first.added).toHaveLength(2);
    expect(first.envIngestionWarnings).toEqual(["openrouter"]);
    const pruned = seedPool(pool, { env: { OPENROUTER_API_KEY: "a" } });
    expect(pruned.pruned).toHaveLength(1);
    expect(pool.list("openrouter")).toHaveLength(1);
  });

  it("does not bring back an env key the person removed", () => {
    const pool = new CredentialPool({ home: path.join(dir, "pool") });
    const env = { OPENROUTER_API_KEY: "a" };
    seedPool(pool, { env });
    pool.removeEntry("openrouter", pool.list("openrouter")[0].id);
    expect(seedPool(pool, { env }).added).toEqual([]);
  });
});

describe("numberedEnvKeys", () => {
  it("stops at the first gap", () => {
    const keys = numberedEnvKeys("K", { K: "a", K_2: "b", K_4: "d" });
    expect(keys.map((key) => key.variable)).toEqual(["K", "K_2"]);
  });
});

describe("Hermes import", () => {
  function hermesHome() {
    const home = path.join(dir, "hermes");
    mkdirSync(home);
    writeFileSync(
      path.join(home, "auth.json"),
      JSON.stringify({
        credential_pool: {
          anthropic: [
            {
              auth_type: "api_key",
              source: "manual",
              label: "second",
              priority: 1,
              access_token: "sk-2",
            },
            {
              auth_type: "api_key",
              source: "manual",
              label: "first",
              priority: 0,
              access_token: "sk-1",
            },
            {
              auth_type: "oauth",
              source: "hermes_pkce",
              label: "login",
              priority: 2,
              access_token: "oat",
              refresh_token: "rt",
              expires_at_ms: 5,
            },
            {
              auth_type: "api_key",
              source: "env:ANTHROPIC_API_KEY",
              label: "env",
              priority: 3,
              access_token: "sk-3",
            },
          ],
        },
      }),
    );
    writeFileSync(
      path.join(home, "config.yaml"),
      "model: x\ncredential_pool_strategies:\n  anthropic: least_used\n  openrouter: bogus\nother: 1\n",
    );
    return home;
  }

  it("copies manual keys and OAuth logins with tokens, priorities and strategies", () => {
    const preview = previewHermesImport(hermesHome())!;
    expect(preview.skippedBorrowed).toBe(1);
    expect(preview.strategies).toEqual({ anthropic: "least_used" });
    const pool = new CredentialPool({ home: path.join(dir, "pool") });
    expect(importHermesPool(pool, preview)).toMatchObject({ added: 3, strategies: 1 });
    expect(pool.list("anthropic").map((e) => e.label)).toEqual(["first", "second", "login"]);
    expect(pool.list("anthropic")[2]).toMatchObject({
      authType: "oauth",
      source: "manual:oauth",
      refreshToken: "rt",
    });
    expect(pool.strategyOf("anthropic")).toBe("least_used");
  });

  it("is idempotent", () => {
    const preview = previewHermesImport(hermesHome())!;
    const pool = new CredentialPool({ home: path.join(dir, "pool") });
    importHermesPool(pool, preview);
    expect(importHermesPool(pool, preview)).toMatchObject({ added: 0, skippedDuplicates: 3 });
  });

  it("returns null for a missing or invalid file", () => {
    expect(previewHermesImport(path.join(dir, "nope"))).toBeNull();
    const bad = path.join(dir, "bad");
    mkdirSync(bad);
    writeFileSync(path.join(bad, "auth.json"), "{");
    expect(previewHermesImport(bad)).toBeNull();
  });
});

describe("reconcilePool", () => {
  it("adds connections, drops orphans, keeps token-holding entries and respects suppression", () => {
    const pool = new CredentialPool({ home: dir });
    pool.addEntry({
      provider: "claude",
      label: "own",
      authType: "oauth",
      source: "manual:oauth",
      accessToken: "t",
    });
    const connections = [
      {
        connectionId: "k1",
        provider: "claude",
        label: "Key 1",
        authType: "api_key" as const,
        source: "manual",
      },
      {
        connectionId: "a1",
        provider: "claude",
        label: "Login",
        authType: "oauth" as const,
        source: "config:a1",
      },
    ];
    expect(reconcilePool(pool, connections).added).toHaveLength(2);
    expect(reconcilePool(pool, connections).added).toHaveLength(0);
    const mirrored = pool.list("claude").find((entry) => entry.source === "config:a1")!;
    pool.removeEntry("claude", mirrored.id);
    expect(reconcilePool(pool, connections).added).toHaveLength(0);
    expect(reconcilePool(pool, [connections[1]]).removed).toHaveLength(1);
    expect(pool.list("claude").map((entry) => entry.label)).toEqual(["own"]);
  });
});
