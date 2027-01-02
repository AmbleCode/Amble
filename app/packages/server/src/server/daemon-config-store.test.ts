// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";

import {
  DaemonConfigStore,
  applyMutableProviderConfigToOverrides,
  toWireDaemonConfig,
} from "./daemon-config-store.js";
import { loadConfig } from "./config.js";
import { DEFAULT_PREVIEW_IDLE_SETTINGS } from "@getpaseo/protocol/preview-idle";
import { loadPersistedConfig } from "./persisted-config.js";
import { resolveInitialOrchestrationConfig } from "./orchestration-config.js";
import { readSpeechSettings } from "./speech/speech-settings.js";
import type { PersistedConfig } from "./persisted-config.js";
import type { MutableDaemonConfig } from "@getpaseo/protocol/messages";
import { createTempDirSync, removeTempDirSync } from "../test-utils/temp-dir.js";

function usageEnabled(persisted: PersistedConfig): boolean {
  return persisted.daemon?.usage?.enabled !== false;
}

function relayConfig(
  persisted: PersistedConfig,
  options: { relayEnabledFallback?: boolean },
): MutableDaemonConfig["relay"] {
  const relay = persisted.daemon?.relay;
  const endpoint = relay?.endpoint ?? "relay.amblecode.com:443";
  const useTls = relay?.useTls ?? endpoint === "relay.amblecode.com:443";
  return {
    enabled: relay?.enabled ?? options.relayEnabledFallback ?? true,
    endpoint,
    publicEndpoint: relay?.publicEndpoint ?? endpoint,
    useTls,
    publicUseTls: relay?.publicUseTls ?? useTls,
    requireProtectedSecurity: relay?.requireProtectedSecurity ?? true,
  };
}

function reloadableConfig(
  persisted: PersistedConfig,
  options: { relayEnabledFallback?: boolean } = {},
): MutableDaemonConfig {
  const daemon = persisted.daemon ?? {};
  const git = daemon.git ?? {};
  const agents = persisted.agents ?? {};
  return {
    relay: relayConfig(persisted, options),
    mcp: { enabled: true, injectIntoAgents: false },
    usage: { enabled: usageEnabled(persisted) },
    browserTools: { enabled: daemon.browserTools?.enabled ?? false },
    providers: (agents.providers ?? {}) as MutableDaemonConfig["providers"],
    metadataGeneration: { providers: agents.metadataGeneration?.providers ?? [] },
    autoArchiveAfterMerge: daemon.autoArchiveAfterMerge ?? false,
    previewIdle: daemon.previewIdle ?? { ...DEFAULT_PREVIEW_IDLE_SETTINGS },
    enableTerminalAgentHooks: daemon.enableTerminalAgentHooks ?? false,
    idleRuntimeCleanup: agents.idleRuntimeCleanup !== false,
    appendSystemPrompt: daemon.appendSystemPrompt ?? "",
    terminalProfiles: daemon.terminalProfiles,
    agentProfiles: daemon.agentProfiles,
    cors: { allowedOrigins: [] },
    trustedProxies: ["loopback"],
    git: {
      maxProcessesPerSecond: git.maxProcessesPerSecond ?? 64,
      maxProcessConcurrency: git.maxProcessConcurrency ?? 8,
    },
    app: { baseUrl: "https://app.lyrestudio.net" },
    pluginsEnabled: persisted.pluginsEnabled ?? true,
    plugins: persisted.plugins ?? {},
  };
}

describe("applyMutableProviderConfigToOverrides", () => {
  test("merges mutable provider fields onto provider overrides", () => {
    expect(
      applyMutableProviderConfigToOverrides(
        {
          gemini: {
            extends: "acp",
            label: "Gemini",
            command: ["gemini", "--acp"],
          },
        },
        {
          gemini: {
            enabled: false,
            description: "Gemini ACP",
            env: { GEMINI_AUTO_UPDATE: "0" },
          },
          claude: {
            additionalModels: [
              {
                id: "claude-custom",
                label: "claude-custom",
              },
            ],
          },
        },
      ),
    ).toEqual({
      gemini: {
        extends: "acp",
        label: "Gemini",
        description: "Gemini ACP",
        command: ["gemini", "--acp"],
        env: { GEMINI_AUTO_UPDATE: "0" },
        enabled: false,
      },
      claude: {
        additionalModels: [
          {
            id: "claude-custom",
            label: "claude-custom",
          },
        ],
      },
    });
  });
});

