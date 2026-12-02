import { describe, expect, it } from "vitest";
import { buildRemoteProviderGroups, remoteProviderGroupId } from "./provider-groups";
import { remoteModelRefKey, type SelectableRemoteModel } from "./selection";

function model(input: {
  sourceServerId: string;
  provider: string;
  model: string;
  modelLabel?: string;
}): SelectableRemoteModel {
  return {
    sourceServerId: input.sourceServerId,
    provider: input.provider,
    model: input.model,
    sourceServerLabel: input.sourceServerId === "mac" ? "Mac" : "PC",
    providerLabel: input.provider === "opencode" ? "OpenCode" : "Codex",
    modelLabel: input.modelLabel ?? input.model,
  };
}

describe("buildRemoteProviderGroups", () => {
  it("shares one endpoint heading while every row keeps its original selection reference", () => {
    const first = {
      ...model({ sourceServerId: "mac", provider: "local-a", model: "local/one" }),
      localEndpointKey: "endpoint",
    };
    const second = {
      ...model({ sourceServerId: "mac", provider: "local-b", model: "local/two" }),
      localEndpointKey: "endpoint",
    };
    const { providers, refsByProviderId } = buildRemoteProviderGroups([first, second]);
    expect(providers).toHaveLength(1);
    const rows = providers[0]?.modelSelection;
    if (rows?.kind !== "models") throw new Error("expected models");
    expect(rows.rows.map((row) => row.provider)).toEqual([
      remoteProviderGroupId("mac", "local-a"),
      remoteProviderGroupId("mac", "local-b"),
    ]);
    expect(refsByProviderId.get(rows.rows[1]!.provider)).toEqual({
      sourceServerId: "mac",
      provider: "local-b",
    });
  });
  it("groups models per computer and provider with namespaced ids", () => {
    const { providers } = buildRemoteProviderGroups([
      model({ sourceServerId: "mac", provider: "opencode", model: "gpt-5" }),
      model({ sourceServerId: "mac", provider: "opencode", model: "sonnet" }),
      model({ sourceServerId: "mac", provider: "codex", model: "o3" }),
      model({ sourceServerId: "pc", provider: "opencode", model: "gpt-5" }),
    ]);

    expect(providers.map((provider) => provider.id)).toEqual([
      remoteProviderGroupId("mac", "opencode"),
      remoteProviderGroupId("mac", "codex"),
      remoteProviderGroupId("pc", "opencode"),
    ]);
    expect(providers[0]?.label).toBe("OpenCode · Mac");
    expect(providers[2]?.label).toBe("OpenCode · PC");
    expect(providers[0]?.modelSelection.kind).toBe("models");
    if (providers[0]?.modelSelection.kind !== "models") throw new Error("expected models");
    expect(providers[0].modelSelection.rows.map((row) => row.modelId)).toEqual(["gpt-5", "sonnet"]);
  });

  it("reuses the selection ref key as the row identity and resolves it back", () => {
    const { providers, refsByProviderId } = buildRemoteProviderGroups([
      model({ sourceServerId: "mac", provider: "opencode", model: "gpt-5" }),
    ]);
    const provider = providers[0];
    if (!provider || provider.modelSelection.kind !== "models") throw new Error("expected models");
    const row = provider.modelSelection.rows[0];
    expect(row?.favoriteKey).toBe(
      remoteModelRefKey({ sourceServerId: "mac", provider: "opencode", model: "gpt-5" }),
    );
    expect(refsByProviderId.get(provider.id)).toEqual({
      sourceServerId: "mac",
      provider: "opencode",
    });
  });

  it("keeps the real provider glyph identity on namespaced groups and rows", () => {
    const { providers } = buildRemoteProviderGroups([
      model({ sourceServerId: "pc", provider: "codex", model: "o3" }),
    ]);
    const provider = providers[0];
    if (!provider || provider.modelSelection.kind !== "models") throw new Error("expected models");
    expect(provider.iconProvider).toBe("codex");
    expect(provider.iconServerId).toBe("pc");
    expect(provider.modelSelection.rows[0]?.iconProvider).toBe("codex");
    expect(provider.modelSelection.rows[0]?.iconServerId).toBe("pc");
  });
});
