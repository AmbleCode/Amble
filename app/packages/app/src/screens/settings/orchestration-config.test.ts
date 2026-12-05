import { afterEach, describe, expect, it, vi } from "vitest";
import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import type { MutableDaemonConfig } from "@getpaseo/protocol/messages";
import {
  addSubAgent,
  createEnabledPatch,
  createOrchestratorPatch,
  createSubAgentsPatch,
  findUnavailableRefs,
  formatModelRef,
  getOrchestrationState,
  hasSelectableProviders,
  isModelRefAvailable,
  removeSubAgent,
  resolveRefDisplay,
  withSaveTimeout,
} from "./orchestration-config";
import { buildSelectableProviderSelectorProviders } from "@/provider-selection/provider-selection";

function makeEntry(overrides: Partial<ProviderSnapshotEntry> = {}): ProviderSnapshotEntry {
  return {
    provider: "codex",
    status: "ready",
    enabled: true,
    models: [
      { provider: "codex", id: "gpt-5.4", label: "GPT 5.4" },
      { provider: "codex", id: "gpt-5-mini", label: "GPT 5 Mini" },
    ],
    ...overrides,
  };
}

function makeConfig(
  overrides: {
    enabled?: boolean;
    orchestrator?: { provider: string; model: string } | null;
    subAgents?: { provider: string; model: string }[];
  } = {},
): MutableDaemonConfig {
  return {
    mcp: { injectIntoAgents: true },
    browserTools: { enabled: false },
    providers: {},
    metadataGeneration: { providers: [] },
    autoArchiveAfterMerge: false,
    enableTerminalAgentHooks: false,
    appendSystemPrompt: "",
    orchestration: { enabled: false, subAgents: [], ...overrides },
  };
}