describe("DaemonConfigStore", () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs) {
      removeTempDirSync(dir);
    }
  });

  test("preview idle defaults, patches and persists additively", async () => {
    const paseoHome = createTempDirSync("amble-preview-idle-config-", { cleanup: "manual" });
    tempDirs.push(paseoHome);
    const store = new DaemonConfigStore(paseoHome, reloadableConfig({ version: 1 }));
    expect(store.get().previewIdle).toEqual({ localMinutes: 0, relayMinutes: 30 });
    await store.patch({ previewIdle: { localMinutes: 120 } });
    expect(store.get().previewIdle).toEqual({ localMinutes: 120, relayMinutes: 30 });
    expect(loadPersistedConfig(paseoHome).daemon?.previewIdle).toEqual({
      localMinutes: 120,
      relayMinutes: 30,
    });
    await store.patch({ previewIdle: { relayMinutes: 300 } });
    const reloaded = new DaemonConfigStore(
      paseoHome,
      reloadableConfig(loadPersistedConfig(paseoHome)),
    );
    expect(reloaded.get().previewIdle).toEqual({ localMinutes: 120, relayMinutes: 300 });
    await expect(store.patch({ previewIdle: { localMinutes: 1 } } as never)).rejects.toThrow();
    expect(store.get().previewIdle).toEqual({ localMinutes: 120, relayMinutes: 300 });
  });

  test("host-record reads parse the config file only when it changes", () => {
    const paseoHome = createTempDirSync("amble-config-read-cache-", { cleanup: "manual" });
    tempDirs.push(paseoHome);
    const loads: string[] = [];
    const logger = {
      child: () => logger,
      debug: () => {},
      info: (...args: unknown[]) => {
        const message = args.find((arg) => typeof arg === "string");
        if (typeof message === "string" && message.startsWith("Loaded from")) loads.push(message);
      },
      warn: () => {},
      error: () => {},
    };
    const store = new DaemonConfigStore(paseoHome, reloadableConfig({ version: 1 }), logger);
    loads.length = 0;

    expect(store.getPreviewLan()).toBeUndefined();
    expect(store.getPreviewLan()).toBeUndefined();
    expect(store.getOwnerLan()).toBeUndefined();
    expect(loads).toHaveLength(1);

    store.savePreviewLan({ enabled: false });
    expect(store.getPreviewLan()).toEqual({ enabled: false });
    expect(loads).toHaveLength(2);
  });

  test("overlapping MCP Server updates each apply to the result of the one before", async () => {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);
    const store = new DaemonConfigStore(paseoHome, {
      relay: { enabled: false },
      mcp: { injectIntoAgents: false },
      browserTools: { enabled: false },
      providers: {},
      metadataGeneration: { providers: [] },
      autoArchiveAfterMerge: false,
      enableTerminalAgentHooks: false,
      appendSystemPrompt: "",
    });

    await Promise.all([
      store.updateMcpServer((current) => ({ ...current, enabled: true })),
      store.updateMcpServer((current) => ({ ...current, auth: { bearerTokens: false } })),
    ]);
    await expect(
      store.updateMcpServer(() => {
        throw new Error("refused");
      }),
    ).rejects.toThrow("refused");

    const expected = { enabled: true, auth: { bearerTokens: false } };
    expect(store.readMcpServer()).toEqual(expected);
    expect(loadPersistedConfig(paseoHome).daemon?.mcpServer).toEqual(expected);
  });

  test("a hand-written MCP Server config with every default spelled out loads", () => {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);
    const mcpServer = {
      enabled: false,
      tunnelProviderId: null,
      publicUrl: null,
      auth: { bearerTokens: true, oauth: false, defaultPermissions: [] },
    };
    writeFileSync(
      path.join(paseoHome, "config.json"),
      JSON.stringify({ version: 1, daemon: { mcpServer } }),
    );

    expect(loadPersistedConfig(paseoHome).daemon?.mcpServer).toEqual(mcpServer);
  });

  test("patch persists relay state and emits its field change", async () => {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);
    const store = new DaemonConfigStore(paseoHome, {
      relay: { enabled: false },
      mcp: { injectIntoAgents: false },
      browserTools: { enabled: false },
      providers: {},
      metadataGeneration: { providers: [] },
      autoArchiveAfterMerge: false,
      enableTerminalAgentHooks: false,
      appendSystemPrompt: "",
    });
    const changes: unknown[] = [];
    store.onFieldChange("relay.enabled", (value) => changes.push(value));

    await store.patch({ relay: { enabled: true } });

    expect(changes).toEqual([true]);
    expect(loadPersistedConfig(paseoHome).daemon?.relay?.enabled).toBe(true);
  });

  test("patch persists the relay protected security requirement independently of relay enablement", async () => {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);
    const store = new DaemonConfigStore(
      paseoHome,
      {
        relay: { enabled: true },
        mcp: { injectIntoAgents: false },
        browserTools: { enabled: false },
        providers: {},
        metadataGeneration: { providers: [] },
        autoArchiveAfterMerge: false,
        enableTerminalAgentHooks: false,
        appendSystemPrompt: "",
      },
      undefined,
      // A launch override owns relay.enabled; the security requirement is still editable.
      { relayEnabledMutable: false },
    );
    const changes: unknown[] = [];
    store.onFieldChange("relay.requireProtectedSecurity", (value) => changes.push(value));

    await store.patch({ relay: { requireProtectedSecurity: true } });

    expect(changes).toEqual([true]);
    expect(store.get().relay).toEqual({ enabled: true, requireProtectedSecurity: true });
    expect(loadPersistedConfig(paseoHome).daemon?.relay?.requireProtectedSecurity).toBe(true);

    await store.patch({ relay: { requireProtectedSecurity: false } });

    expect(changes).toEqual([true, false]);
    expect(store.get().relay).toEqual({ enabled: true, requireProtectedSecurity: false });
    expect(loadPersistedConfig(paseoHome).daemon?.relay?.requireProtectedSecurity).toBe(false);
  });

  test("reload defaults requireProtectedSecurity to true when omitted and applies explicit false", async () => {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);
    writeFileSync(
      path.join(paseoHome, "config.json"),
      JSON.stringify({ version: 1, daemon: { relay: { enabled: true } } }),
    );
    const persisted = loadPersistedConfig(paseoHome);
    const store = new DaemonConfigStore(paseoHome, reloadableConfig(persisted), undefined, {
      startupPersisted: persisted,
      reloadSource: {
        resolve: (nextPersisted) => ({
          mutable: reloadableConfig(nextPersisted),
          overrideControlledPaths: [],
        }),
      },
    });
    expect(store.get().relay?.requireProtectedSecurity).toBe(true);

    writeFileSync(
      path.join(paseoHome, "config.json"),
      JSON.stringify({
        version: 1,
        daemon: { relay: { enabled: true, requireProtectedSecurity: false } },
      }),
    );
    const optOutReload = await store.reload();
    expect(optOutReload.appliedPaths).toContain("daemon.relay.requireProtectedSecurity");
    expect(store.get().relay?.requireProtectedSecurity).toBe(false);

    writeFileSync(
      path.join(paseoHome, "config.json"),
      JSON.stringify({ version: 1, daemon: { relay: { enabled: true } } }),
    );
    const defaultReload = await store.reload();
    expect(defaultReload.appliedPaths).toContain("daemon.relay.requireProtectedSecurity");
    expect(store.get().relay?.requireProtectedSecurity).toBe(true);
  });

  test("patch round-trips agent profiles through the strictly-parsed persisted config", async () => {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);
    const store = new DaemonConfigStore(paseoHome, {
      relay: { enabled: false },
      mcp: { injectIntoAgents: false },
      browserTools: { enabled: false },
      providers: {},
      metadataGeneration: { providers: [] },
      autoArchiveAfterMerge: false,
      enableTerminalAgentHooks: false,
      appendSystemPrompt: "",
    });

    await store.patch({
      agentProfiles: [
        {
          id: "profile_ui",
          name: "UI work",
          icon: "🎨",
          provider: "claude",
          model: "claude-opus-5",
          modeId: "plan",
          thinkingOptionId: "think-hard",
          featureValues: { webSearch: true },
          notes: "Use for components, layout and design tokens.",
        },
      ],
    });

    expect(loadPersistedConfig(paseoHome).daemon?.agentProfiles).toEqual([
      {
        id: "profile_ui",
        name: "UI work",
        icon: "🎨",
        provider: "claude",
        model: "claude-opus-5",
        modeId: "plan",
        thinkingOptionId: "think-hard",
        options: { webSearch: true },
        notes: "Use for components, layout and design tokens.",
      },
    ]);
    expect(store.get().agentProfiles).toHaveLength(1);
  });

  test("preserves stored profile systemPrompt when omitted by an older client and clears on empty string", async () => {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);
    const store = new DaemonConfigStore(paseoHome, {
      relay: { enabled: false },
      mcp: { injectIntoAgents: false },
      browserTools: { enabled: false },
      providers: {},
      metadataGeneration: { providers: [] },
      autoArchiveAfterMerge: false,
      enableTerminalAgentHooks: false,
      appendSystemPrompt: "",
    });

    await store.patch({
      agentProfiles: [
        {
          id: "profile_ui",
          name: "UI work",
          provider: "claude",
          model: "claude-opus-5",
          systemPrompt: "  Focus on layout and design tokens.  ",
        },
      ],
    });
    expect(loadPersistedConfig(paseoHome).daemon?.agentProfiles?.[0]?.systemPrompt).toBe(
      "Focus on layout and design tokens.",
    );

    // An older client edits the profile without sending `systemPrompt`.
    await store.patch({
      agentProfiles: [
        {
          id: "profile_ui",
          name: "UI work updated",
          provider: "claude",
          model: "claude-opus-5",
        },
      ],
    });
    expect(loadPersistedConfig(paseoHome).daemon?.agentProfiles?.[0]).toMatchObject({
      name: "UI work updated",
      systemPrompt: "Focus on layout and design tokens.",
    });

    // A newer client explicitly clears `systemPrompt` by sending an empty string.
    await store.patch({
      agentProfiles: [
        {
          id: "profile_ui",
          name: "UI work updated",
          provider: "claude",
          model: "claude-opus-5",
          systemPrompt: "",
        },
      ],
    });
    expect(loadPersistedConfig(paseoHome).daemon?.agentProfiles?.[0]).not.toHaveProperty(
      "systemPrompt",
    );
  });

  test("a profile written with featureValues is stored as options, and the config API answers with both", async () => {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);
    const store = new DaemonConfigStore(paseoHome, {
      relay: { enabled: false },
      mcp: { injectIntoAgents: false },
      browserTools: { enabled: false },
      providers: {},
      metadataGeneration: { providers: [] },
      autoArchiveAfterMerge: false,
      enableTerminalAgentHooks: false,
      appendSystemPrompt: "",
    });
    // The unchanged app sends back the `options` it read plus the `featureValues` it edited.
    await store.patch({
      agentProfiles: [
        {
          id: "p",
          name: "P",
          provider: "claude",
          options: { fast_mode: false },
          featureValues: { fast_mode: true },
        },
      ],
    });

    expect(loadPersistedConfig(paseoHome).daemon?.agentProfiles).toEqual([
      { id: "p", name: "P", provider: "claude", options: { fast_mode: true } },
    ]);
    expect(store.get().agentProfiles).toEqual([
      { id: "p", name: "P", provider: "claude", options: { fast_mode: true } },
    ]);
    expect(toWireDaemonConfig(store.get()).agentProfiles).toEqual([
      {
        id: "p",
        name: "P",
        provider: "claude",
        options: { fast_mode: true },
        featureValues: { fast_mode: true },
      },
    ]);
  });

  function storeWithProfile(): { store: DaemonConfigStore; paseoHome: string } {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);
    const store = new DaemonConfigStore(paseoHome, {
      relay: { enabled: false },
      mcp: { injectIntoAgents: false },
      browserTools: { enabled: false },
      providers: {},
      metadataGeneration: { providers: [] },
      autoArchiveAfterMerge: false,
      enableTerminalAgentHooks: false,
      appendSystemPrompt: "",
      agentProfiles: [
        {
          id: "p",
          name: "P",
          provider: "codex",
          options: { sandbox_mode: "read-only", plan_mode: false },
        },
      ],
    });
    return { store, paseoHome };
  }

  test("a profile written with empty options, as the form sends it once the last one is removed, keeps none", async () => {
    const { store, paseoHome } = storeWithProfile();

    await store.patch({
      agentProfiles: [{ id: "p", name: "P", provider: "codex", options: {} }],
    });

    expect(store.get().agentProfiles).toEqual([{ id: "p", name: "P", provider: "codex" }]);
    expect(loadPersistedConfig(paseoHome).daemon?.agentProfiles).toEqual([
      { id: "p", name: "P", provider: "codex" },
    ]);
  });

  describe("a profile edited by the unchanged app", () => {
    test("keeps the options its form never shows when it changes a control", async () => {
      const { store } = storeWithProfile();

      await store.patch({
        agentProfiles: [
          { id: "p", name: "Renamed", provider: "codex", featureValues: { plan_mode: true } },
        ],
      });

      expect(store.get().agentProfiles).toEqual([
        {
          id: "p",
          name: "Renamed",
          provider: "codex",
          options: { sandbox_mode: "read-only", plan_mode: true },
        },
      ]);
    });

    test("keeps every option when it sends no featureValues at all", async () => {
      const { store } = storeWithProfile();

      await store.patch({ agentProfiles: [{ id: "p", name: "Renamed", provider: "codex" }] });

      expect(store.get().agentProfiles).toEqual([
        {
          id: "p",
          name: "Renamed",
          provider: "codex",
          options: { sandbox_mode: "read-only", plan_mode: false },
        },
      ]);
    });

    test("starts from no options when it moves the profile to another provider", async () => {
      const { store } = storeWithProfile();

      await store.patch({
        agentProfiles: [
          { id: "p", name: "P", provider: "claude", featureValues: { fast_mode: true } },
        ],
      });

      expect(store.get().agentProfiles).toEqual([
        { id: "p", name: "P", provider: "claude", options: { fast_mode: true } },
      ]);
    });

    test("drops the old provider's options when it moves the profile with no featureValues", async () => {
      const { store } = storeWithProfile();

      await store.patch({ agentProfiles: [{ id: "p", name: "P", provider: "claude" }] });

      expect(store.get().agentProfiles).toEqual([{ id: "p", name: "P", provider: "claude" }]);
    });

    test("folds featureValues over the options a write carries, not over the stored ones", async () => {
      const { store } = storeWithProfile();

      await store.patch({
        agentProfiles: [
          {
            id: "p",
            name: "P",
            provider: "codex",
            options: { sandbox_mode: "workspace-write" },
            featureValues: { plan_mode: true },
          },
        ],
      });

      expect(store.get().agentProfiles).toEqual([
        {
          id: "p",
          name: "P",
          provider: "codex",
          options: { sandbox_mode: "workspace-write", plan_mode: true },
        },
      ]);
    });

    test("converts a Codex profile's legacy fast_mode to service_tier", async () => {
      const { store } = storeWithProfile();

      await store.patch({
        agentProfiles: [
          { id: "p", name: "P", provider: "codex", featureValues: { fast_mode: true } },
        ],
      });

      expect(store.get().agentProfiles).toEqual([
        {
          id: "p",
          name: "P",
          provider: "codex",
          options: { sandbox_mode: "read-only", plan_mode: false, service_tier: "fast" },
        },
      ]);
    });

    test("removes an option whose featureValues entry is null", async () => {
      const { store } = storeWithProfile();

      await store.patch({
        agentProfiles: [
          { id: "p", name: "P", provider: "codex", featureValues: { plan_mode: null } },
        ],
      });

      expect(store.get().agentProfiles).toEqual([
        { id: "p", name: "P", provider: "codex", options: { sandbox_mode: "read-only" } },
      ]);
    });
  });

  test("a profile stored with featureValues loads as options", () => {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);
    const store = new DaemonConfigStore(paseoHome, {
      relay: { enabled: false },
      mcp: { injectIntoAgents: false },
      browserTools: { enabled: false },
      providers: {},
      metadataGeneration: { providers: [] },
      autoArchiveAfterMerge: false,
      enableTerminalAgentHooks: false,
      appendSystemPrompt: "",
      agentProfiles: [
        {
          id: "legacy",
          name: "Legacy",
          provider: "codex",
          featureValues: { service_tier: "fast" },
        },
      ],
    });

    expect(store.get().agentProfiles).toEqual([
      { id: "legacy", name: "Legacy", provider: "codex", options: { service_tier: "fast" } },
    ]);
  });

  describe("a profile holding Codex's legacy fast_mode", () => {
    const legacyProfiles = ["codex", "my-codex"].map((provider) => ({
      id: provider,
      name: provider,
      provider,
      options: { fast_mode: true },
    }));

    function storeWithLegacyProfiles(agentProfiles: unknown[] = legacyProfiles): DaemonConfigStore {
      const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
      tempDirs.push(paseoHome);
      return new DaemonConfigStore(paseoHome, {
        relay: { enabled: false },
        mcp: { injectIntoAgents: false },
        browserTools: { enabled: false },
        providers: { "my-codex": { extends: "codex" } },
        metadataGeneration: { providers: [] },
        autoArchiveAfterMerge: false,
        enableTerminalAgentHooks: false,
        appendSystemPrompt: "",
        agentProfiles,
      } as MutableDaemonConfig);
    }

    test("reads the same for codex and a provider that extends it", () => {
      const store = storeWithLegacyProfiles();

      expect(store.get().agentProfiles).toEqual([
        { id: "codex", name: "codex", provider: "codex", options: { service_tier: "fast" } },
        {
          id: "my-codex",
          name: "my-codex",
          provider: "my-codex",
          options: { service_tier: "fast" },
        },
      ]);
      expect(toWireDaemonConfig(store.get()).agentProfiles).toEqual([
        expect.objectContaining({ featureValues: { service_tier: "fast" } }),
        expect.objectContaining({ featureValues: { service_tier: "fast" } }),
      ]);
    });

    test.each(["codex", "my-codex"])("resetting %s's speed removes what was shown", async (id) => {
      const store = storeWithLegacyProfiles();

      await store.patch({
        agentProfiles: [{ id, name: id, provider: id, featureValues: { service_tier: null } }],
      });

      expect(store.get().agentProfiles).toEqual([{ id, name: id, provider: id }]);
    });

    test("a provider edit in the same write does not hide which adapter a profile runs on", async () => {
      const store = storeWithLegacyProfiles();

      await store.patch({
        providers: { "my-codex": { label: "Renamed" } },
        agentProfiles: [
          { id: "p", name: "P", provider: "my-codex", featureValues: { fast_mode: false } },
        ],
      });

      expect(store.get().agentProfiles).toEqual([
        { id: "p", name: "P", provider: "my-codex", options: { service_tier: "default" } },
      ]);
    });

    test("a malformed value rejects the write and leaves config reads working", async () => {
      const store = storeWithLegacyProfiles();

      await expect(
        store.patch({
          agentProfiles: [
            { id: "p", name: "P", provider: "my-codex", options: { fast_mode: "false" } },
          ],
        }),
      ).rejects.toThrow(/fast_mode must be true, false or null/);

      expect(toWireDaemonConfig(store.get()).agentProfiles).toHaveLength(2);
    });

    test("a malformed value in a stored profile does not stop the config from loading", () => {
      const store = storeWithLegacyProfiles([
        { id: "p", name: "P", provider: "codex", options: { fast_mode: "false" } },
      ]);

      expect(store.get().agentProfiles?.[0]?.options).toEqual({ fast_mode: "false" });
    });
  });

  test("patch replaces the whole agent profile list rather than merging entries", async () => {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);
    const store = new DaemonConfigStore(paseoHome, {
      relay: { enabled: false },
      mcp: { injectIntoAgents: false },
      browserTools: { enabled: false },
      providers: {},
      metadataGeneration: { providers: [] },
      autoArchiveAfterMerge: false,
      enableTerminalAgentHooks: false,
      appendSystemPrompt: "",
      agentProfiles: [
        { id: "a", name: "Keep", provider: "claude" },
        { id: "b", name: "Drop", provider: "codex" },
      ],
    });

    await store.patch({ agentProfiles: [{ id: "a", name: "Keep", provider: "claude" }] });

    expect(store.get().agentProfiles).toEqual([{ id: "a", name: "Keep", provider: "claude" }]);
    expect(loadPersistedConfig(paseoHome).daemon?.agentProfiles).toHaveLength(1);
  });

  test("rolls back config when a field transition fails", async () => {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);
    const store = new DaemonConfigStore(paseoHome, {
      relay: { enabled: false },
      mcp: { injectIntoAgents: false },
      browserTools: { enabled: false },
      providers: {},
      metadataGeneration: { providers: [] },
      autoArchiveAfterMerge: false,
      enableTerminalAgentHooks: false,
      appendSystemPrompt: "",
    });
    store.onFieldChange("relay.enabled", (enabled) => {
      if (enabled === true) {
        throw new Error("Relay transport failed to start");
      }
    });

    await expect(store.patch({ relay: { enabled: true } })).rejects.toThrow(
      "Relay transport failed to start",
    );
    expect(store.get().relay?.enabled).toBe(false);
    expect(loadPersistedConfig(paseoHome).daemon?.relay?.enabled).toBe(false);
  });

  test("rolls back live owners when a later transactional owner fails", async () => {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);
    const store = new DaemonConfigStore(paseoHome, {
      relay: { enabled: false },
      mcp: { injectIntoAgents: false },
      browserTools: { enabled: false },
      providers: {},
      metadataGeneration: { providers: [] },
      autoArchiveAfterMerge: false,
      enableTerminalAgentHooks: false,
      appendSystemPrompt: "",
    });
    let browserToolsEnabled = false;
    store.onApply((next, previous) => {
      browserToolsEnabled = next.browserTools.enabled;
      return () => {
        browserToolsEnabled = previous.browserTools.enabled;
      };
    });
    store.onApply(() => {
      throw new Error("Provider refresh failed");
    });

    await expect(store.patch({ browserTools: { enabled: true } })).rejects.toThrow(
      "Provider refresh failed",
    );
    expect(browserToolsEnabled).toBe(false);
    expect(store.get().browserTools.enabled).toBe(false);
    expect(loadPersistedConfig(paseoHome).daemon?.browserTools?.enabled).toBeUndefined();
  });

  test("reports chat performance preferences and persists their patches", async () => {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);
    const initial = {
      relay: { enabled: false },
      mcp: { injectIntoAgents: false },
      browserTools: { enabled: false },
      providers: {},
      metadataGeneration: { providers: [] },
      autoArchiveAfterMerge: false,
      enableTerminalAgentHooks: false,
      appendSystemPrompt: "",
    };
    const store = new DaemonConfigStore(paseoHome, initial);

    expect(store.get()).toMatchObject({
      autoArchiveFinishedSubagents: false,
      autoContextHandoff: false,
      agentReplyDelivery: "always-steer",
      loadOnlyVisibleChats: false,
      autoUnloadHiddenChats: true,
      idleChatUnloadAfterMinutes: 2,
      chatArtifactRetentionDays: 5,
    });

    await store.patch({ agentReplyDelivery: "queue" });
    expect(new DaemonConfigStore(paseoHome, initial).get()).toMatchObject({
      agentReplyDelivery: "queue",
    });
    expect(loadPersistedConfig(paseoHome).daemon?.agentReplyDelivery).toBe("queue");

    await store.patch({
      loadOnlyVisibleChats: true,
      idleChatUnloadAfterMinutes: 0,
      chatArtifactRetentionDays: 90,
    });
    expect(store.get().loadOnlyVisibleChats).toBe(true);
    expect(loadPersistedConfig(paseoHome).daemon).toMatchObject({
      loadOnlyVisibleChats: true,
      idleChatUnloadAfterMinutes: 0,
    });

    const restarted = new DaemonConfigStore(paseoHome, initial);
    expect(restarted.get()).toMatchObject({
      loadOnlyVisibleChats: true,
      idleChatUnloadAfterMinutes: 0,
      chatArtifactRetentionDays: 90,
    });
  });

  test("rejects relay patches when a launch override owns the setting", async () => {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);
    const store = new DaemonConfigStore(
      paseoHome,
      {
        relay: { enabled: false },
        mcp: { injectIntoAgents: false },
        browserTools: { enabled: false },
        providers: {},
        metadataGeneration: { providers: [] },
        autoArchiveAfterMerge: false,
        enableTerminalAgentHooks: false,
        appendSystemPrompt: "",
      },
      undefined,
      { relayEnabledMutable: false },
    );

    await expect(store.patch({ relay: { enabled: true } })).rejects.toThrow(
      "Relay is controlled by a daemon launch override",
    );
  });

  test("unrelated patches do not persist a one-launch relay override", async () => {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);
    const persisted = loadPersistedConfig(paseoHome);
    writeFileSync(
      path.join(paseoHome, "config.json"),
      `${JSON.stringify({
        ...persisted,
        daemon: { ...persisted.daemon, relay: { enabled: false } },
      })}\n`,
    );
    const store = new DaemonConfigStore(
      paseoHome,
      {
        relay: { enabled: true },
        mcp: { injectIntoAgents: false },
        browserTools: { enabled: false },
        providers: {},
        metadataGeneration: { providers: [] },
        autoArchiveAfterMerge: false,
        enableTerminalAgentHooks: false,
        appendSystemPrompt: "",
      },
      undefined,
      { relayEnabledMutable: false },
    );

    await store.patch({ browserTools: { enabled: true } });

    expect(loadPersistedConfig(paseoHome).daemon?.relay?.enabled).toBe(false);
  });

  test("unrelated patches persist only requested file intent", async () => {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);
    const before = loadPersistedConfig(paseoHome);
    const store = new DaemonConfigStore(
      paseoHome,
      {
        relay: { enabled: true },
        mcp: { enabled: false, injectIntoAgents: false },
        hostnames: ["launch.example.test"],
        cors: { allowedOrigins: ["https://launch.example.test"] },
        trustedProxies: true,
        git: { maxProcessesPerSecond: 7, maxProcessConcurrency: 2 },
        app: { baseUrl: "https://launch.example.test" },
        catalogRefreshTimeoutMs: 9_000,
        browserTools: { enabled: false },
        providers: {},
        metadataGeneration: { providers: [] },
        autoArchiveAfterMerge: false,
        enableTerminalAgentHooks: false,
        appendSystemPrompt: "",
      },
      undefined,
      { relayEnabledMutable: false },
    );

    await store.patch({
      appendSystemPrompt: "Only this field",
      // Reload-only runtime state is accepted as unknown wire data for forward
      // compatibility but is not part of the patch capability.
      hostnames: ["attempted-patch.example.test"],
    } as Parameters<typeof store.patch>[0]);

    expect(store.get().hostnames).toEqual(["launch.example.test"]);
    expect(loadPersistedConfig(paseoHome)).toEqual({
      ...before,
      daemon: { ...before.daemon, appendSystemPrompt: "Only this field" },
    });
  });

  test("patch persists provider enabled flags into config.json", async () => {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);

    const initial = loadPersistedConfig(paseoHome);
    const configPath = path.join(paseoHome, "config.json");
    // Reuse the validated serializer through the store path by seeding the file directly.
    // This keeps the test focused on the merge behavior.
    const seeded =
      JSON.stringify(
        {
          ...initial,
          agents: {
            providers: {
              gemini: {
                extends: "acp",
                label: "Gemini",
                command: ["gemini", "--acp"],
              },
            },
          },
        },
        null,
        2,
      ) + "\n";
    writeFileSync(configPath, seeded);

    const store = new DaemonConfigStore(
      paseoHome,
      {
        mcp: { injectIntoAgents: false },
        browserTools: { enabled: false },
        providers: {},
        metadataGeneration: { providers: [] },
        autoArchiveAfterMerge: false,
        enableTerminalAgentHooks: false,
        appendSystemPrompt: "",
      },
      undefined,
    );

    await store.patch({
      providers: {
        gemini: { enabled: false },
      },
    });

    const persisted = loadPersistedConfig(paseoHome);
    expect(persisted.agents?.providers?.gemini).toEqual({
      extends: "acp",
      label: "Gemini",
      command: ["gemini", "--acp"],
      enabled: false,
    });
  });

  test("patch persists provider Paseo-tool policy without changing availability", async () => {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);
    writeFileSync(
      path.join(paseoHome, "config.json"),
      JSON.stringify({ agents: { providers: { claude: { enabled: false } } } }),
    );
    const store = new DaemonConfigStore(paseoHome, {
      mcp: { injectIntoAgents: true },
      browserTools: { enabled: false },
      providers: { claude: { enabled: false } },
      metadataGeneration: { providers: [] },
      autoArchiveAfterMerge: false,
      enableTerminalAgentHooks: false,
      appendSystemPrompt: "",
    });

    await store.patch({
      providers: {
        claude: {
          paseoTools: { enabled: true, disabledTools: ["list_agents"] },
        },
      },
    });
    await store.patch({
      providers: {
        claude: {
          paseoTools: { disabledTools: ["create_agent"] },
        },
      },
    });

    expect(store.get().providers.claude).toEqual({
      enabled: false,
      paseoTools: { enabled: true, disabledTools: ["create_agent"] },
    });
    expect(loadPersistedConfig(paseoHome).agents?.providers?.claude).toEqual({
      enabled: false,
      paseoTools: { enabled: true, disabledTools: ["create_agent"] },
    });
  });

  test("patch removes provider entries from config.json", async () => {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);

    const configPath = path.join(paseoHome, "config.json");
    writeFileSync(
      configPath,
      `${JSON.stringify(
        {
          version: 1,
          agents: {
            providers: {
              gemini: {
                extends: "acp",
                label: "Gemini",
                command: ["gemini", "--acp"],
              },
              claude: {
                enabled: false,
              },
            },
          },
        },
        null,
        2,
      )}\n`,
    );

    const store = new DaemonConfigStore(
      paseoHome,
      {
        mcp: { injectIntoAgents: false },
        browserTools: { enabled: false },
        providers: {
          gemini: {},
          claude: { enabled: false },
        },
        metadataGeneration: { providers: [] },
        autoArchiveAfterMerge: false,
        enableTerminalAgentHooks: false,
        appendSystemPrompt: "",
      },
      undefined,
    );

    const next = await store.patch({ removeProviders: ["gemini"] });

    expect(next.providers.gemini).toBeUndefined();
    expect(next.providers.claude).toEqual({ enabled: false });
    const persisted = loadPersistedConfig(paseoHome);
    expect(persisted.agents?.providers?.gemini).toBeUndefined();
    expect(persisted.agents?.providers?.claude).toEqual({ enabled: false });
  });

  test("patch removes the providers object when the last provider is deleted", async () => {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);

    const configPath = path.join(paseoHome, "config.json");
    writeFileSync(
      configPath,
      `${JSON.stringify(
        {
          version: 1,
          agents: {
            providers: {
              gemini: {
                extends: "acp",
                label: "Gemini",
                command: ["gemini", "--acp"],
              },
            },
          },
        },
        null,
        2,
      )}\n`,
    );

    const store = new DaemonConfigStore(
      paseoHome,
      {
        mcp: { injectIntoAgents: false },
        browserTools: { enabled: false },
        providers: { gemini: {} },
        metadataGeneration: { providers: [] },
        autoArchiveAfterMerge: false,
        enableTerminalAgentHooks: false,
        appendSystemPrompt: "",
      },
      undefined,
    );

    await store.patch({ removeProviders: ["gemini"] });

    const persisted = loadPersistedConfig(paseoHome);
    expect(persisted.agents?.providers).toBeUndefined();
  });

  test("patch removes deleted providers from metadata generation", async () => {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);

    const configPath = path.join(paseoHome, "config.json");
    writeFileSync(
      configPath,
      `${JSON.stringify(
        {
          version: 1,
          agents: {
            providers: {
              gemini: {
                extends: "acp",
                label: "Gemini",
                command: ["gemini", "--acp"],
              },
              claude: {
                enabled: false,
              },
            },
            metadataGeneration: {
              providers: [
                { provider: "gemini", model: "flash" },
                { provider: "claude", model: "haiku" },
              ],
            },
          },
        },
        null,
        2,
      )}\n`,
    );

    const store = new DaemonConfigStore(
      paseoHome,
      {
        mcp: { injectIntoAgents: false },
        browserTools: { enabled: false },
        providers: {
          gemini: {},
          claude: { enabled: false },
        },
        metadataGeneration: {
          providers: [
            { provider: "gemini", model: "flash" },
            { provider: "claude", model: "haiku" },
          ],
        },
        autoArchiveAfterMerge: false,
        enableTerminalAgentHooks: false,
        appendSystemPrompt: "",
      },
      undefined,
    );

    const next = await store.patch({ removeProviders: ["gemini"] });

    expect(next.metadataGeneration.providers).toEqual([{ provider: "claude", model: "haiku" }]);
    const persisted = loadPersistedConfig(paseoHome);
    expect(persisted.agents?.metadataGeneration).toEqual({
      providers: [{ provider: "claude", model: "haiku" }],
    });
  });

  test("patch persists provider removal when in-memory config is already clean", async () => {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);

    const configPath = path.join(paseoHome, "config.json");
    writeFileSync(
      configPath,
      `${JSON.stringify(
        {
          version: 1,
          agents: {
            providers: {
              gemini: {
                extends: "acp",
                label: "Gemini",
                command: ["gemini", "--acp"],
              },
            },
            metadataGeneration: {
              providers: [{ provider: "gemini", model: "flash" }],
            },
          },
        },
        null,
        2,
      )}\n`,
    );

    const store = new DaemonConfigStore(
      paseoHome,
      {
        mcp: { injectIntoAgents: false },
        browserTools: { enabled: false },
        providers: {},
        metadataGeneration: { providers: [] },
        autoArchiveAfterMerge: false,
        enableTerminalAgentHooks: false,
        appendSystemPrompt: "",
      },
      undefined,
    );

    const next = await store.patch({ removeProviders: ["gemini"] });

    expect(next.providers.gemini).toBeUndefined();
    const persisted = loadPersistedConfig(paseoHome);
    expect(persisted.agents?.providers).toBeUndefined();
    expect(persisted.agents?.metadataGeneration).toEqual({ providers: [] });
  });

  test("patch persists append system prompt into config.json", async () => {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);

    const store = new DaemonConfigStore(
      paseoHome,
      {
        mcp: { injectIntoAgents: false },
        browserTools: { enabled: false },
        providers: {},
        metadataGeneration: { providers: [] },
        autoArchiveAfterMerge: false,
        enableTerminalAgentHooks: false,
        appendSystemPrompt: "",
      },
      undefined,
    );

    await store.patch({
      appendSystemPrompt: "Prefer terse replies.",
    });

    const persisted = loadPersistedConfig(paseoHome);
    expect(persisted.daemon?.appendSystemPrompt).toBe("Prefer terse replies.");
  });

  test("patch persists browser tools opt-in into config.json", async () => {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);

    const store = new DaemonConfigStore(
      paseoHome,
      {
        mcp: { injectIntoAgents: false },
        browserTools: { enabled: false },
        providers: {},
        metadataGeneration: { providers: [] },
        autoArchiveAfterMerge: false,
        appendSystemPrompt: "",
      },
      undefined,
    );

    await store.patch({ browserTools: { enabled: true } });

    const persisted = loadPersistedConfig(paseoHome);
    expect(persisted.daemon?.browserTools).toEqual({ enabled: true });
  });

  test("patch persists provider additional models into config.json", async () => {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);

    const store = new DaemonConfigStore(
      paseoHome,
      {
        mcp: { injectIntoAgents: false },
        browserTools: { enabled: false },
        providers: {},
        metadataGeneration: { providers: [] },
        autoArchiveAfterMerge: false,
        enableTerminalAgentHooks: false,
        appendSystemPrompt: "",
      },
      undefined,
    );

    await store.patch({
      providers: {
        claude: {
          additionalModels: [
            {
              id: "claude-custom",
              label: "claude-custom",
            },
          ],
        },
      },
    });

    const persisted = loadPersistedConfig(paseoHome);
    expect(persisted.agents?.providers?.claude).toEqual({
      additionalModels: [
        {
          id: "claude-custom",
          label: "claude-custom",
        },
      ],
    });
  });

  test("patch persists shown models in order without repeats, and an empty list clears them", async () => {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);

    const store = new DaemonConfigStore(
      paseoHome,
      {
        mcp: { injectIntoAgents: false },
        browserTools: { enabled: false },
        providers: { pi: { enabled: true } },
        metadataGeneration: { providers: [] },
        autoArchiveAfterMerge: false,
        enableTerminalAgentHooks: false,
        appendSystemPrompt: "",
      },
      undefined,
    );

    const shown = await store.patch({
      providers: { pi: { shownModels: ["gpt-5", "sonnet", "gpt-5", "haiku"] } },
    });
    expect(shown.providers.pi?.shownModels).toEqual(["gpt-5", "sonnet", "haiku"]);
    expect(loadPersistedConfig(paseoHome).agents?.providers?.pi?.shownModels).toEqual([
      "gpt-5",
      "sonnet",
      "haiku",
    ]);

    const cleared = await store.patch({ providers: { pi: { shownModels: [] } } });
    expect(cleared.providers.pi).toEqual({ enabled: true });
    expect(loadPersistedConfig(paseoHome).agents?.providers?.pi).not.toHaveProperty("shownModels");
  });

  test("patch persists daemon append system prompt into config.json", async () => {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);

    const store = new DaemonConfigStore(
      paseoHome,
      {
        mcp: { injectIntoAgents: false },
        browserTools: { enabled: false },
        providers: {},
        metadataGeneration: { providers: [] },
        autoArchiveAfterMerge: false,
        enableTerminalAgentHooks: false,
        appendSystemPrompt: "",
      },
      undefined,
    );

    await store.patch({
      appendSystemPrompt: "Prefer terse replies.",
    });

    const persisted = loadPersistedConfig(paseoHome);
    expect(persisted.daemon?.appendSystemPrompt).toBe("Prefer terse replies.");
  });

  test("patch persists enable terminal agent hooks into config.json", async () => {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);

    const store = new DaemonConfigStore(
      paseoHome,
      {
        mcp: { injectIntoAgents: false },
        providers: {},
        metadataGeneration: { providers: [] },
        autoArchiveAfterMerge: false,
        enableTerminalAgentHooks: false,
        appendSystemPrompt: "",
      },
      undefined,
    );

    await store.patch({ enableTerminalAgentHooks: true });

    const persisted = loadPersistedConfig(paseoHome);
    expect(persisted.daemon?.enableTerminalAgentHooks).toBe(true);
  });

  test("patch persists metadata generation providers into config.json", async () => {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);

    const store = new DaemonConfigStore(
      paseoHome,
      {
        mcp: { injectIntoAgents: false },
        browserTools: { enabled: false },
        providers: {},
        metadataGeneration: { providers: [] },
        autoArchiveAfterMerge: false,
        enableTerminalAgentHooks: false,
        appendSystemPrompt: "",
      },
      undefined,
    );

    await store.patch({
      metadataGeneration: {
        providers: [
          { provider: "claude", model: "haiku" },
          { provider: "codex", model: "gpt-5.4-mini", thinkingOptionId: "low" },
        ],
      },
    });

    const persisted = loadPersistedConfig(paseoHome);
    expect(persisted.agents?.metadataGeneration).toEqual({
      providers: [
        { provider: "claude", model: "haiku" },
        { provider: "codex", model: "gpt-5.4-mini", thinkingOptionId: "low" },
      ],
    });
  });

  test("patch persists clearing metadata generation providers into config.json", async () => {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);

    const configPath = path.join(paseoHome, "config.json");
    writeFileSync(
      configPath,
      `${JSON.stringify(
        {
          version: 1,
          agents: {
            metadataGeneration: {
              providers: [{ provider: "claude", model: "haiku" }],
            },
          },
        },
        null,
        2,
      )}\n`,
    );

    const store = new DaemonConfigStore(
      paseoHome,
      {
        mcp: { injectIntoAgents: false },
        browserTools: { enabled: false },
        providers: {},
        autoArchiveAfterMerge: false,
        enableTerminalAgentHooks: false,
        appendSystemPrompt: "",
        metadataGeneration: { providers: [{ provider: "claude", model: "haiku" }] },
      },
      undefined,
    );

    await store.patch({ metadataGeneration: { providers: [] } });

    const persisted = loadPersistedConfig(paseoHome);
    expect(persisted.agents?.metadataGeneration).toEqual({ providers: [] });
  });

  test("patch persists and clears host metadata generation instructions without clobbering providers", async () => {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);

    const store = new DaemonConfigStore(
      paseoHome,
      {
        mcp: { injectIntoAgents: false },
        browserTools: { enabled: false },
        providers: {},
        metadataGeneration: { providers: [{ provider: "claude", model: "haiku" }] },
        autoArchiveAfterMerge: false,
        enableTerminalAgentHooks: false,
        appendSystemPrompt: "",
      },
      undefined,
    );

    const updated = await store.patch({
      metadataGeneration: {
        instructions: "  Write in Simplified Chinese.\nDo not use em dashes.  ",
      },
    });
    expect(updated.metadataGeneration).toEqual({
      providers: [{ provider: "claude", model: "haiku" }],
      instructions: "Write in Simplified Chinese.\nDo not use em dashes.",
    });
    expect(loadPersistedConfig(paseoHome).agents?.metadataGeneration).toEqual({
      instructions: "Write in Simplified Chinese.\nDo not use em dashes.",
    });

    // Updating providers preserves instructions.
    const withProviders = await store.patch({
      metadataGeneration: {
        providers: [{ provider: "codex", model: "gpt-5.4-mini" }],
      },
    });
    expect(withProviders.metadataGeneration).toEqual({
      providers: [{ provider: "codex", model: "gpt-5.4-mini" }],
      instructions: "Write in Simplified Chinese.\nDo not use em dashes.",
    });
    expect(loadPersistedConfig(paseoHome).agents?.metadataGeneration).toEqual({
      providers: [{ provider: "codex", model: "gpt-5.4-mini" }],
      instructions: "Write in Simplified Chinese.\nDo not use em dashes.",
    });

    // Removing a provider preserves instructions.
    const afterRemove = await store.patch({ removeProviders: ["codex"] });
    expect(afterRemove.metadataGeneration).toEqual({
      providers: [],
      instructions: "Write in Simplified Chinese.\nDo not use em dashes.",
    });
    expect(loadPersistedConfig(paseoHome).agents?.metadataGeneration).toEqual({
      providers: [],
      instructions: "Write in Simplified Chinese.\nDo not use em dashes.",
    });

    // Clearing instructions with whitespace removes the key while preserving providers.
    const cleared = await store.patch({
      metadataGeneration: { instructions: "   \n  " },
    });
    expect(cleared.metadataGeneration).toEqual({ providers: [] });
    expect(cleared.metadataGeneration.instructions).toBeUndefined();
    expect(loadPersistedConfig(paseoHome).agents?.metadataGeneration).toEqual({ providers: [] });
  });

  test("patch persists the host idle runtime cleanup opt-out for the next daemon start", async () => {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);
    writeFileSync(
      path.join(paseoHome, "config.json"),
      `${JSON.stringify({
        version: 1,
        agents: { metadataGeneration: { providers: [{ provider: "claude" }] } },
      })}\n`,
    );
    const store = new DaemonConfigStore(
      paseoHome,
      {
        mcp: { injectIntoAgents: false },
        browserTools: { enabled: false },
        providers: {},
        autoArchiveAfterMerge: false,
        enableTerminalAgentHooks: false,
        idleRuntimeCleanup: true,
        appendSystemPrompt: "",
        metadataGeneration: { providers: [{ provider: "claude" }] },
      },
      undefined,
    );

    expect((await store.patch({ idleRuntimeCleanup: false })).idleRuntimeCleanup).toBe(false);

    expect(loadPersistedConfig(paseoHome).agents).toEqual({
      metadataGeneration: { providers: [{ provider: "claude" }] },
      idleRuntimeCleanup: false,
    });
    expect(loadConfig(paseoHome, { env: {} }).idleRuntimeCleanup).toBe(false);

    await store.patch({ idleRuntimeCleanup: true });
    expect(loadConfig(paseoHome, { env: {} }).idleRuntimeCleanup).toBe(true);
    await store.patch({ resumeOnStartup: false, resumePrompt: "Keep going.\n" });
    expect(loadPersistedConfig(paseoHome).agents).toMatchObject({
      resumeOnStartup: false,
      resumePrompt: "Keep going.\n",
    });
    expect(loadConfig(paseoHome, { env: {} })).toMatchObject({
      resumeOnStartup: false,
      resumePrompt: "Keep going.\n",
    });
  });

  test("patch persists custom ACP provider overrides into config.json", async () => {
    const paseoHome = createTempDirSync("paseo-daemon-config-store-", { cleanup: "manual" });
    tempDirs.push(paseoHome);

    const store = new DaemonConfigStore(
      paseoHome,
      {
        mcp: { injectIntoAgents: false },
        browserTools: { enabled: false },
        providers: {},
        autoArchiveAfterMerge: false,
        enableTerminalAgentHooks: false,
        appendSystemPrompt: "",
        metadataGeneration: { providers: [] },
      },
      undefined,
    );

    await store.patch({
      providers: {
        "paseo-e2e-acp": {
          extends: "acp",
          label: "Paseo E2E ACP",
          description: "E2E ACP provider fixture",
          command: ["npx", "-y", "--version"],
          env: {},
        },
      },
    });

    const persisted = loadPersistedConfig(paseoHome);
    expect(persisted.agents?.providers?.["paseo-e2e-acp"]).toEqual({
      extends: "acp",
      label: "Paseo E2E ACP",
      description: "E2E ACP provider fixture",
      command: ["npx", "-y", "--version"],
      env: {},
    });
  });
});

