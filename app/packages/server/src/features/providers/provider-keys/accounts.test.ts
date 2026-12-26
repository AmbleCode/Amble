import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import type { MutableDaemonConfig, MutableDaemonConfigPatch } from "@getpaseo/protocol/messages";
import { ProviderConnections } from "./accounts.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const homes: string[] = [];
afterEach(() => {
  for (const home of homes.splice(0)) removeTempDirSync(home);
});
function fixture() {
  const home = createTempDirSync("amble-account-store-", { cleanup: "manual" });
  homes.push(home);
  let config = { providers: {} } as MutableDaemonConfig;
  const store = {
    get: () => config,
    patch: (patch: MutableDaemonConfigPatch) => {
      const providers = { ...config.providers };
      for (const id of patch.removeProviders ?? []) delete providers[id];
      for (const [id, value] of Object.entries(patch.providers ?? {}))
        providers[id] = { ...providers[id], ...value };
      return (config = { ...config, providers } as MutableDaemonConfig);
    },
  };
  return { home, store, connections: new ProviderConnections(store, home) };
}
test("native accounts have isolated private homes, start inactive and reuse uncertain saves", () => {
  const { connections, store, home } = fixture();
  const work = connections.execute({ operation: "save-account", name: "Work" }).entries[0]!;
  const personal = connections.execute({ operation: "save-account", name: "Personal" }).entries[1]!;
  expect(work).toMatchObject({ name: "Work", enabled: false, kind: "cli-account" });
  expect(personal.id).not.toBe(work.id);
  const profile = store.get().providers[work.id] as { env: Record<string, string> };
  expect(profile.env).toMatchObject({
    CODEX_HOME: path.join(home, "codex-accounts", work.id),
    OPENAI_API_KEY: "",
    CODEX_API_KEY: "",
    CODEX_ACCESS_TOKEN: "",
    OPENAI_BASE_URL: "",
  });
  expect(readFileSync(path.join(profile.env.CODEX_HOME, "config.toml"), "utf8")).toContain(
    'cli_auth_credentials_store = "file"',
  );
  expect(connections.execute({ operation: "save-account", name: " work " }).entries).toHaveLength(
    2,
  );
  expect(connections.execute({ operation: "list" }).entries).toEqual([]);
  const publicList = connections.execute({ operation: "list-accounts" });
  expect(publicList.entries).toHaveLength(2);
  expect(JSON.stringify(publicList)).not.toContain(home);
});
test("Claude and Codex may use the same label with independent sign-ins and retry identity", () => {
  const { connections, store, home } = fixture();
  const codex = connections.execute({ operation: "save-account", provider: "codex", name: "Work" })
    .entries[0]!;
  const claude = connections
    .execute({ operation: "save-account", provider: "claude", name: "Work" })
    .entries.find((entry) => entry.provider === "claude")!;
  expect(claude.id).not.toBe(codex.id);
  expect(
    connections.execute({ operation: "save-account", provider: "claude", name: " work " }).entries,
  ).toHaveLength(2);
  const profile = store.get().providers[claude.id] as {
    env: Record<string, string>;
    extends: string;
  };
  expect(profile.extends).toBe("claude");
  expect(profile.env).toMatchObject({
    CLAUDE_CONFIG_DIR: path.join(home, "claude-accounts", claude.id),
    CLAUDE_SECURESTORAGE_CONFIG_DIR: path.join(home, "claude-accounts", claude.id),
    CLAUDE_CODE_ENVIRONMENT: "production",
    CLAUDE_CODE_CUSTOM_OAUTH_URL: "",
    CLAUDE_CODE_OAUTH_CLIENT_ID: "",
    ANTHROPIC_API_KEY: "",
    ANTHROPIC_AUTH_TOKEN: "",
    CLAUDE_CODE_OAUTH_TOKEN: "",
    ANTHROPIC_BASE_URL: "",
    CLAUDE_CODE_USE_BEDROCK: "",
    CLAUDE_CODE_USE_VERTEX: "",
    CLAUDE_CODE_USE_FOUNDRY: "",
  });
  expect(existsSync(path.join(profile.env.CLAUDE_CONFIG_DIR, "config.toml"))).toBe(false);
  expect(JSON.stringify(connections.execute({ operation: "list-accounts" }))).not.toContain(home);
});
test("a full API-key catalog cannot hide saved accounts or alter legacy list bounds", () => {
  const { connections } = fixture();
  const account = connections.execute({ operation: "save-account", name: "Work" }).entries[0]!;
  for (let index = 0; index < 100; index++)
    connections.execute({
      operation: "save",
      provider: "codex",
      name: `Key ${index}`,
      apiKey: "fixture",
    });
  expect(connections.execute({ operation: "list" }).entries).toHaveLength(100);
  expect(connections.execute({ operation: "list-accounts" }).entries).toEqual([account]);
});
test("removing an account in use is refused without disturbing its saved connection", () => {
  const { store, home, connections } = fixture();
  const account = connections.execute({ operation: "save-account", name: "Work" }).entries[0]!;
  const guarded = new ProviderConnections(store, home, {
    isAccountInUse: (id) => id === account.id,
  });
  expect(guarded.execute({ operation: "remove-account", id: account.id }).diagnostic).toContain(
    "PROVIDER_ACCOUNT_IN_USE",
  );
  expect(guarded.execute({ operation: "list-accounts" }).entries).toEqual([account]);
});
test("rename preserves enablement and home; removal retains native files and cannot remove unrelated profiles", () => {
  const { connections, store } = fixture();
  const account = connections.execute({ operation: "save-account", name: "Work" }).entries[0]!;
  const profile = store.get().providers[account.id] as { env: Record<string, string> };
  store.patch({ providers: { [account.id]: { enabled: true }, codex: { enabled: true } } });
  expect(connections.execute({ operation: "remove-account", id: "codex" }).diagnostic).toContain(
    "NOT_FOUND",
  );
  expect(
    connections.execute({ operation: "edit-account", id: account.id, name: "Team" }).entries[0],
  ).toMatchObject({ id: account.id, name: "Team", enabled: true });
  expect(store.get().providers[account.id]).toMatchObject({ env: profile.env });
  connections.execute({ operation: "save-account", name: "Other" });
  expect(
    connections.execute({ operation: "edit-account", id: account.id, name: "Other" }).diagnostic,
  ).toContain("NAME_EXISTS");
  connections.execute({ operation: "remove-account", id: account.id });
  expect(store.get().providers[account.id]).toBeUndefined();
  expect(existsSync(profile.env.CODEX_HOME)).toBe(true);
});

