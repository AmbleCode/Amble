import { expect, test } from "vitest";
import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import { buildSelectableProviderSelectorProviders } from "@/provider-selection/provider-selection";
import {
  buildRemoteProviderGroups,
  remoteProviderGroupId,
} from "@/features/models/remote-models/provider-groups";
import {
  guidedAiDefaultModel,
  guidedAiSelectionReady,
  guidedAiSetupChoices,
  guidedModelSelectionReady,
} from "./guided-model";

const ready: ProviderSnapshotEntry = {
  provider: "codex",
  enabled: true,
  status: "ready",
  models: [
    { provider: "codex", id: "first", label: "First" },
    { provider: "codex", id: "default", label: "Default", isDefault: true, aliases: ["saved"] },
    { provider: "codex", id: "hidden", label: "Hidden", isSelectable: false },
  ],
};

test("saved selection must still be runnable; readiness does not enable or replace it", () => {
  expect(guidedAiSelectionReady(ready, "saved")).toBe(true);
  expect(guidedAiSelectionReady(ready, "hidden")).toBe(false);
  expect(guidedAiSelectionReady(ready, "removed")).toBe(false);
  for (const entry of [
    { ...ready, enabled: false },
    { ...ready, status: "error" as const },
    { ...ready, notInstalled: true },
    { ...ready, models: [] },
  ]) {
    expect(guidedAiSelectionReady(entry, "")).toBe(false);
    expect(guidedAiDefaultModel(entry)).toBeNull();
  }
  expect(guidedAiDefaultModel(ready)).toBe("default");
});

test("the focused chooser retains configured accounts and restricts setup to the managing owner", () => {
  const unconfigured = {
    ...ready,
    provider: "claude",
    status: "unavailable" as const,
    notInstalled: true,
  };
  const account = { ...ready, provider: "account-1", cliAccountSource: "codex" as const };
  const entries = [
    ready,
    unconfigured,
    account,
    { ...ready, provider: "disabled", enabled: false },
    { ...ready, provider: "paid", managed: true },
  ];
  expect(guidedAiSetupChoices(entries, true).map((entry) => entry.provider)).toEqual([
    "codex",
    "claude",
    "account-1",
  ]);
  expect(guidedAiSetupChoices(entries, false).map((entry) => entry.provider)).toEqual([
    "codex",
    "account-1",
  ]);
  expect(entries[3]!.enabled).toBe(false);
});

test("a managed entry has no entitlement shortcut now that hosted Amble AI is removed (ADR-0148)", () => {
  // Readiness needs a selectable model like any provider; `managed: true` no longer implies ready.
  expect(guidedAiSelectionReady({ ...ready, managed: true, models: [] }, "")).toBe(false);
  expect(guidedAiSelectionReady({ ...ready, managed: true }, "")).toBe(true);
  expect(guidedAiSelectionReady({ ...ready, managed: true, enabled: false }, "")).toBe(false);
  expect(guidedAiSelectionReady(undefined, "")).toBe(false);
});

test("a ready grouped model source does not send a working automatic account back through setup", () => {
  const grouped = {
    id: "automatic-codex",
    label: "Codex",
    modelSelection: {
      kind: "models" as const,
      rows: [
        {
          favoriteKey: "automatic-codex:model",
          provider: "automatic-codex",
          providerLabel: "Codex",
          modelId: "model",
          modelLabel: "Model",
        },
      ],
    },
  };
  expect(guidedModelSelectionReady([grouped], "automatic-codex", "model")).toBe(true);
  expect(guidedModelSelectionReady([grouped], "automatic-codex", "removed")).toBe(false);
  expect(
    guidedModelSelectionReady(
      [{ ...grouped, modelSelection: { kind: "loading" } }],
      "automatic-codex",
      "model",
    ),
  ).toBe(false);
  expect(
    guidedModelSelectionReady(
      [{ ...grouped, modelSelection: { kind: "error", message: "Unavailable" } }],
      "automatic-codex",
      "model",
    ),
  ).toBe(false);
});