describe("DaemonConfigStore reload", () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs) removeTempDirSync(dir);
  });

  function createReloadableStore(
    options: {
      overrideControlledPaths?: string[];
      initialPersisted?: PersistedConfig;
      initialRelay?: Partial<NonNullable<MutableDaemonConfig["relay"]>>;
    } = {},
  ) {
    const paseoHome = createTempDirSync("paseo-daemon-config-reload-", { cleanup: "manual" });
    tempDirs.push(paseoHome);
    if (options.initialPersisted) {
      writeFileSync(
        path.join(paseoHome, "config.json"),
        `${JSON.stringify(options.initialPersisted, null, 2)}\n`,
      );
    }
    const persisted = loadPersistedConfig(paseoHome);
    const relayEnabledFallback = persisted.daemon?.relay?.enabled === undefined;
    const initialMutable = reloadableConfig(persisted, { relayEnabledFallback });
    if (options.initialRelay) {
      initialMutable.relay = { ...initialMutable.relay!, ...options.initialRelay };
    }
    const store = new DaemonConfigStore(paseoHome, initialMutable, undefined, {
      reloadSource: {
        resolve: (nextPersisted) => {
          const mutable = reloadableConfig(nextPersisted, { relayEnabledFallback });
          if (options.overrideControlledPaths?.includes("daemon.relay.enabled")) {
            mutable.relay = initialMutable.relay;
          }
          return {
            mutable,
            overrideControlledPaths: options.overrideControlledPaths ?? [],
          };
        },
      },
    });
    return { paseoHome, store, persisted };
  }

  function writeConfig(paseoHome: string, config: unknown): void {
    writeFileSync(path.join(paseoHome, "config.json"), `${JSON.stringify(config, null, 2)}\n`);
  }

  test("applies overlapping plugin mutations to the latest committed sources", async () => {
    const { store } = createReloadableStore({
      initialPersisted: {
        plugins: {
          a: { source: "directory", path: "/a", enabled: false },
          b: { source: "directory", path: "/b", enabled: true },
        },
      },
    });
    const enable = store.patch((current) => ({
      plugins: {
        ...current.plugins,
        a: { ...current.plugins.a!, enabled: true },
      },
    }));
    const disable = store.patch((current) => ({
      plugins: {
        ...current.plugins,
        b: { ...current.plugins.b!, enabled: false },
      },
    }));
    await Promise.all([enable, disable]);
    expect(store.get().plugins).toEqual({
      a: { source: "directory", path: "/a", enabled: true },
      b: { source: "directory", path: "/b", enabled: false },
    });
  });

  describe("plugin entries edited in config.json while the daemon runs", () => {
    const other = { source: "directory", path: "/other", enabled: true } as const;
    const local = { source: "directory", path: "/local", enabled: true } as const;

    function disableOther(store: DaemonConfigStore) {
      return store.patch((current) => ({
        plugins: { ...current.plugins, other: { ...current.plugins.other!, enabled: false } },
      }));
    }

    function removeOther(store: DaemonConfigStore) {
      return store.patch((current) => {
        const { other: _removed, ...rest } = current.plugins;
        return { plugins: rest };
      });
    }

    test("keeps a hand-added entry on disk when another plugin changes", async () => {
      const { paseoHome, store, persisted } = createReloadableStore({
        initialPersisted: { version: 1, plugins: { other } },
      });
      writeConfig(paseoHome, { ...persisted, plugins: { other, local } });

      await disableOther(store);

      expect(loadPersistedConfig(paseoHome).plugins).toEqual({
        other: { ...other, enabled: false },
        local,
      });
      expect(store.get().plugins).toEqual({ other: { ...other, enabled: false } });
    });

    test("does not write back an entry removed by hand when another plugin changes", async () => {
      const { paseoHome, store, persisted } = createReloadableStore({
        initialPersisted: { version: 1, plugins: { other, local } },
      });
      writeConfig(paseoHome, { ...persisted, plugins: { other } });

      await disableOther(store);

      expect(loadPersistedConfig(paseoHome).plugins).toEqual({
        other: { ...other, enabled: false },
      });
    });

    test("removing a plugin deletes only that entry from disk", async () => {
      const { paseoHome, store, persisted } = createReloadableStore({
        initialPersisted: { version: 1, plugins: { other } },
      });
      writeConfig(paseoHome, { ...persisted, plugins: { other, local } });

      await removeOther(store);

      expect(loadPersistedConfig(paseoHome).plugins).toEqual({ local });
      expect(store.get().plugins).toEqual({});
    });
  });

  test("serializes overlapping patches before committing their combined state", async () => {
    const { paseoHome, store } = createReloadableStore();
    const first = store.patch({ appendSystemPrompt: "first" });
    const second = store.patch({ browserTools: { enabled: true } });
    expect(store.get().appendSystemPrompt).toBe("");
    await Promise.all([first, second]);
    expect(store.get().appendSystemPrompt).toBe("first");
    expect(store.get().browserTools.enabled).toBe(true);
    expect(loadPersistedConfig(paseoHome).daemon).toMatchObject({
      appendSystemPrompt: "first",
      browserTools: { enabled: true },
    });
  });

  test("applies mutable edits and reports startup-only edits", async () => {
    const { paseoHome, store, persisted } = createReloadableStore();
    writeConfig(paseoHome, {
      ...persisted,
      daemon: {
        ...persisted.daemon,
        listen: "127.0.0.1:7777",
        browserTools: { enabled: true },
        git: { maxProcessesPerSecond: 12, maxProcessConcurrency: 3 },
      },
    });

    expect(await store.reload()).toEqual({
      appliedPaths: [
        "daemon.browserTools.enabled",
        "daemon.git.maxProcessConcurrency",
        "daemon.git.maxProcessesPerSecond",
      ],
      restartRequiredPaths: ["daemon.listen"],
      overrideControlledPaths: [],
    });
    expect(store.get().browserTools.enabled).toBe(true);
    expect(store.get().git).toEqual({ maxProcessesPerSecond: 12, maxProcessConcurrency: 3 });
  });

  test("reloads idle runtime cleanup in both directions without requiring a restart", async () => {
    const { paseoHome, store, persisted } = createReloadableStore();
    const changes: unknown[] = [];
    store.onFieldChange("idleRuntimeCleanup", (value) => changes.push(value));
    for (const enabled of [false, true]) {
      writeConfig(paseoHome, {
        ...persisted,
        agents: { ...persisted.agents, idleRuntimeCleanup: enabled },
      });
      expect(await store.reload()).toEqual({
        appliedPaths: ["agents.idleRuntimeCleanup"],
        restartRequiredPaths: [],
        overrideControlledPaths: [],
      });
      expect(store.get().idleRuntimeCleanup).toBe(enabled);
    }
    expect(changes).toEqual([false, true]);
    await store.patch({ idleRuntimeCleanup: false });
    expect(await store.reload()).toEqual({
      appliedPaths: [],
      restartRequiredPaths: [],
      overrideControlledPaths: [],
    });
    expect(store.get().idleRuntimeCleanup).toBe(false);
  });

  test("applies the global plugin switch in both directions", async () => {
    const { paseoHome, store, persisted } = createReloadableStore({
      initialPersisted: { version: 1, pluginsEnabled: false },
    });
    const changes: unknown[] = [];
    store.onFieldChange("pluginsEnabled", (value) => changes.push(value));

    writeConfig(paseoHome, { ...persisted, pluginsEnabled: true });
    expect(await store.reload()).toEqual({
      appliedPaths: ["pluginsEnabled"],
      restartRequiredPaths: [],
      overrideControlledPaths: [],
    });
    expect(store.get().pluginsEnabled).toBe(true);

    writeConfig(paseoHome, { ...persisted, pluginsEnabled: false });
    expect(await store.reload()).toEqual({
      appliedPaths: ["pluginsEnabled"],
      restartRequiredPaths: [],
      overrideControlledPaths: [],
    });
    expect(store.get().pluginsEnabled).toBe(false);
    expect(changes).toEqual([true, false]);
  });

  test("reports a saved off plugin switch at the wire boundary", () => {
    const { store } = createReloadableStore({
      initialPersisted: { version: 1, pluginsEnabled: false },
    });

    expect(store.get().pluginsEnabled).toBe(false);
    expect(toWireDaemonConfig(store.get()).pluginsEnabled).toBe(false);
  });

  test("classifies every leaf when a parent subtree is added", async () => {
    const { paseoHome, store } = createReloadableStore({
      initialPersisted: { version: 1 },
    });
    writeConfig(paseoHome, {
      version: 1,
      daemon: {
        relay: {
          enabled: false,
          endpoint: "relay.example.test:443",
          useTls: true,
        },
      },
    });

    expect(await store.reload()).toEqual({
      appliedPaths: ["daemon.relay.enabled", "daemon.relay.endpoint"],
      restartRequiredPaths: [],
      overrideControlledPaths: [],
    });
  });

  test("classifies every leaf when the daemon subtree is removed", async () => {
    const { paseoHome, store } = createReloadableStore({
      initialPersisted: {
        version: 1,
        daemon: {
          listen: "127.0.0.1:7777",
          browserTools: { enabled: true },
          relay: {
            enabled: false,
            endpoint: "relay.example.test:443",
            useTls: true,
          },
          serviceProxy: {
            listen: "127.0.0.1:7788",
            publicBaseUrl: "https://services.example.test",
          },
        },
      },
    });
    writeConfig(paseoHome, { version: 1 });

    expect(await store.reload()).toEqual({
      appliedPaths: ["daemon.browserTools.enabled", "daemon.relay.endpoint"],
      restartRequiredPaths: [
        "daemon.listen",
        "daemon.serviceProxy.listen",
        "daemon.serviceProxy.publicBaseUrl",
      ],
      overrideControlledPaths: [],
    });
    expect(store.get().relay?.enabled).toBe(false);
  });

  test("keeps overridden leaves separate from restart-required siblings", async () => {
    const { paseoHome, store } = createReloadableStore({
      initialPersisted: { version: 1 },
      overrideControlledPaths: ["daemon.relay.enabled"],
    });
    writeConfig(paseoHome, {
      version: 1,
      daemon: {
        relay: { enabled: false, endpoint: "relay.example.test:443" },
      },
    });

    expect(await store.reload()).toEqual({
      appliedPaths: [],
      restartRequiredPaths: [],
      overrideControlledPaths: ["daemon.relay.enabled"],
    });
  });

  test("saves and applies a relay change, keeping unrelated relay settings", async () => {
    const { paseoHome, store } = createReloadableStore({
      initialPersisted: {
        version: 1,
        daemon: { relay: { enabled: true, requireProtectedSecurity: false } },
      },
    });

    const applied = await store.updateRelay(
      { endpoint: "wss://relay.example.test/ws" },
      () => true,
    );

    expect(applied).toBe(true);
    expect(store.get().relay).toEqual({
      enabled: true,
      endpoint: "relay.example.test:443",
      publicEndpoint: "relay.example.test:443",
      useTls: true,
      publicUseTls: true,
      requireProtectedSecurity: false,
    });
    expect(loadPersistedConfig(paseoHome).daemon?.relay).toEqual({
      enabled: true,
      endpoint: "relay.example.test:443",
      useTls: true,
      requireProtectedSecurity: false,
    });
  });

  test("an unrelated reload keeps the relay a host was started with", async () => {
    const { paseoHome, store } = createReloadableStore({
      initialRelay: { endpoint: "embedded.example.test:443" },
    });
    writeConfig(paseoHome, { version: 1, daemon: { browserTools: { enabled: true } } });

    await store.reload();

    expect(store.get().relay?.endpoint).toBe("embedded.example.test:443");
  });

  test("a reload moves the relay when config.json changed its address", async () => {
    const { paseoHome, store } = createReloadableStore();
    writeConfig(paseoHome, {
      version: 1,
      daemon: { relay: { endpoint: "relay.example.test:8443" } },
    });

    await store.reload();

    expect(store.get().relay).toMatchObject({
      endpoint: "relay.example.test:8443",
      publicEndpoint: "relay.example.test:8443",
      useTls: false,
    });
  });

  test("a refused relay change writes nothing", async () => {
    const { paseoHome, store } = createReloadableStore({
      initialPersisted: { version: 1, daemon: { relay: { enabled: true } } },
    });
    const before = store.get();

    expect(await store.updateRelay({ enabled: false }, () => false)).toBe(false);

    expect(store.get()).toEqual(before);
    expect(loadPersistedConfig(paseoHome).daemon?.relay).toEqual({ enabled: true });
  });

  test("restores the saved relay settings when applying them fails", async () => {
    const { paseoHome, store } = createReloadableStore({
      initialPersisted: { version: 1, daemon: { relay: { enabled: true } } },
    });
    store.onApply(() => {
      throw new Error("Apply failed");
    });

    await expect(store.updateRelay({ enabled: false }, () => true)).rejects.toThrow("Apply failed");

    expect(store.get().relay?.enabled).toBe(true);
    expect(loadPersistedConfig(paseoHome).daemon?.relay).toEqual({ enabled: true });
  });

  test("invalid JSON and invalid schema apply nothing", async () => {
    const { paseoHome, store } = createReloadableStore();
    writeFileSync(path.join(paseoHome, "config.json"), "{ nope\n");
    await expect(store.reload()).rejects.toThrow("Invalid JSON");
    expect(store.get().browserTools.enabled).toBe(false);

    writeConfig(paseoHome, { daemon: { browserTools: { enabled: "yes" } } });
    await expect(store.reload()).rejects.toThrow("Invalid config");
    expect(store.get().browserTools.enabled).toBe(false);
  });

  test("removing providers and optional profiles clears live state", async () => {
    const { paseoHome, store, persisted } = createReloadableStore();
    writeConfig(paseoHome, {
      ...persisted,
      daemon: {
        ...persisted.daemon,
        terminalProfiles: [{ id: "shell", name: "Shell", command: "bash" }],
        agentProfiles: [{ id: "review", name: "Review", provider: "codex" }],
      },
      agents: {
        providers: {
          gemini: { extends: "acp", label: "Gemini", command: ["gemini", "--acp"] },
        },
      },
    });
    await store.reload();

    writeConfig(paseoHome, persisted);
    const result = await store.reload();

    expect(result.appliedPaths).toEqual([
      "agents.providers",
      "daemon.agentProfiles",
      "daemon.terminalProfiles",
    ]);
    // Only the fresh-home seed remains; the removed provider is gone.
    expect(store.get().providers).toEqual(persisted.agents?.providers ?? {});
    expect(store.get().providers).not.toHaveProperty("gemini");
    expect(store.get().terminalProfiles).toBeUndefined();
    expect(store.get().agentProfiles).toBeUndefined();
  });

  test("reload folds a profile file written with featureValues into options, and saving it persists options", async () => {
    const { paseoHome, store, persisted } = createReloadableStore();
    writeConfig(paseoHome, {
      ...persisted,
      daemon: {
        ...persisted.daemon,
        agentProfiles: [
          {
            id: "legacy",
            name: "Legacy",
            provider: "codex",
            featureValues: { service_tier: "fast" },
          },
        ],
      },
    });

    await store.reload();

    expect(store.get().agentProfiles).toEqual([
      { id: "legacy", name: "Legacy", provider: "codex", options: { service_tier: "fast" } },
    ]);
    // The app reads the profile and writes the list back on its next edit.
    await store.patch({ agentProfiles: store.get().agentProfiles });
    expect(loadPersistedConfig(paseoHome).daemon?.agentProfiles).toEqual([
      { id: "legacy", name: "Legacy", provider: "codex", options: { service_tier: "fast" } },
    ]);
  });

  test("reports a launch-controlled edit without changing live state", async () => {
    const { paseoHome, store, persisted } = createReloadableStore({
      overrideControlledPaths: ["daemon.relay.enabled"],
    });
    const initialRelay = store.get().relay?.enabled;
    writeConfig(paseoHome, {
      ...persisted,
      daemon: { ...persisted.daemon, relay: { enabled: !initialRelay } },
    });

    expect(await store.reload()).toEqual({
      appliedPaths: [],
      restartRequiredPaths: [],
      overrideControlledPaths: ["daemon.relay.enabled"],
    });
    expect(store.get().relay?.enabled).toBe(initialRelay);
  });

  test("an unrelated patch does not mark a manual override-owned edit as applied", async () => {
    const { paseoHome, store, persisted } = createReloadableStore({
      overrideControlledPaths: ["daemon.relay.enabled"],
    });
    writeConfig(paseoHome, {
      ...persisted,
      daemon: { ...persisted.daemon, relay: { enabled: true } },
    });
    await store.patch({ appendSystemPrompt: "patched elsewhere" });

    expect(await store.reload()).toEqual({
      appliedPaths: [],
      restartRequiredPaths: [],
      overrideControlledPaths: ["daemon.relay.enabled"],
    });
  });

  test("reports startup-only launch overrides instead of restart warnings", async () => {
    const { paseoHome, store, persisted } = createReloadableStore({
      overrideControlledPaths: ["daemon.listen", "daemon.relay.endpoint"],
    });
    writeConfig(paseoHome, {
      ...persisted,
      daemon: {
        ...persisted.daemon,
        listen: "127.0.0.1:7777",
        relay: {
          ...persisted.daemon?.relay,
          endpoint: "relay.example.test:443",
        },
      },
    });

    expect(await store.reload()).toEqual({
      appliedPaths: [],
      restartRequiredPaths: [],
      overrideControlledPaths: ["daemon.listen", "daemon.relay.endpoint"],
    });
  });

  test("a no-op reload returns empty path lists", async () => {
    const { store } = createReloadableStore();
    expect(await store.reload()).toEqual({
      appliedPaths: [],
      restartRequiredPaths: [],
      overrideControlledPaths: [],
    });
  });
});

