import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import type { MutableDaemonConfig, MutableDaemonConfigPatch } from "@getpaseo/protocol/messages";
import {
  ProviderConnections,
  managedNativeAccountProviders,
} from "../../features/providers/provider-keys/index.js";
import { openCodeAccountEnv } from "./providers/opencode/index.js";
import type { OmpRuntimeSession } from "./providers/omp/index.js";
import { buildProviderRegistry } from "./provider-registry.js";
import { ProviderSnapshotManager } from "./provider-snapshot-manager.js";
import { createTestLogger } from "../../test-utils/test-logger.js";
import type { AgentClient, AgentModelDefinition } from "./agent-sdk-types.js";

const homes: string[] = [];
afterEach(() => {
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});
function fixture(platform?: NodeJS.Platform) {
  const home = mkdtempSync(path.join(tmpdir(), "amble-native-registry-"));
  homes.push(home);
  let config = { providers: {} } as MutableDaemonConfig;
  const store = {
    get: () => config,
    patch: (patch: MutableDaemonConfigPatch) => {
      const providers = { ...config.providers };
      for (const [id, value] of Object.entries(patch.providers ?? {}))
        providers[id] = { ...providers[id], ...value };
      return (config = { ...config, providers } as MutableDaemonConfig);
    },
  };
  return { home, store, connections: new ProviderConnections(store, home, { platform }) };
}

test("configured Gemini ACP homes expose a separate native switching pool while API and arbitrary ACP profiles do not", () => {
  const logger = createTestLogger();
  const snapshots = new ProviderSnapshotManager({
    logger,
    providerOverrides: {
      "gemini-work": {
        extends: "acp",
        label: "Gemini work",
        command: ["gemini", "--acp"],
        env: {
          GEMINI_CLI_HOME: "/native/work",
          GEMINI_API_KEY: "",
          GOOGLE_API_KEY: "",
          GOOGLE_APPLICATION_CREDENTIALS: "",
          GOOGLE_GENAI_USE_VERTEXAI: "",
          GOOGLE_GEMINI_BASE_URL: "",
        },
      },
      "gemini-api": {
        label: "Gemini API",
        extends: "acp",
        command: ["gemini", "--acp"],
        env: { GEMINI_API_KEY: "fixture-key" },
      },
      "other-acp": {
        label: "Other ACP",
        extends: "acp",
        command: ["untrusted", "--acp"],
        env: { GEMINI_CLI_HOME: "/native/work" },
      },
      agy: {
        label: "Antigravity (AGY)",
        extends: "acp",
        command: ["npx", "-y", "paseo-agy-acp@2.4.1"],
        env: { GEMINI_CLI_HOME: "/native/work", AGY_ACP_STATE_DIR: "/native/agy-queue" },
      },
      "codex-other-command": {
        extends: "codex",
        label: "Other command",
        command: ["gemini", "--acp"],
        env: { CODEX_HOME: "/native/codex" },
      },
    },
  });
  try {
    const definitions = snapshots.getAgentManagerProviderState().providerDefinitions;
    expect(definitions["gemini-work"]).toMatchObject({
      label: "Gemini work",
      cliAccountSource: "gemini",
      cliAccountKey: expect.stringMatching(/^[a-f0-9]{64}$/),
    });
    expect(definitions["gemini-api"]?.cliAccountSource).toBeUndefined();
    expect(definitions["other-acp"]?.cliAccountSource).toBeUndefined();
    // Shared Google names/storage hints and an Admission queue are not login isolation proof.
    expect(definitions["agy"]?.cliAccountSource).toBeUndefined();
    expect(definitions["codex-other-command"]?.cliAccountSource).not.toBe("gemini");
  } finally {
    snapshots.destroy();
  }
});

