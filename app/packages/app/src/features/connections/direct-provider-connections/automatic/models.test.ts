import { nativeAccountGroupLabel } from "@getpaseo/protocol/native-cli-accounts";
import { describe, expect, it } from "vitest";
import type { ProviderSelectorProvider } from "@/provider-selection/provider-selection";
import { buildAutomaticKeyProviders, isManagedSignInAccount } from "./models";
import { prepareAutomaticConnections } from "./connections";

describe("managed sign-in detection", () => {
  it("separates a Amble-created account copy from a CLI's own logged-in provider", () => {
    expect(isManagedSignInAccount({ id: "cli-account-1234" })).toBe(true);
    expect(isManagedSignInAccount({ id: "codex" })).toBe(false);
    expect(isManagedSignInAccount({ id: "codex-personal" })).toBe(false);
  });
});

function key(id: string, models: string[], source?: string): ProviderSelectorProvider {
  return {
    id,
    label: id,
    directKeySource: source,
    modelSelection: {
      kind: "models",
      rows: models.map((modelId) => ({
        provider: id,
        providerLabel: id,
        favoriteKey: `${id}:${modelId}`,
        modelId,
        modelLabel: modelId,
      })),
    },
  };
}

describe("automatic shared model catalog", () => {
  it("includes compatible API keys as add choices while preserving legacy membership and shared models", () => {
    const account = {
      ...key("work", ["shared", "native-only"]),
      cliAccountSource: "codex" as const,
      cliAccountKey: "home",
    };
    const api = key("api", ["shared", "api-only"], "codex");
    const foreign = key("foreign", ["shared"], "claude");
    const saved = { "cli:codex": ["work"] };
    const prepared = prepareAutomaticConnections([account, api, foreign], saved, "work");
    expect(prepared.selection?.["connections:codex"]).toEqual(["work"]);
    const [automatic] = buildAutomaticKeyProviders(
      prepared.providers,
      [],
      "Auto",
      "Auto",
      prepared.selection,
    );
    expect(automatic.id).toBe("automatic-key-source:connections:codex");
    expect(automatic.modelSelection).toMatchObject({
      rows: [{ modelId: "shared" }, { modelId: "native-only" }],
    });
    const combined = prepareAutomaticConnections(
      [account, api, foreign],
      { "connections:codex": ["work", "api"] },
      "api",
    );
    expect(
      buildAutomaticKeyProviders(combined.providers, [], "Auto", "Auto", combined.selection)[0]
        .modelSelection,
    ).toMatchObject({ rows: [{ modelId: "shared" }] });
    expect(prepareAutomaticConnections([account], undefined, "work").selection).not.toHaveProperty(
      "connections:codex",
    );
    expect(prepareAutomaticConnections([account, api], null, "work").selection).toBeNull();
  });
  it("projects only selected accounts and keeps empty pools available for adding accounts", () => {
    const providers = [key("a", ["shared", "extra"], "codex"), key("b", ["shared"], "codex")];
    const [single] = buildAutomaticKeyProviders(providers, [], "Auto", "Auto", { codex: ["a"] });
    expect(single.modelSelection).toMatchObject({
      rows: [{ modelId: "shared" }, { modelId: "extra" }],
    });
    const [empty] = buildAutomaticKeyProviders(providers, [], "Auto", "Auto", { codex: [] });
    expect(empty.modelSelection).toEqual({ kind: "models", rows: [] });
    const [stale] = buildAutomaticKeyProviders(providers, [], "Auto", "Auto", {
      codex: ["deleted"],
    });
    expect(stale.modelSelection).toEqual({ kind: "models", rows: [] });
  });
  it.each([
    { provider: "copilot" as const, service: undefined, label: "Copilot" },
    { provider: "omp" as const, service: "anthropic", label: "Oh My Pi · anthropic" },
    { provider: "opencode" as const, service: "openai", label: "OpenCode · openai" },
  ])(
    "labels $provider native pools and preserves their CLI icon",
    ({ provider, service, label }) => {
      const account = (id: string) => ({
        ...key(id, ["shared"]),
        cliAccountSource: provider,
        cliAccountService: service,
        cliAccountKey: id,
      });
      const [automatic] = buildAutomaticKeyProviders(
        [account("work"), account("personal")],
        [],
        "Automatic keys",
        "Automatic accounts",
      );
      expect(automatic).toMatchObject({
        label: `${label} · Automatic accounts`,
        iconProvider: provider,
        modelSelection: { rows: [{ modelId: "shared" }] },
      });
      if (service)
        expect(
          buildAutomaticKeyProviders(
            [account("work"), { ...account("personal"), cliAccountService: "different" }],
            [],
            "Automatic",
          ),
        ).toEqual([]);
    },
  );
  it.each(["codex", "claude", "gemini"] as const)(
    "keeps %s accounts in their own shared-model pool and deduplicates homes after ordering",
    (provider) => {
      const account = (id: string, home: string, models: string[]) => ({
        ...key(id, models),
        cliAccountSource: provider,
        cliAccountKey: home,
      });
      const providers = [
        account("codex", "home-a", ["shared", "a-only"]),
        account("alias", "home-a", ["shared", "a-only"]),
        account("personal", "home-b", ["shared", "b-only"]),
        key("api-one", ["api"], "codex"),
        key("api-two", ["api"], "codex"),
      ];
      const result = buildAutomaticKeyProviders(
        providers,
        ["alias", "personal"],
        "Automatic keys",
        "Automatic accounts",
      );
      expect(result).toHaveLength(2);
      expect(result[0]).toMatchObject({
        id: `automatic-key-source:cli:${provider}`,
        label: `${nativeAccountGroupLabel(`cli:${provider}`).replace(/ accounts$/, "")} · Automatic accounts`,
        iconProvider: provider,
        modelSelection: { rows: [{ modelId: "shared" }] },
      });
      expect(result[1]).toMatchObject({
        id: "automatic-key-source:codex",
        modelSelection: { rows: [{ modelId: "api" }] },
      });
      expect(buildAutomaticKeyProviders(providers.slice(0, 2), [], "Automatic")).toEqual([]);
    },
  );
  it("intersects same-source keys, excludes CLI and single-key sources, and namespaces selections", () => {
    const providers = [
      key("codex", ["cli-only"]),
      key("main", ["shared", "main-only", ""], "codex"),
      key("backup", ["shared", "backup-only"], "codex"),
      key("google", ["other"], "google"),
    ];
    const [automatic] = buildAutomaticKeyProviders(
      providers,
      ["backup", "main"],
      "Automatic key switching",
    );
    expect(automatic.id).toBe("automatic-key-source:codex");
    expect(automatic.label).toBe("Codex · Automatic key switching");
    expect(automatic.modelSelection).toMatchObject({
      kind: "models",
      rows: [{ provider: automatic.id, modelId: "shared", favoriteKey: `${automatic.id}:shared` }],
    });
    expect(
      automatic.modelSelection.kind === "models" && automatic.modelSelection.rows,
    ).toHaveLength(1);
    expect(buildAutomaticKeyProviders([providers[1]], [], "Automatic")).toEqual([]);
  });
  it("keeps loading, failed and empty shared catalogs truthful", () => {
    const main = key("main", ["one"], "codex");
    const backup = key("backup", ["two"], "codex");
    expect(buildAutomaticKeyProviders([main, backup], [], "Automatic")[0].modelSelection).toEqual({
      kind: "models",
      rows: [],
    });
    backup.modelSelection = { kind: "loading" };
    expect(buildAutomaticKeyProviders([main, backup], [], "Automatic")[0].modelSelection).toEqual({
      kind: "loading",
    });
    backup.modelSelection = { kind: "error", message: "Models unavailable" };
    expect(buildAutomaticKeyProviders([main, backup], [], "Automatic")[0].modelSelection).toEqual({
      kind: "error",
      message: "backup: Models unavailable",
    });
  });
});