describe("DaemonConfigStore speech settings", () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs) removeTempDirSync(dir);
  });

  function createSpeechStore(initialPersisted?: unknown, env: NodeJS.ProcessEnv = {}) {
    const paseoHome = createTempDirSync("paseo-daemon-config-speech-", { cleanup: "manual" });
    tempDirs.push(paseoHome);
    if (initialPersisted) {
      writeFileSync(
        path.join(paseoHome, "config.json"),
        `${JSON.stringify(initialPersisted, null, 2)}\n`,
      );
    }
    const persisted = loadPersistedConfig(paseoHome);
    const applied: PersistedConfig[] = [];
    const speech = {
      read: (next: PersistedConfig) => readSpeechSettings(next, env),
      apply: (next: PersistedConfig) => applied.push(next),
    };
    const store = new DaemonConfigStore(paseoHome, reloadableConfig(persisted), undefined, {
      speech,
      reloadSource: {
        resolve: (next) => ({ mutable: reloadableConfig(next), overrideControlledPaths: [] }),
      },
    });
    return { paseoHome, store, applied, persisted };
  }

  test("reads, patches, and clears local STT language without losing it on other saves", async () => {
    const { paseoHome, store } = createSpeechStore({
      features: { dictation: { stt: { language: "fr" } } },
    });
    expect(store.get().features?.dictation.stt).toEqual({ provider: "local", language: "fr" });
    await store.patch({ features: { voiceMode: { enabled: true } } });
    expect(loadPersistedConfig(paseoHome).features?.dictation?.stt).toEqual({
      provider: "local",
      language: "fr",
    });
    const patched = await store.patch({
      features: { dictation: { stt: { provider: "local", language: "de" } } },
    });
    expect(patched.features?.dictation.stt).toEqual({ provider: "local", language: "de" });
    await store.patch({ features: { dictation: { stt: { language: null } } } });
    expect(loadPersistedConfig(paseoHome).features?.dictation?.stt).toEqual({ provider: "local" });
  });

  test("reports language env overrides for both local STT sites", async () => {
    const { store } = createSpeechStore(
      {},
      { PASEO_DICTATION_LANGUAGE: "fr", PASEO_VOICE_LANGUAGE: "de" },
    );
    expect(store.get().envOverrides).toMatchObject({
      "features.dictation.stt.language": "AMBLE_DICTATION_LANGUAGE",
      "features.voiceMode.stt.language": "AMBLE_VOICE_LANGUAGE",
    });
  });

  test("keeps voice mode off until it is turned on", async () => {
    const { paseoHome, store } = createSpeechStore();

    expect(store.get().features?.dictation.enabled).toBe(true);
    expect(store.get().features?.voiceMode.enabled).toBe(false);

    const result = await store.patch({ features: { voiceMode: { enabled: true } } });

    expect(result.features?.voiceMode.enabled).toBe(true);
    expect(loadPersistedConfig(paseoHome).features?.voiceMode?.enabled).toBe(true);
  });

  // COMPAT(peerCoordinationConfig): previous-release hosts persist and report this switch through the
  // config API; a patch used to be accepted and silently dropped, so peer consent never turned on.
  test("persists and reports features.peerCoordination without disturbing speech settings", async () => {
    const { paseoHome, store } = createSpeechStore({
      features: { dictation: { stt: { language: "fr" } } },
    });
    expect(store.get().features?.peerCoordination).toBeUndefined();

    const result = await store.patch({ features: { peerCoordination: true } });

    expect(result.features?.peerCoordination).toBe(true);
    expect(result.features?.dictation.stt).toEqual({ provider: "local", language: "fr" });
    expect(store.get().features?.peerCoordination).toBe(true);
    const persisted = loadPersistedConfig(paseoHome);
    expect(persisted.features?.peerCoordination).toBe(true);
    expect(persisted.features?.dictation?.stt?.language).toBe("fr");

    await store.patch({ features: { voiceMode: { enabled: true } } });
    expect(store.get().features?.peerCoordination).toBe(true);
    expect(loadPersistedConfig(paseoHome).features?.peerCoordination).toBe(true);

    const off = await store.patch({ features: { peerCoordination: false } });
    expect(off.features?.peerCoordination).toBe(false);
    expect(loadPersistedConfig(paseoHome).features?.peerCoordination).toBe(false);
  });

  test("stores the OpenAI key without ever returning it", async () => {
    const { paseoHome, store, applied } = createSpeechStore();

    const result = await store.patch({
      features: { dictation: { stt: { provider: "openai", apiKey: " sk-test " } } },
    });

    expect(result.features?.dictation.stt).toEqual({ provider: "openai", hasApiKey: true });
    expect(JSON.stringify(result)).not.toContain("sk-test");
    expect(loadPersistedConfig(paseoHome).features?.dictation?.stt).toMatchObject({
      apiKey: "sk-test",
    });
    expect(applied).toHaveLength(1);
  });

  test("applies a replaced key even though the visible settings do not change", async () => {
    const { store, applied } = createSpeechStore({
      version: 1,
      features: { dictation: { stt: { provider: "openai", apiKey: "sk-old" } } },
    });

    await store.patch({ features: { dictation: { stt: { apiKey: "sk-new" } } } });

    expect(applied.map((next) => next.features?.dictation?.stt)).toEqual([
      { provider: "openai", apiKey: "sk-new" },
    ]);
  });

  test("switching provider clears the previous provider's model", async () => {
    const { paseoHome, store } = createSpeechStore({
      version: 1,
      features: { dictation: { stt: { provider: "local", model: "parakeet-tdt-0.6b-v3-int8" } } },
    });

    const result = await store.patch({ features: { dictation: { stt: { provider: "openai" } } } });

    expect(result.features?.dictation.stt).toEqual({ provider: "openai", hasApiKey: false });
    expect(loadPersistedConfig(paseoHome).features?.dictation?.stt).toEqual({
      provider: "openai",
    });
  });

  test("rejects a local model id outside the catalog without persisting it", async () => {
    const { paseoHome, store, applied } = createSpeechStore();

    await expect(
      store.patch({ features: { voiceMode: { tts: { provider: "local", model: "nope" } } } }),
    ).rejects.toThrow("Unknown local voice model: nope");
    expect(loadPersistedConfig(paseoHome).features?.voiceMode).toBeUndefined();
    expect(applied).toEqual([]);
  });

  test("reload applies hand-edited speech settings without a restart", async () => {
    const { paseoHome, store, applied, persisted } = createSpeechStore();
    writeFileSync(
      path.join(paseoHome, "config.json"),
      `${JSON.stringify({ ...persisted, features: { voiceMode: { enabled: false } } }, null, 2)}\n`,
    );

    const result = await store.reload();

    expect(result.appliedPaths).toContain("features.voiceMode");
    expect(result.restartRequiredPaths).toEqual([]);
    expect(store.get().features?.voiceMode.enabled).toBe(false);
    expect(applied).toHaveLength(1);
  });
  test("merges same-provider fields and replaces the whole variant when provider changes", async () => {
    const { paseoHome, store } = createSpeechStore();
    await store.patch({
      features: {
        voiceMode: {
          stt: { provider: "openai", apiKey: "secret", baseUrl: "https://site/v1", model: "first" },
        },
      },
    });
    await store.patch({ features: { voiceMode: { stt: { model: "second", baseUrl: null } } } });
    expect(loadPersistedConfig(paseoHome).features?.voiceMode?.stt).toEqual({
      provider: "openai",
      apiKey: "secret",
      model: "second",
    });
    await store.patch({ features: { voiceMode: { stt: { provider: "openai", model: "third" } } } });
    expect(store.get().features?.voiceMode.stt).toEqual({
      provider: "openai",
      model: "third",
      hasApiKey: true,
    });
    await store.patch({ features: { voiceMode: { stt: { apiKey: "new-secret" } } } });
    await store.patch({ features: { voiceMode: { stt: { provider: "local" } } } });
    await store.patch({ features: { voiceMode: { stt: { provider: "openai" } } } });
    expect(store.get().features?.voiceMode.stt).toEqual({ provider: "openai", hasApiKey: false });
  });

  test("keeps a saved OpenAI key when a full variant patch omits the write-only key", async () => {
    const { paseoHome, store } = createSpeechStore({
      features: { voiceMode: { stt: { provider: "openai", apiKey: "saved-secret" } } },
    });
    const result = await store.patch({
      features: { voiceMode: { stt: { provider: "openai", model: "whisper-1" } } },
    });
    expect(result.features?.voiceMode.stt).toEqual({
      provider: "openai",
      model: "whisper-1",
      hasApiKey: true,
    });
    expect(loadPersistedConfig(paseoHome).features?.voiceMode?.stt).toEqual({
      provider: "openai",
      apiKey: "saved-secret",
      model: "whisper-1",
    });
    expect(JSON.stringify(result)).not.toContain("saved-secret");
  });

  test("loads a legacy host, redacts its key and writes the normalized config after any save", async () => {
    const { paseoHome, store } = createSpeechStore({
      providers: { openai: { apiKey: "legacy-secret", stt: { baseUrl: "https://old/v1" } } },
      features: { voiceMode: { enabled: true, stt: { provider: "openai" } } },
    });
    expect(store.get().features?.voiceMode.stt).toEqual({
      provider: "openai",
      baseUrl: "https://old/v1",
      hasApiKey: true,
    });
    expect(JSON.stringify(store.get())).not.toContain("legacy-secret");
    await store.patch({ autoArchiveAfterMerge: true });
    const disk = JSON.parse(readFileSync(path.join(paseoHome, "config.json"), "utf8"));
    expect(disk.providers).not.toHaveProperty("openai");
    expect(disk.features.voiceMode.stt.apiKey).toBe("legacy-secret");
  });

  test("reports env overrides and removes fallback provenance after saving a key", async () => {
    const { store } = createSpeechStore(
      { features: { voiceMode: { stt: { provider: "openai", model: "configured" } } } },
      {
        PASEO_VOICE_STT_PROVIDER: "local",
        OPENAI_API_KEY: "env-secret",
      },
    );
    expect(store.get().features?.voiceMode.stt.provider).toBe("local");
    expect(store.get().envOverrides).toEqual({
      "features.voiceMode.stt.provider": "PASEO_VOICE_STT_PROVIDER",
    });
    const other = createSpeechStore(
      { features: { voiceMode: { stt: { provider: "openai" } } } },
      {
        OPENAI_API_KEY: "env-secret",
        OPENAI_STT_BASE_URL: "https://env/v1",
        STT_MODEL: "override",
      },
    ).store;
    expect(other.get().envOverrides).toEqual({
      // The shared OPENAI_API_KEY is not sent to a custom address, so it overrides nothing.
      "features.voiceMode.stt.baseUrl": "OPENAI_STT_BASE_URL",
      "features.voiceMode.stt.model": "STT_MODEL",
    });
    expect(other.get().features?.voiceMode.stt.hasApiKey).toBe(false);
    await other.patch({
      features: { voiceMode: { stt: { apiKey: "saved-secret", baseUrl: "https://saved/v1" } } },
    });
    expect(other.get().envOverrides).toEqual({ "features.voiceMode.stt.model": "STT_MODEL" });
    expect(JSON.stringify(other.get())).not.toContain("secret");
  });
});

