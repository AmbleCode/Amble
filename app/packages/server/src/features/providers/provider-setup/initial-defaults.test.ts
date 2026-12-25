import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import type { MutableDaemonConfig } from "@getpaseo/protocol/messages";
import type { ProviderSetupState } from "@getpaseo/protocol/provider-setup";
import { cloudPreinstalledProviders, startProviderDefaults } from "./initial-defaults.js";
import { startInitialProviderChecks } from "./index.js";
import {
  loadPersistedConfig,
  readPersistedConfig,
  savePersistedConfig,
  type PersistedConfig,
} from "../../../server/persisted-config.js";
import { resolveConfigFromPersisted } from "../../../server/config.js";
import { ProviderSnapshotManager } from "../../../server/agent/provider-snapshot-manager.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const homes: string[] = [];
afterEach(() => {
  for (const home of homes.splice(0)) removeTempDirSync(home);
});

function fixture() {
  const home = createTempDirSync("amble-provider-defaults-", { cleanup: "manual" });
  homes.push(home);
  loadPersistedConfig(home);
  const read = () => readPersistedConfig(home);
  const save = (config: PersistedConfig) => savePersistedConfig(home, config);
  let listener: ((providers: MutableDaemonConfig["providers"]) => void) | undefined;
  const edit = (providers: MutableDaemonConfig["providers"]) => {
    const current = read();
    save({ ...current, agents: { ...current.agents, providers } });
    listener?.(providers);
  };
  const applyProviders = vi.fn((providers: MutableDaemonConfig["providers"]) => {
    edit({ ...read().agents?.providers, ...providers });
  });
  const unsubscribe = vi.fn();
  const check = vi.fn(async (_provider: string): Promise<ProviderSetupState> => state(false));
  const options = {
    read,
    save: vi.fn(save),
    applyProviders,
    check,
    disposeSetup: vi.fn(),
    subscribe: (callback: typeof listener) => {
      listener = callback;
      return unsubscribe;
    },
    onError: vi.fn(),
  };
  return { home, read, save, edit, options, unsubscribe };
}

function state(
  installed: boolean,
  auth: ProviderSetupState["auth"] = "unknown",
): ProviderSetupState {
  return { installed, auth, login: "idle", canLogin: false };
}

test("a fresh home disables unmanaged providers before any check or catalog discovery", async () => {
  const f = fixture();
  const persisted = f.read();
  const config = resolveConfigFromPersisted(f.home, persisted, { env: {} });
  const manager = new ProviderSnapshotManager({
    logger: createTestLogger(),
    providerOverrides: config.providerOverrides,
  });
  try {
    const entries = manager.getSnapshot().records.map(({ entry }) => entry);
    for (const provider of ["claude", "codex", "copilot", "opencode", "pi", "omp"])
      expect(entries.find((entry) => entry.provider === provider)).toMatchObject({
        enabled: false,
        status: "unavailable",
      });
    // OmniRoute was removed (ADR-0246): no seed is written for it.
    expect(persisted.agents?.providers?.omniroute).toBeUndefined();
    expect(persisted.agents?.providers?.["amble-ai"]).toBeUndefined();
    expect(persisted.agents?.initialProviderChecksPending).toBe(true);
  } finally {
    await manager.shutdown();
  }
});

test("enables only installed authenticated CLIs and persists the result once", async () => {
  const f = fixture();
  f.options.check.mockImplementation(async (provider) => {
    if (provider === "claude" || provider === "codex") return state(true, "authenticated");
    if (provider === "copilot") return state(true, "required");
    return state(false, "authenticated");
  });
  await startProviderDefaults(f.options).completion;
  expect(f.options.applyProviders).toHaveBeenCalledExactlyOnceWith({
    claude: { enabled: true },
    codex: { enabled: true },
  });
  expect(f.read().agents?.providers?.copilot?.enabled).toBe(false);
  expect(f.read().agents?.initialProviderChecksPending).toBeUndefined();
  const count = f.options.check.mock.calls.length;
  await startProviderDefaults(f.options).completion;
  expect(f.options.check).toHaveBeenCalledTimes(count);
  expect(f.unsubscribe).toHaveBeenCalledOnce();
});

test.each(["required", "unknown"] as const)(
  "installed CLI with %s auth stays disabled",
  async (auth) => {
    const f = fixture();
    f.options.check.mockResolvedValue(state(true, auth));
    await startProviderDefaults(f.options).completion;
    expect(f.options.applyProviders).not.toHaveBeenCalled();
    expect(
      Object.values(f.read().agents?.providers ?? {}).every((provider) => !provider?.enabled),
    ).toBe(true);
  },
);

test("one failed or timed-out probe does not prevent another ready CLI from enabling", async () => {
  const f = fixture();
  f.options.check.mockImplementation(async (provider) => {
    if (provider === "claude") throw new Error("PROVIDER_SETUP_TIMEOUT");
    return state(provider === "codex", "authenticated");
  });
  await startProviderDefaults(f.options).completion;
  expect(f.options.applyProviders).toHaveBeenCalledExactlyOnceWith({ codex: { enabled: true } });
  expect(f.read().agents?.providers?.claude?.enabled).toBe(false);
});

test.each([
  {},
  { agents: { providers: { codex: { enabled: false }, claude: { enabled: true } } } },
])(
  "existing installations retain defaults and explicit choices without probes",
  async (existing) => {
    const f = fixture();
    writeFileSync(join(f.home, "config.json"), JSON.stringify(existing));
    await startProviderDefaults(f.options).completion;
    expect(f.options.check).not.toHaveBeenCalled();
    expect(f.options.save).not.toHaveBeenCalled();
    expect(f.read()).toEqual(existing);
  },
);