function localEntry(
  provider: string,
  modelIds: string[],
  status: ProviderSnapshotEntry["status"] = "ready",
): ProviderSnapshotEntry {
  return {
    provider,
    enabled: true,
    status,
    localEndpointKey: "shared-endpoint",
    models: modelIds.map((id) => ({ provider, id, label: id })),
  };
}

test("an unavailable local profile cannot borrow a ready sibling's default or shared model", () => {
  const providers = buildSelectableProviderSelectorProviders(
    [localEntry("local-a", [], "unavailable"), localEntry("local-b", ["shared-model"])],
    { selectedProvider: null },
  );
  expect(providers).toHaveLength(1);
  for (const modelId of ["", "shared-model"]) {
    expect(guidedModelSelectionReady(providers, "local-a", modelId)).toBe(false);
    expect(guidedModelSelectionReady(providers, "local-b", modelId)).toBe(true);
  }
});

test("grouped models keep each profile's own identity when IDs overlap or one model disappears", () => {
  const entries = [
    localEntry("local-a", ["shared-model", "a-only"]),
    localEntry("local-b", ["shared-model", "b-only"]),
  ];
  const providers = buildSelectableProviderSelectorProviders(entries, {
    selectedProvider: null,
  });
  expect(providers).toHaveLength(1);
  expect(guidedModelSelectionReady(providers, "local-a", "shared-model")).toBe(true);
  expect(guidedModelSelectionReady(providers, "local-b", "shared-model")).toBe(true);
  expect(guidedModelSelectionReady(providers, "local-a", "b-only")).toBe(false);
  expect(guidedModelSelectionReady(providers, "local-b", "a-only")).toBe(false);

  const refreshed = buildSelectableProviderSelectorProviders(
    [localEntry("local-a", ["a-only"]), entries[1]!],
    { selectedProvider: null },
  );
  expect(guidedModelSelectionReady(refreshed, "local-a", "shared-model")).toBe(false);
  expect(guidedModelSelectionReady(refreshed, "local-b", "shared-model")).toBe(true);
  expect(guidedModelSelectionReady(refreshed, "local-a", "")).toBe(true);
});

test("the real model owner retains automatic accounts and managed host-resolved selections", () => {
  const providers = buildSelectableProviderSelectorProviders(
    [
      {
        ...ready,
        provider: "automatic-codex",
        cliAccountSource: "codex",
        models: [{ provider: "automatic-codex", id: "automatic-model", label: "Automatic" }],
      },
      {
        ...ready,
        provider: "amble-ai",
        managed: true,
        models: [{ provider: "amble-ai", id: "host-resolved-model", label: "Amble AI" }],
      },
    ],
    { selectedProvider: null },
  );
  expect(guidedModelSelectionReady(providers, "automatic-codex", "automatic-model")).toBe(true);
  expect(guidedModelSelectionReady(providers, "automatic-codex", "")).toBe(true);
  expect(guidedModelSelectionReady(providers, "codex", "automatic-model")).toBe(false);
  expect(guidedModelSelectionReady(providers, "amble-ai", "host-resolved-model")).toBe(true);
});

test("remote groups qualify the exact computer/profile while retaining ready grouped rows", () => {
  const remote = (sourceServerId: string, provider: string, model: string) => ({
    sourceServerId,
    sourceServerLabel: sourceServerId,
    provider,
    providerLabel: provider,
    model,
    modelLabel: model,
    localEndpointKey: "shared-endpoint",
  });
  const { providers } = buildRemoteProviderGroups([
    remote("mac", "local-a", "a-only"),
    remote("mac", "local-b", "shared-model"),
    remote("pc", "local-a", "shared-model"),
  ]);
  expect(providers).toHaveLength(2);
  expect(guidedModelSelectionReady(providers, remoteProviderGroupId("mac", "local-a"), "")).toBe(
    true,
  );
  expect(
    guidedModelSelectionReady(providers, remoteProviderGroupId("mac", "local-a"), "shared-model"),
  ).toBe(false);
  for (const [computer, provider] of [
    ["mac", "local-b"],
    ["pc", "local-a"],
  ] as const) {
    expect(
      guidedModelSelectionReady(
        providers,
        remoteProviderGroupId(computer, provider),
        "shared-model",
      ),
    ).toBe(true);
  }
});