test("usage policy persists across restart and live reload", async () => {
  const paseoHome = createTempDirSync("usage-policy-", { cleanup: "manual" });
  try {
    const initial = reloadableConfig({});
    const store = new DaemonConfigStore(paseoHome, initial, undefined, {
      reloadSource: {
        resolve: (persisted) => ({
          mutable: reloadableConfig(persisted),
          overrideControlledPaths: [],
        }),
      },
    });
    await store.patch({ usage: { enabled: false } });
    expect(loadConfig(paseoHome, { env: {} }).usageEnabled).toBe(false);
    const persisted = loadPersistedConfig(paseoHome);
    const restarted = new DaemonConfigStore(paseoHome, reloadableConfig(persisted));
    expect(restarted.get().usage).toEqual({ enabled: false });
    writeFileSync(
      path.join(paseoHome, "config.json"),
      JSON.stringify({ daemon: { usage: { enabled: true } } }),
    );
    await store.reload();
    expect(store.get().usage).toEqual({ enabled: true });
  } finally {
    removeTempDirSync(paseoHome);
  }
});

describe("model orchestration settings", () => {
  const homes: string[] = [];
  afterEach(() => {
    for (const home of homes.splice(0)) removeTempDirSync(home);
  });

  function setup(home = createTempDirSync("paseo-orchestration-", { cleanup: "manual" })) {
    homes.push(home);
    const initial = {
      ...reloadableConfig(loadPersistedConfig(home)),
      orchestration: resolveInitialOrchestrationConfig(loadConfig(home, { env: {} })),
    };
    return { home, store: new DaemonConfigStore(home, initial, undefined) };
  }
  const saved = (home: string) => loadPersistedConfig(home).agents?.orchestration;
  const codex = { provider: "codex", model: "gpt-5.4" };
  const opus = { provider: "claude", model: "opus" };

  test("generic and synchronous config writes cannot set or raise worker permissions", async () => {
    const { home, store } = setup();
    const patch = { orchestration: { workerPermissionLevel: "full" as const } };
    await expect(store.patch(patch)).rejects.toThrow("Only the computer owner");
    expect(() => store.patchSync(patch)).toThrow("Only the computer owner");
    await store.patch({ orchestration: { workerPermissionLevel: "ask" } }, () => true);
    await expect(store.patch(patch, () => false)).rejects.toThrow("Only the computer owner");
    expect(saved(home)?.workerPermissionLevel).toBe("ask");
  });

  test("CLI reload cannot activate a changed permission level without owner authority", async () => {
    const { home } = setup();
    const store = new DaemonConfigStore(home, reloadableConfig({}), undefined, {
      reloadSource: {
        resolve: (persisted) => ({
          mutable: {
            ...reloadableConfig(persisted),
            orchestration: resolveInitialOrchestrationConfig(persisted.agents ?? {}),
          },
          overrideControlledPaths: [],
        }),
      },
    });
    writeFileSync(
      path.join(home, "config.json"),
      JSON.stringify({
        agents: { orchestration: { enabled: false, workerPermissionLevel: "full" } },
      }),
    );
    await expect(store.reload(() => false)).rejects.toThrow("Only the computer owner");
    expect(store.get().orchestration?.workerPermissionLevel).toBeUndefined();
    await store.reload(() => true);
    expect(store.get().orchestration?.workerPermissionLevel).toBe("full");
  });

  test("turning it on is kept in the reply, on disk and after a restart", async () => {
    const { home, store } = setup();
    const next = await store.patch({ orchestration: { enabled: true } });
    expect(next.orchestration).toMatchObject({ enabled: true, subAgents: [] });
    expect(saved(home)).toMatchObject({ enabled: true });
    expect(setup(home).store.get().orchestration?.enabled).toBe(true);
  });

  test("model choices and the worker limit survive the switch and a restart", async () => {
    const { home, store } = setup();
    await store.patch({ orchestration: { orchestrator: codex, subAgents: [opus] } });
    await store.patch({ orchestration: { maxConcurrentWorkers: 3, autoSelectModels: true } });
    await store.patch({ orchestration: { enabled: true } });
    const expected = {
      enabled: true,
      orchestrator: codex,
      subAgents: [opus],
      maxConcurrentWorkers: 3,
      autoSelectModels: true,
    };
    expect(saved(home)).toEqual(expected);
    expect(setup(home).store.get().orchestration).toEqual(expected);
  });

  test("a choice made while off is saved with the switch, which earlier releases require", async () => {
    const { home, store } = setup();
    await store.patch({ orchestration: { orchestrator: codex } });
    expect(saved(home)).toMatchObject({ enabled: false, orchestrator: codex });
  });

  test("the orchestrator can be cleared", async () => {
    const { home, store } = setup();
    await store.patch({ orchestration: { enabled: true, orchestrator: codex } });
    const cleared = await store.patch({ orchestration: { orchestrator: null } });
    expect(cleared.orchestration?.orchestrator).toBeNull();
    expect(setup(home).store.get().orchestration?.orchestrator).toBeUndefined();
  });

  test("removing a provider drops its models from the choices", async () => {
    const { home, store } = setup();
    await store.patch({
      orchestration: { enabled: true, orchestrator: codex, subAgents: [codex, opus] },
    });
    const next = await store.patch({ removeProviders: ["codex"] });
    expect(next.orchestration).toMatchObject({ orchestrator: null, subAgents: [opus] });
    expect(saved(home)).toMatchObject({ orchestrator: null, subAgents: [opus] });
  });
});