test("preserves provider edits made before initial checks", async () => {
  const f = fixture();
  f.edit({ ...f.read().agents?.providers, codex: { enabled: false, command: ["custom-codex"] } });
  f.options.check.mockResolvedValue(state(true, "authenticated"));
  await startProviderDefaults(f.options).completion;
  expect(f.options.check.mock.calls.map(([provider]) => provider)).not.toContain("codex");
  expect(f.read().agents?.providers?.codex).toEqual({ enabled: false, command: ["custom-codex"] });
});

test("preserves an enable-then-disable choice and other config edits while checks are pending", async () => {
  const f = fixture();
  let finish!: (value: ProviderSetupState) => void;
  f.options.check.mockImplementation((provider) =>
    provider === "codex"
      ? new Promise((resolve) => {
          finish = resolve;
        })
      : Promise.resolve(state(false)),
  );
  const started = startProviderDefaults(f.options);
  await vi.waitFor(() => expect(finish).toBeDefined());
  f.edit({ ...f.read().agents?.providers, codex: { enabled: true } });
  f.edit({ ...f.read().agents?.providers, codex: { enabled: false } });
  f.save({ ...f.read(), daemon: { ...f.read().daemon, displayName: "My computer" } });
  finish(state(true, "authenticated"));
  await started.completion;
  expect(f.options.applyProviders).not.toHaveBeenCalled();
  expect(f.read().agents?.providers?.codex?.enabled).toBe(false);
  expect(f.read().daemon?.displayName).toBe("My computer");
});

test("disposal prevents late activation and retains pending checks for the next startup", async () => {
  const f = fixture();
  let finish!: (value: ProviderSetupState) => void;
  f.options.check.mockImplementation((provider) =>
    provider === "codex"
      ? new Promise((resolve) => {
          finish = resolve;
        })
      : Promise.resolve(state(false)),
  );
  const started = startProviderDefaults(f.options);
  await vi.waitFor(() => expect(finish).toBeDefined());
  started.dispose();
  finish(state(true, "authenticated"));
  await started.completion;
  expect(f.options.applyProviders).not.toHaveBeenCalled();
  expect(f.options.save).not.toHaveBeenCalled();
  expect(f.read().agents?.initialProviderChecksPending).toBe(true);
});

test("disposal before startup does not probe or subscribe", async () => {
  const f = fixture();
  const started = startProviderDefaults(f.options);
  started.dispose();
  await started.completion;
  expect(f.options.check).not.toHaveBeenCalled();
  expect(f.options.save).not.toHaveBeenCalled();
});

test("failed activation keeps defaults disabled and pending without exposing failure details", async () => {
  const f = fixture();
  f.options.check.mockResolvedValue(state(true, "authenticated"));
  f.options.applyProviders.mockImplementation(() => {
    throw new Error("private provider output");
  });
  await startProviderDefaults(f.options).completion;
  expect(f.options.onError).toHaveBeenCalledExactlyOnceWith();
  expect(f.read().agents?.initialProviderChecksPending).toBe(true);
  expect(f.options.disposeSetup).toHaveBeenCalled();
});

test("the public setup owner checks native auth without initiating login", async () => {
  const f = fixture();
  const login = vi.fn();
  const cancel = vi.fn(async () => undefined);
  const resolve = vi.fn(async (provider: string) => ({
    base: provider,
    installed: provider === "copilot",
    createNativeAccountSetup: () => ({
      check: async () => ({ auth: "authenticated" as const }),
      login,
      cancel,
    }),
  }));
  await startInitialProviderChecks({
    read: f.options.read,
    save: f.options.save,
    resolve,
    applyProviders: f.options.applyProviders,
    subscribe: f.options.subscribe,
    onError: f.options.onError,
  }).completion;
  expect(f.read().agents?.providers?.copilot?.enabled).toBe(true);
  expect(login).not.toHaveBeenCalled();
  expect(cancel).toHaveBeenCalledOnce();
  expect(f.options.onError).not.toHaveBeenCalled();
});

test("a cloud image's own CLIs are switched on once found, before anyone signs in", async () => {
  const f = fixture();
  f.options.check.mockImplementation(async (provider) =>
    state(provider !== "opencode", "unauthenticated"),
  );
  await startProviderDefaults({
    ...f.options,
    preinstalled: new Set(["claude", "codex", "opencode"]),
  }).completion;
  const providers = f.read().agents?.providers;
  expect(providers?.claude).toEqual({ enabled: true });
  expect(providers?.codex).toEqual({ enabled: true });
  // Not found on disk, or not named by the image: unchanged.
  expect(providers?.opencode).toEqual({ enabled: false });
  expect(providers?.copilot).toEqual({ enabled: false });
});

test("the preinstalled list only applies on a cloud computer", () => {
  const list = { LYRE_CLOUD_PREINSTALLED_PROVIDERS: "claude, codex,,opencode" };
  expect([...cloudPreinstalledProviders(list)]).toEqual([]);
  expect([...cloudPreinstalledProviders({ ...list, LYRE_CLOUD_COMPUTER_ID: "c1" })]).toEqual([
    "claude",
    "codex",
    "opencode",
  ]);
  expect([...cloudPreinstalledProviders({ LYRE_CLOUD_COMPUTER_ID: "c1" })]).toEqual([]);
});