describe("orchestration-config", () => {
  it("normalizes saved duplicates for Settings and Orchestrate without losing distinct keys", () => {
    const first = { provider: "direct-key:one", model: "vendor/shared" };
    const second = { provider: "direct-key:two", model: "vendor/shared" };
    const unavailable = { provider: "offline-key", model: "saved-model" };
    const config = makeConfig({
      subAgents: [first, second, { ...first }, unavailable, { ...unavailable }],
    });
    expect(getOrchestrationState(config).subAgents).toEqual([first, second, unavailable]);
    expect(config.orchestration?.subAgents).toHaveLength(5);
  });

  it("does not confuse references with delimiter characters", () => {
    const refs = [
      { provider: "source/key", model: "model" },
      { provider: "source", model: "key/model" },
    ];
    expect(getOrchestrationState(makeConfig({ subAgents: refs })).subAgents).toEqual(refs);
  });

  it("derives empty state from a null config", () => {
    expect(getOrchestrationState(null)).toEqual({
      enabled: false,
      orchestrator: null,
      subAgents: [],
    });
  });

  it("round-trips orchestrator and sub-agent selections", () => {
    const config = makeConfig({
      enabled: true,
      orchestrator: { provider: "codex", model: "gpt-5.4" },
      subAgents: [{ provider: "claude", model: "opus" }],
    });
    expect(getOrchestrationState(config)).toEqual({
      enabled: true,
      orchestrator: { provider: "codex", model: "gpt-5.4" },
      subAgents: [{ provider: "claude", model: "opus" }],
    });
  });

  it("drops blank refs instead of surfacing them", () => {
    const config = makeConfig({
      orchestrator: { provider: " ", model: "gpt-5.4" },
      subAgents: [{ provider: "codex", model: "  " }],
    });
    expect(getOrchestrationState(config)).toEqual({
      enabled: false,
      orchestrator: null,
      subAgents: [],
    });
  });

  it("keeps enabled:true with no models selected", () => {
    const config = makeConfig({ enabled: true });
    expect(getOrchestrationState(config)).toEqual({
      enabled: true,
      orchestrator: null,
      subAgents: [],
    });
  });

  it("builds minimal patches for each control", () => {
    expect(createEnabledPatch(true)).toEqual({ orchestration: { enabled: true } });
    expect(createOrchestratorPatch({ provider: "codex", model: "gpt-5.4" })).toEqual({
      orchestration: { orchestrator: { provider: "codex", model: "gpt-5.4" } },
    });
    expect(createOrchestratorPatch(null)).toEqual({ orchestration: { orchestrator: null } });
    expect(createSubAgentsPatch([{ provider: "codex", model: "gpt-5-mini" }])).toEqual({
      orchestration: { subAgents: [{ provider: "codex", model: "gpt-5-mini" }] },
    });
  });

  it("adds sub-agents without duplicating them", () => {
    const current = [{ provider: "codex", model: "gpt-5-mini" }];
    const selection = { provider: "codex", model: "gpt-5-mini" };
    expect(addSubAgent(current, selection)).toEqual(current);
    expect(addSubAgent(current, selection)).not.toBe(current);
    expect(addSubAgent(current, { provider: "claude", model: "opus" })).toEqual([
      ...current,
      { provider: "claude", model: "opus" },
    ]);
  });

  it("removes the matching sub-agent only", () => {
    const current = [
      { provider: "codex", model: "gpt-5-mini" },
      { provider: "claude", model: "opus" },
    ];
    expect(removeSubAgent(current, { provider: "codex", model: "gpt-5-mini" })).toEqual([
      { provider: "claude", model: "opus" },
    ]);
  });

  it("accepts a saved model by id or alias on a ready provider", () => {
    const entries = [
      makeEntry({
        models: [{ provider: "codex", id: "gpt-5.4", label: "GPT", aliases: ["latest"] }],
      }),
    ];
    expect(isModelRefAvailable(entries, { provider: "codex", model: "gpt-5.4" })).toBe(true);
    expect(isModelRefAvailable(entries, { provider: "codex", model: "latest" })).toBe(true);
  });

  it("flags saved models missing from the catalog", () => {
    const refs = [
      { provider: "codex", model: "gpt-5.4" },
      { provider: "codex", model: "retired-model" },
      { provider: "missing-provider", model: "x" },
    ];
    expect(findUnavailableRefs([makeEntry()], refs)).toEqual([
      { provider: "codex", model: "retired-model" },
      { provider: "missing-provider", model: "x" },
    ]);
  });

  it("treats disabled or unready providers as unavailable", () => {
    const ref = { provider: "codex", model: "gpt-5.4" };
    expect(isModelRefAvailable([makeEntry({ enabled: false })], ref)).toBe(false);
    expect(isModelRefAvailable([makeEntry({ status: "loading" })], ref)).toBe(false);
    expect(isModelRefAvailable([makeEntry({ status: "loading", models: undefined })], ref)).toBe(
      false,
    );
  });

  it("reports no selectable providers for empty, undefined, or disabled catalogs", () => {
    expect(hasSelectableProviders(undefined)).toBe(false);
    expect(hasSelectableProviders([])).toBe(false);
    expect(hasSelectableProviders([makeEntry({ enabled: false })])).toBe(false);
    expect(hasSelectableProviders([makeEntry()])).toBe(true);
  });

  it("formats refs as provider/model", () => {
    expect(formatModelRef({ provider: "codex", model: "gpt-5.4" })).toBe("codex/gpt-5.4");
  });

  it("resolves display labels from the catalog with raw-id fallback", () => {
    const providers = buildSelectableProviderSelectorProviders(
      [makeEntry(), { ...makeEntry(), provider: "claude", models: [] }],
      { selectedProvider: null },
    );
    expect(resolveRefDisplay(providers, { provider: "codex", model: "gpt-5.4" })).toEqual({
      providerLabel: "codex",
      modelLabel: "GPT 5.4",
    });
    expect(resolveRefDisplay(providers, { provider: "unknown", model: "whatever" })).toEqual({
      providerLabel: "unknown",
      modelLabel: "whatever",
    });
  });
});

describe("withSaveTimeout", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("resolves with the save result when the host answers in time", async () => {
    await expect(withSaveTimeout(Promise.resolve("saved"), "timed out", 50)).resolves.toBe("saved");
  });

  it("rejects with the visible message when the host never answers", async () => {
    vi.useFakeTimers();
    const pending = withSaveTimeout(new Promise<never>(() => undefined), "timed out", 1000);
    const assertion = expect(pending).rejects.toThrow("timed out");
    await vi.advanceTimersByTimeAsync(1000);
    await assertion;
  });

  it("passes a host failure through and clears the timer", async () => {
    vi.useFakeTimers();
    await expect(withSaveTimeout(Promise.reject(new Error("denied")), "timed out")).rejects.toThrow(
      "denied",
    );
    expect(vi.getTimerCount()).toBe(0);
  });
});
