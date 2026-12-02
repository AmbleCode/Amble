import { describe, expect, it } from "vitest";
import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import {
  resolveRemoteAgent,
  resolveRemoteProviderId,
  type ResolveRemoteAgentInput,
} from "./remote-agent-source";
import type { RemoteModelSource } from "./selection";

const EXECUTION = "execution";
const STUDIO = "studio-mac";
const LAPTOP = "laptop";
const REMOTE_STUDIO = "remote-111111111111111111111111";
const REMOTE_LAPTOP = "remote-222222222222222222222222";

const hosts = [
  { serverId: EXECUTION, label: "Studio PC" },
  { serverId: STUDIO, label: "Studio Mac" },
  { serverId: LAPTOP, label: "Laptop" },
];

function source(overrides: Partial<RemoteModelSource> = {}): RemoteModelSource {
  return {
    id: STUDIO,
    label: "Studio Mac",
    connected: true,
    remoteModelsSupported: true,
    discovery: "ready",
    providers: [
      {
        provider: "opencode",
        label: "OpenCode",
        remoteEligible: true,
        enabled: true,
        status: "ready",
        models: [
          { id: "deepseek-v4", label: "DeepSeek V4" },
          { id: "qwen3-coder", label: "Qwen3 Coder" },
        ],
      },
    ],
    ...overrides,
  };
}

function remoteEntry(provider: string, label: string, models: string[]): ProviderSnapshotEntry {
  return {
    provider,
    status: "ready",
    enabled: true,
    label,
    models: models.map((id) => ({ provider, id, label: id })),
  };
}

function baseInput(overrides: Partial<ResolveRemoteAgentInput> = {}): ResolveRemoteAgentInput {
  return {
    primaryServerId: EXECUTION,
    hosts,
    connectionStatus: new Map([
      [EXECUTION, "online"],
      [STUDIO, "online"],
      [LAPTOP, "online"],
    ]),
    sourceSupport: new Map([
      [EXECUTION, true],
      [STUDIO, true],
      [LAPTOP, true],
    ]),
    sources: [source()],
    savedSelections: [
      { sourceServerId: STUDIO, provider: "opencode", model: "deepseek-v4" },
      { sourceServerId: STUDIO, provider: "opencode", model: "qwen3-coder" },
    ],
    hostEntries: [remoteEntry(REMOTE_STUDIO, "Studio Mac", ["deepseek-v4", "qwen3-coder"])],
    snapshotLoading: false,
    executionSupported: true,
    executionConnected: true,
    selectedComputerId: STUDIO,
    selectedModelKey: null,
    hasTask: true,
    ...overrides,
  };
}

describe("resolveRemoteProviderId", () => {
  it("reads the host's own provider id for a saved tuple", () => {
    expect(
      resolveRemoteProviderId({
        entries: [remoteEntry(REMOTE_STUDIO, "Studio Mac", ["deepseek-v4"])],
        model: "deepseek-v4",
        sourceLabel: "Studio Mac",
      }),
    ).toBe(REMOTE_STUDIO);
  });

  it("accepts a lone candidate when the computer was renamed", () => {
    expect(
      resolveRemoteProviderId({
        entries: [remoteEntry(REMOTE_STUDIO, "Old name", ["deepseek-v4"])],
        model: "deepseek-v4",
        sourceLabel: "Studio Mac",
      }),
    ).toBe(REMOTE_STUDIO);
  });

  it("refuses to guess between two computers that share a model id", () => {
    expect(
      resolveRemoteProviderId({
        entries: [
          remoteEntry(REMOTE_STUDIO, "Studio Mac", ["gpt-5"]),
          remoteEntry(REMOTE_LAPTOP, "Laptop", ["gpt-5"]),
        ],
        model: "gpt-5",
        sourceLabel: "Studio Mac",
      }),
    ).toBe(REMOTE_STUDIO);
    expect(
      resolveRemoteProviderId({
        entries: [
          remoteEntry(REMOTE_STUDIO, "Studio Mac", ["gpt-5"]),
          remoteEntry(REMOTE_LAPTOP, "Studio Mac", ["gpt-5"]),
        ],
        model: "gpt-5",
        sourceLabel: "Studio Mac",
      }),
    ).toBeNull();
  });

  it("is null when the host publishes no provider for the model", () => {
    expect(
      resolveRemoteProviderId({ entries: [], model: "deepseek-v4", sourceLabel: "Studio Mac" }),
    ).toBeNull();
  });
});

