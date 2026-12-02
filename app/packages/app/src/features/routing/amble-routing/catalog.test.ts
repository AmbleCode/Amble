import { describe, expect, it } from "vitest";
import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import { buildRoutingCatalog } from "./catalog";

function provider(overrides: Partial<ProviderSnapshotEntry>): ProviderSnapshotEntry {
  return {
    provider: "p",
    status: "ready",
    enabled: true,
    models: [],
    modes: [],
    ...overrides,
  } as ProviderSnapshotEntry;
}

describe("buildRoutingCatalog modeless", () => {
  it("marks a ready provider that lists no permission modes", () => {
    const [option] = buildRoutingCatalog([provider({ provider: "pi" })]);
    expect(option?.modeless).toBe(true);
  });

  it("does not mark a provider that is still loading, since it has not reported modes yet", () => {
    const [option] = buildRoutingCatalog([provider({ provider: "pi", status: "loading" })]);
    expect(option?.modeless).toBeUndefined();
  });

  it("does not mark a provider that lists modes", () => {
    const [option] = buildRoutingCatalog([
      provider({ provider: "claude", modes: [{ id: "default", label: "Default" }] }),
    ]);
    expect(option?.modeless).toBeUndefined();
  });
});