test.each([
  ["codex", undefined],
  ["claude", undefined],
  ["copilot", undefined],
  ["omp", "anthropic"],
  ["opencode", "openai"],
] as const)(
  "managed %s replacement models require authoritative native discovery",
  async (provider, service) => {
    const { store, connections } = fixture("linux");
    const account = connections.execute({
      operation: "save-account",
      provider,
      service,
      name: "Catalog",
    }).entries[0]!;
    store.patch({
      providers: {
        [account.id]: {
          models: [
            { id: "native/available", label: "My label", isDefault: true },
            { id: "foreign/injected", label: "Injected" },
          ],
          additionalModels: [
            { id: "native/unavailable", label: "Unavailable", isSelectable: true },
            { id: "native/nonexistent", label: "Nonexistent" },
          ],
        },
      },
    });
    const registry = buildProviderRegistry(createTestLogger(), {
      providerOverrides: store.get().providers,
    });
    const nativeModels: AgentModelDefinition[] = [
      { provider: account.id, id: "native/available", label: "Native label" },
      { provider: account.id, id: "native/unavailable", label: "Unavailable", isSelectable: false },
    ];
    const fetchCatalog = vi.fn(async () => ({ models: nativeModels, modes: [] }));
    const client = {
      provider: account.id,
      capabilities: {},
      fetchCatalog,
    } as unknown as AgentClient;
    const definition = registry[account.id]!;
    const catalog = await definition.fetchCatalog({ scope: "global", force: true }, client);
    expect(fetchCatalog).toHaveBeenCalledOnce();
    expect(catalog.models).toEqual([
      expect.objectContaining({ id: "native/available", label: "My label", isDefault: true }),
      expect.objectContaining({ id: "native/unavailable", isSelectable: false }),
    ]);
    nativeModels.splice(0);
    expect(
      (await definition.fetchCatalog({ scope: "global", force: true }, client)).models,
    ).toEqual([]);
    expect(fetchCatalog).toHaveBeenCalledTimes(2);
  },
);

test("managed OMP wrapped and definition catalogs cannot add models outside native service discovery", async () => {
  const { store, connections } = fixture();
  const account = connections.execute({
    operation: "save-account",
    provider: "omp",
    service: "anthropic",
    name: "Catalog",
  }).entries[0]!;
  store.patch({
    providers: {
      [account.id]: {
        additionalModels: [
          { id: "anthropic/available", label: "My label" },
          { id: "openai/foreign", label: "Foreign" },
          { id: "anthropic/nonexistent", label: "Nonexistent" },
        ],
      },
    },
  });
  const getAvailableModels = vi.fn(async () => [
    { provider: "anthropic", id: "available", name: "Available" },
    { provider: "openai", id: "foreign", name: "Foreign" },
  ]);
  const close = vi.fn(async () => {});
  const runtimeSession = { getAvailableModels, close } as unknown as OmpRuntimeSession;
  const logger = createTestLogger();
  const registry = buildProviderRegistry(logger, {
    providerOverrides: store.get().providers,
    ompRuntime: { startSession: vi.fn(async () => runtimeSession) },
  });
  const definition = registry[account.id]!;
  const client = definition.createClient(logger);
  try {
    const wrappedCatalog = await client.fetchCatalog({ scope: "global", force: true });
    expect(wrappedCatalog.models).toEqual([
      expect.objectContaining({ id: "anthropic/available", label: "My label" }),
    ]);
    const catalog = await definition.fetchCatalog({ scope: "global", force: true }, client);
    expect(catalog.models.map((model) => model.id)).toEqual(["anthropic/available"]);
    expect(getAvailableModels).toHaveBeenCalledTimes(2);
    expect(close).toHaveBeenCalledTimes(2);
  } finally {
    await client.shutdown?.();
  }
});

test.each([false, true])(
  "managed OMP registry accepts host proof flags (verified=%s) and uses its native home",
  async (verified) => {
    const { home, store, connections } = fixture();
    const account = connections.execute({
      operation: "save-account",
      provider: "omp",
      service: "anthropic",
      name: "Work",
    }).entries[0]!;
    connections.recordNativeLogin(account.id);
    if (verified)
      await connections.verifyAccount(account.id, {
        checkAuth: async () => true,
        refresh: async () => true,
      });
    const close = vi.fn(async () => {});
    const session = {
      getLoginProviders: async () => [
        { id: "anthropic", name: "Anthropic", available: true, authenticated: verified },
      ],
      onEvent: () => () => {},
      close,
    } as unknown as OmpRuntimeSession;
    const startSession = vi.fn(async () => session);
    const logger = createTestLogger();
    const registry = buildProviderRegistry(logger, {
      providerOverrides: store.get().providers,
      ompAccountRoot: path.join(home, "omp-accounts"),
      ompRuntime: { startSession },
    });
    const client = registry[account.id]!.createClient(logger);
    const setup = client.createNativeAccountSetup!({ service: "anthropic" })!;
    try {
      expect(await setup.check()).toMatchObject({
        auth: verified ? "authenticated" : "required",
        accountService: "anthropic",
      });
      expect(startSession).toHaveBeenCalledWith(
        expect.objectContaining({
          noSession: true,
          env: expect.objectContaining({
            PI_CODING_AGENT_DIR: path.join(home, "omp-accounts", account.id),
            LYRE_NATIVE_ACCOUNT_SERVICE: "anthropic",
            LYRE_NATIVE_ACCOUNT_VERIFIED: verified ? "1" : "",
          }),
        }),
      );
    } finally {
      await setup.cancel();
      await client.shutdown?.();
    }
    expect(close).toHaveBeenCalled();
  },
);