describe("resolveRemoteAgent", () => {
  it("offers the source computer's models and the provider that can run them", () => {
    const resolution = resolveRemoteAgent(
      baseInput({
        selectedModelKey: JSON.stringify([STUDIO, "opencode", "deepseek-v4"]),
      }),
    );
    expect(resolution.computers).toHaveLength(2);
    expect(resolution.selectedComputer?.label).toBe("Studio Mac");
    expect(resolution.selectedModel?.label).toBe("DeepSeek V4");
    expect(resolution.selectedModel?.saved).toBe(true);
    expect(resolution.blocker).toBeNull();
    expect(resolution.providerId).toBe(REMOTE_STUDIO);
  });

  it("keeps an unsaved discovered model visible but not startable until it is saved", () => {
    const resolution = resolveRemoteAgent(
      baseInput({
        savedSelections: [{ sourceServerId: STUDIO, provider: "opencode", model: "deepseek-v4" }],
        hostEntries: [remoteEntry(REMOTE_STUDIO, "Studio Mac", ["deepseek-v4"])],
        selectedModelKey: JSON.stringify([STUDIO, "opencode", "qwen3-coder"]),
      }),
    );
    const model = resolution.selectedModel;
    expect(model?.saved).toBe(false);
    expect(model?.providerId).toBeNull();
    expect(resolution.blocker).toBe("model-not-saved");
    expect(resolution.providerId).toBeNull();
  });

  it("reports the first unmet requirement in the order the person meets them", () => {
    const model = JSON.stringify([STUDIO, "opencode", "deepseek-v4"]);
    expect(resolveRemoteAgent(baseInput({ hasTask: false })).blocker).toBe("no-task");
    expect(resolveRemoteAgent(baseInput({ hasTask: true })).blocker).toBe("no-model");
    expect(resolveRemoteAgent(baseInput({ selectedComputerId: null, hasTask: true })).blocker).toBe(
      "no-computer-chosen",
    );
    expect(
      resolveRemoteAgent(
        baseInput({
          selectedModelKey: JSON.stringify([STUDIO, "opencode", "qwen3-coder"]),
          hasTask: true,
        }),
      ).blocker,
    ).toBeNull();
    expect(resolveRemoteAgent(baseInput({ selectedModelKey: model, hasTask: false })).blocker).toBe(
      "no-task",
    );
  });

  it("distinguishes an older execution host from a disconnected one", () => {
    expect(resolveRemoteAgent(baseInput({ executionSupported: false })).blocker).toBe(
      "host-unsupported",
    );
    expect(resolveRemoteAgent(baseInput({ executionConnected: false })).blocker).toBe(
      "host-disconnected",
    );
  });

  it("separates offline, unsupported, denied and loading sources", () => {
    const resolution = resolveRemoteAgent(
      baseInput({
        connectionStatus: new Map([
          [EXECUTION, "online"],
          [STUDIO, "offline"],
          [LAPTOP, "online"],
        ]),
        sourceSupport: new Map([
          [EXECUTION, true],
          [STUDIO, true],
          [LAPTOP, false],
        ]),
        sources: [
          source(),
          source({
            id: LAPTOP,
            label: "Laptop",
            discovery: "unavailable",
            providers: [],
          }),
        ],
        selectedComputerId: null,
      }),
    );
    const byId = new Map(resolution.computers.map((computer) => [computer.serverId, computer]));
    expect(byId.get(STUDIO)?.status).toBe("offline");
    expect(byId.get(STUDIO)?.selectable).toBe(false);
    expect(byId.get(LAPTOP)?.status).toBe("unsupported");
    expect(byId.get(LAPTOP)?.selectable).toBe(false);
    expect(resolution.blocker).toBe("no-sharing");
  });

  it("reports a denied source separately from a loading catalog", () => {
    const denied = resolveRemoteAgent(
      baseInput({
        connectionStatus: new Map([
          [EXECUTION, "online"],
          [STUDIO, "online"],
        ]),
        hosts: [hosts[0], hosts[1]],
        sources: [source({ discovery: "unavailable" })],
        selectedComputerId: null,
      }),
    );
    expect(denied.computers[0].status).toBe("denied");
    expect(denied.blocker).toBe("no-sharing");

    const loading = resolveRemoteAgent(
      baseInput({ snapshotLoading: true, selectedComputerId: null }),
    );
    expect(loading.computers[0].status).toBe("loading");
  });

  it("separates having no other computer from none sharing models", () => {
    expect(
      resolveRemoteAgent(
        baseInput({
          hosts: [hosts[0]],
          sources: [],
          selectedComputerId: null,
        }),
      ).blocker,
    ).toBe("no-computer");
  });

  it("keeps a saved model offered when its catalog cannot be listed", () => {
    const resolution = resolveRemoteAgent(
      baseInput({
        sources: [source({ providers: [], discovery: "ready" })],
        hostEntries: [remoteEntry(REMOTE_STUDIO, "Studio Mac", ["deepseek-v4", "qwen3-coder"])],
        selectedModelKey: JSON.stringify([STUDIO, "opencode", "qwen3-coder"]),
      }),
    );
    expect(resolution.selectedModel?.label).toBe("qwen3-coder");
    expect(resolution.selectedModel?.providerId).toBe(REMOTE_STUDIO);
    expect(resolution.blocker).toBeNull();
  });

  it("never offers a model the host publishes without a live route", () => {
    const resolution = resolveRemoteAgent(
      baseInput({
        // The host published the provider before the route went away.
        hostEntries: [{ ...remoteEntry(REMOTE_STUDIO, "Studio Mac", []), status: "unavailable" }],
        selectedModelKey: JSON.stringify([STUDIO, "opencode", "deepseek-v4"]),
      }),
    );
    expect(resolution.selectedModel?.providerId).toBeNull();
    expect(resolution.blocker).toBe("model-not-saved");
  });
});