describe("agent limit on disk", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) removeTempDirSync(dir);
  });

  function start(saved?: number) {
    const home = createTempDirSync("amble-agent-limit-", { cleanup: "manual" });
    dirs.push(home);
    const file = path.join(home, "config.json");
    if (saved !== undefined) {
      writeFileSync(file, JSON.stringify({ daemon: { maxRunningAgents: saved } }));
    }
    const store = new DaemonConfigStore(home, reloadableConfig(loadPersistedConfig(home)));
    const onDisk = () => JSON.parse(readFileSync(file, "utf8")).daemon ?? {};
    return { store, onDisk };
  }

  test("keeps an active limit and removes the key when it is turned off", async () => {
    const { store, onDisk } = start();
    await store.patch({ maxRunningAgents: 3 });
    expect(onDisk().maxRunningAgents).toBe(3);
    await store.patch({ maxRunningAgents: 0 });
    expect(onDisk()).not.toHaveProperty("maxRunningAgents");
    expect(store.get().maxRunningAgents).toBe(0);
  });

  test("removes a saved 0 on start and leaves a saved limit", () => {
    const off = start(0);
    expect(off.onDisk()).not.toHaveProperty("maxRunningAgents");
    expect(off.store.get().maxRunningAgents).toBe(0);
    expect(start(2).onDisk().maxRunningAgents).toBe(2);
  });
});