test("extended account catalog is negotiated and native proof waits for a fresh catalog", async () => {
  const { connections, store } = fixture();
  const account = connections
    .execute({ operation: "save-account", provider: "omp", service: "anthropic", name: "Work" })
    .entries.find((entry) => entry.provider === "omp")!;
  expect(account).toMatchObject({ service: "anthropic", enabled: false });
  expect(connections.execute({ operation: "list-accounts" }).entries).toEqual([]);
  expect(
    connections.execute({ operation: "list-accounts", catalogVersion: 3 }).entries,
  ).toHaveLength(1);
  const deps = { checkAuth: async () => true, refresh: async () => true };
  expect((await connections.verifyAccount(account.id, deps)).diagnostic).toContain(
    "PROVIDER_ACCOUNT_LOGIN_FAILED",
  );
  connections.recordNativeLogin(account.id);
  expect(
    (await connections.verifyAccount(account.id, { ...deps, refresh: async () => false }))
      .diagnostic,
  ).toContain("PROVIDER_ACCOUNT_SAVE_FAILED");
  expect(store.get().providers[account.id]).toMatchObject({
    enabled: false,
    params: { ambleCliAccountVerified: false },
    env: { LYRE_NATIVE_ACCOUNT_VERIFIED: "" },
  });
  expect((await connections.verifyAccount(account.id, deps)).diagnostic).toBeUndefined();
  expect(store.get().providers[account.id]).toMatchObject({
    enabled: true,
    params: { ambleCliAccountVerified: true },
    env: { LYRE_NATIVE_ACCOUNT_VERIFIED: "1" },
  });
});

