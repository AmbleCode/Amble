import { describe, expect, it } from "vitest";
import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import {
  buildSelectableProviderSelectorProviders,
  getProviderModelRows,
} from "@/provider-selection/provider-selection";

const MODEL = { provider: "amble-routing", id: "amble-routing", label: "Amble Routing" };

function entry(overrides: Partial<ProviderSnapshotEntry>): ProviderSnapshotEntry {
  return {
    provider: "amble-routing",
    label: "Amble Routing",
    enabled: true,
    status: "ready",
    models: [MODEL],
    ...overrides,
  };
}

describe("Amble Routing in the provider picker", () => {
  it("lists a ready Amble Routing with its one model and no modes", () => {
    const [provider] = buildSelectableProviderSelectorProviders([entry({})], {
      isConnected: true,
      selectedProvider: "amble-routing",
    });
    expect(provider?.id).toBe("amble-routing");
    expect(provider?.label).toBe("Amble Routing");
    expect(provider && getProviderModelRows(provider)).toHaveLength(1);
    expect(provider?.reportedState).toBeUndefined();
  });

  it.each([
    "The routing list is empty.",
    "Every entry is turned off.",
    "Every entry is cooling down until 3:40 PM.",
  ])("lists an unavailable Amble Routing with the host's reason: %s", (reason) => {
    const [provider] = buildSelectableProviderSelectorProviders(
      [entry({ status: "unavailable", error: reason })],
      { isConnected: true, selectedProvider: "amble-routing" },
    );
    expect(provider?.id).toBe("amble-routing");
    // The one model is not offered while the host says it cannot run.
    expect(provider && getProviderModelRows(provider)).toEqual([]);
    expect(provider?.modelSelection).toEqual({ kind: "error", message: reason });
    expect(provider?.reportedState).toBe("unavailable");
  });

  it("falls back to a generic reason when the host gives none", () => {
    const [provider] = buildSelectableProviderSelectorProviders(
      [entry({ status: "unavailable" })],
      { isConnected: true, selectedProvider: "amble-routing" },
    );
    expect(provider?.modelSelection.kind).toBe("error");
    expect(
      provider?.modelSelection.kind === "error" && provider.modelSelection.message,
    ).toBeTruthy();
  });

  it("keeps an unavailable Amble Routing beside a ready provider", () => {
    const providers = buildSelectableProviderSelectorProviders(
      [
        entry({
          provider: "codex",
          label: "Codex",
          models: [{ provider: "codex", id: "gpt", label: "GPT" }],
        }),
        entry({ status: "unavailable", error: "The routing list is empty." }),
      ],
      { isConnected: true, selectedProvider: "amble-routing" },
    );
    expect(providers.map((provider) => provider.id)).toEqual(["codex", "amble-routing"]);
  });

  it("does not change how another unavailable provider lists its models", () => {
    const other = entry({
      provider: "codex",
      label: "Codex",
      status: "unavailable",
      models: [{ provider: "codex", id: "m", label: "M" }],
    });
    const [provider] = buildSelectableProviderSelectorProviders([other], {
      isConnected: true,
      selectedProvider: "codex",
    });
    expect(provider?.modelSelection.kind).toBe("models");
  });
});