test("OpenCode host activation requires native callback proof and a fresh catalog; Windows managed capability stays gated", async () => {
  expect(managedNativeAccountProviders("win32")).not.toContain("opencode");
  expect(managedNativeAccountProviders("linux")).toContain("opencode");
  const { home, store, connections } = fixture("linux");
  const account = connections.execute({
    operation: "save-account",
    provider: "opencode",
    service: "openai",
    name: "Work",
  }).entries[0]!;
  expect(store.get().providers[account.id]).toMatchObject({
    enabled: false,
    env: { LYRE_OPENCODE_ACCOUNT_HOME: path.join(home, "opencode-accounts", account.id) },
  });
  const deps = { checkAuth: async () => true, refresh: async () => true };
  expect((await connections.verifyAccount(account.id, deps)).diagnostic).toContain(
    "PROVIDER_ACCOUNT_LOGIN_FAILED",
  );
  connections.recordNativeLogin(account.id);
  expect(
    (await connections.verifyAccount(account.id, { ...deps, refresh: async () => false }))
      .diagnostic,
  ).toContain("PROVIDER_ACCOUNT_SAVE_FAILED");
  expect((await connections.verifyAccount(account.id, deps)).diagnostic).toBeUndefined();
  const logger = createTestLogger();
  const registry = buildProviderRegistry(logger, {
    providerOverrides: store.get().providers,
    openCodeAccountRoot: path.join(home, "opencode-accounts"),
  });
  const client = registry[account.id]!.createClient(logger);
  const setup = client.createNativeAccountSetup!({ openUrl: async () => {} })!;
  try {
    // Discovery must not start a native server or infer authentication from saved data.
    expect(await setup.check()).toMatchObject({
      auth: "unknown",
      accountServices: [{ id: "openai" }],
    });
  } finally {
    await setup.cancel();
    await client.shutdown?.();
  }
  const windows = new ProviderConnections(store, home, { platform: "win32" });
  expect(
    windows.execute({
      operation: "save-account",
      provider: "opencode",
      service: "openai",
      name: "Windows",
    }).diagnostic,
  ).toContain("PROVIDER_ACCOUNT_UNSUPPORTED");
});

test.each([false, true])(
  "OpenCode snapshots expose a scoped Automatic identity only after private host proof (verified=%s)",
  async (verified) => {
    const id = "cli-account-fixture";
    const env = {
      ...openCodeAccountEnv(path.resolve("fixture-account"), "openai"),
      LYRE_NATIVE_ACCOUNT_VERIFIED: verified ? "1" : "",
    };
    const manager = new ProviderSnapshotManager({
      logger: createTestLogger(),
      providerOverrides: {
        [id]: {
          extends: "opencode",
          label: "Fixture",
          enabled: false,
          params: {
            ambleCliAccount: true,
            ambleCliAccountService: "openai",
            ambleCliAccountVerified: verified,
          },
          env,
        },
      },
    });
    try {
      const entry = await manager.getProvider({ provider: id, wait: false });
      if (verified)
        expect(entry).toMatchObject({
          cliAccountSource: "opencode",
          cliAccountService: "openai",
          cliAccountKey: expect.stringMatching(/^[a-f0-9]{64}$/),
        });
      else expect(entry.cliAccountSource).toBeUndefined();
    } finally {
      manager.destroy();
    }
  },
);