test("native service scopes have independent retry and rename identity", () => {
  const { connections } = fixture();
  connections.execute({
    operation: "save-account",
    provider: "omp",
    service: "anthropic",
    name: "Work",
  });
  const accounts = connections.execute({
    operation: "save-account",
    provider: "omp",
    service: "openai-codex",
    name: "Work",
  }).entries;
  expect(accounts).toHaveLength(2);
  expect(
    connections.execute({ operation: "edit-account", id: accounts[1]!.id, name: "Work" })
      .diagnostic,
  ).toBeUndefined();
  expect(
    connections.execute({
      operation: "save-account",
      provider: "pi",
      service: "anthropic",
      name: "Unsupported",
    }).diagnostic,
  ).toContain("PROVIDER_ACCOUNT_UNSUPPORTED");
  expect(
    connections.execute({ operation: "save-account", provider: "omp", name: "Missing" }).diagnostic,
  ).toContain("PROVIDER_ACCOUNT_SERVICE_REQUIRED");
});

test("transferred account stays inactive during catalog qualification and after revocation", async () => {
  const f = fixture();
  const account = f.connections.execute({ operation: "save-account", name: "Imported" })
    .entries[0]!;
  f.store.patch({
    providers: {
      [account.id]: { params: { ambleCliAccount: true, ambleAccountTransferId: "transfer-id" } },
    },
  });
  let resolve!: (value: boolean) => void;
  let owner = true;
  const verification = f.connections.verifyAccount(account.id, {
    checkAuth: async () => true,
    refresh: () =>
      new Promise((r) => {
        resolve = r;
      }),
    assertAuthorized: () => {
      if (!owner) throw new Error("revoked");
    },
  });
  await Promise.resolve();
  await Promise.resolve();
  expect(f.store.get().providers[account.id].enabled).toBe(false);
  owner = false;
  resolve(true);
  expect((await verification).diagnostic).toContain("PROVIDER_ACCOUNT_SAVE_FAILED");
  expect(f.store.get().providers[account.id].enabled).toBe(false);
});

test("managed Claude launch isolates native secure storage and ambient federated profiles", () => {
  const f = fixture();
  const account = f.connections.execute({
    operation: "save-account",
    provider: "claude",
    name: "Copy",
    catalogVersion: 3,
  }).entries[0]!;
  const env = f.store.get().providers[account.id].env as Record<string, string>;
  expect(env.CLAUDE_SECURESTORAGE_CONFIG_DIR).toBe(env.CLAUDE_CONFIG_DIR);
  expect(env.ANTHROPIC_CONFIG_DIR).toBe(path.join(env.CLAUDE_CONFIG_DIR, "anthropic"));
  for (const key of [
    "CLAUDE_CODE_CUSTOM_OAUTH_URL",
    "CLAUDE_CODE_OAUTH_CLIENT_ID",
    "ANTHROPIC_PROFILE",
    "ANTHROPIC_FEDERATION_RULE_ID",
    "ANTHROPIC_ORGANIZATION_ID",
  ])
    expect(env[key]).toBe("");
});

test("an account copied by the retired transfer is flagged so the client can offer removal", () => {
  const { connections, store } = fixture();
  const entry = connections.execute({ operation: "save-account", name: "Copied" }).entries[0]!;
  expect(entry.copiedLogin).toBeUndefined();
  store.patch({
    providers: {
      [entry.id]: {
        params: {
          ...(store.get().providers[entry.id]!.params as Record<string, unknown>),
          ambleAccountTransferId: "00000000-0000-4000-8000-000000000001",
        },
      },
    },
  });
  const listed = connections.execute({ operation: "list-accounts" }).entries[0]!;
  expect(listed.copiedLogin).toBe(true);
  // The working login is never removed silently; removal is the owner's explicit action.
  expect(store.get().providers[entry.id]).toBeDefined();
});
