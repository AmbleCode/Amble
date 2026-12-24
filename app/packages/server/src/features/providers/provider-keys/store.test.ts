import { describe, expect, it } from "vitest";
import type { MutableDaemonConfig, MutableDaemonConfigPatch } from "@amble/protocol/messages";
import { DirectProviderKeys } from "./store.js";
import { publicDaemonConfig } from "./config-projection.js";
import { ProviderOverridesSchema } from "@amble/protocol/provider-config";

function fixture() {
  let config = { providers: {} as Record<string, Record<string, unknown>> } as MutableDaemonConfig;
  const store = {
    get: () => config,
    patch: (patch: MutableDaemonConfigPatch) => {
      const providers = { ...config.providers };
      for (const id of patch.removeProviders ?? []) delete providers[id];
      for (const [id, profile] of Object.entries(patch.providers ?? {}))
        providers[id] = { ...providers[id], ...profile };
      config = { ...config, providers } as MutableDaemonConfig;
      return config;
    },
  };
  return { store, keys: new DirectProviderKeys(store) };
}

describe("DirectProviderKeys", () => {
  it.each(["save", "edit"] as const)(
    "%s replacement persists the credential and inactive state in one patch before a lost response",
    (operation) => {
      const { store, keys } = fixture();
      const entry = keys.execute({
        operation: "save",
        provider: "codex",
        name: "Work",
        apiKey: "old-secret",
      }).entries[0]!;
      store.patch({ providers: { [entry.id]: { enabled: true } } });
      const writes: MutableDaemonConfigPatch[] = [];
      const interrupted = new DirectProviderKeys({
        get: store.get,
        patch: (patch) => {
          writes.push(patch);
          store.patch(patch);
          throw new Error("response lost after persistence");
        },
      });
      expect(() =>
        interrupted.execute(
          operation === "save"
            ? { operation, provider: "codex", name: "Work", apiKey: "replacement" }
            : { operation, catalogVersion: 2, id: entry.id, name: "Work", apiKey: "replacement" },
        ),
      ).toThrow("response lost after persistence");
      expect(writes).toHaveLength(1);
      expect(writes[0]?.providers?.[entry.id]).toMatchObject({
        enabled: false,
        env: { OPENAI_API_KEY: "replacement" },
      });
      const resumed = new DirectProviderKeys(store);
      expect(resumed.list()).toMatchObject([{ id: entry.id, enabled: false }]);
      expect(store.get().providers[entry.id]).toMatchObject({
        enabled: false,
        env: { OPENAI_API_KEY: "replacement" },
      });
    },
  );

  it("a new save is inactive at persistence even if the response never reaches the client", () => {
    const { store } = fixture();
    const writes: MutableDaemonConfigPatch[] = [];
    const interrupted = new DirectProviderKeys({
      get: store.get,
      patch: (patch) => {
        writes.push(patch);
        store.patch(patch);
        throw new Error("process interrupted after persistence");
      },
    });
    expect(() =>
      interrupted.execute({ operation: "save", provider: "codex", name: "New", apiKey: "secret" }),
    ).toThrow("process interrupted after persistence");
    expect(writes).toHaveLength(1);
    const [entry] = new DirectProviderKeys(store).list();
    expect(entry).toMatchObject({ name: "New", enabled: false });
    expect(writes[0]?.providers?.[entry!.id]).toMatchObject({
      enabled: false,
      env: { OPENAI_API_KEY: "secret" },
    });
  });

  it.each([true, false])("rename-only preserves enabled:%s and the existing secret", (enabled) => {
    const { store, keys } = fixture();
    const entry = keys.execute({
      operation: "save",
      catalogVersion: 2,
      provider: "openrouter",
      name: "Work",
      apiKey: "preserved-secret",
    }).entries[0]!;
    store.patch({ providers: { [entry.id]: { enabled } } });
    const result = keys.execute({
      operation: "edit",
      catalogVersion: 2,
      id: entry.id,
      name: "New",
    });
    expect(result.entries).toMatchObject([{ id: entry.id, name: "New", enabled }]);
    expect(store.get().providers[entry.id]).toMatchObject({
      enabled,
      env: { OPENROUTER_API_KEY: "preserved-secret" },
    });
    expect(JSON.stringify(result)).not.toContain("preserved-secret");
  });

  it("lists a saved key that lost its public marker and keeps its exact source", () => {
    const { store, keys } = fixture();
    store.patch({
      providers: {
        "direct-key-legacy-go": {
          extends: "opencode",
          label: "Legacy go key",
          enabled: true,
          params: {},
          env: {
            OPENCODE_API_KEY: "go-private",
            AMBLE_DIRECT_OPENCODE_PROVIDER: "opencode-go",
            AMBLE_DIRECT_OPENCODE_KEY_ENV: "OPENCODE_API_KEY",
          },
        },
        "direct-key-legacy-no-credential": {
          extends: "opencode",
          label: "Empty",
          enabled: true,
          params: {},
          env: { AMBLE_DIRECT_OPENCODE_PROVIDER: "opencode-go" },
        },
        "copied-profile-id": {
          extends: "opencode",
          label: "SecondAccount",
          enabled: true,
          params: {},
          env: {
            OPENCODE_API_KEY: "copied-private",
            AMBLE_DIRECT_OPENCODE_PROVIDER: "opencode-go",
            AMBLE_DIRECT_OPENCODE_KEY_ENV: "OPENCODE_API_KEY",
          },
        },
        "hand-written-opencode": {
          extends: "opencode",
          label: "Hand written",
          enabled: true,
          env: { OPENCODE_API_KEY: "not-a-saved-key" },
        },
      },
    });
    const entries = keys.execute({ operation: "list", catalogVersion: 2 }).entries;
    expect(entries).toEqual([
      {
        id: "direct-key-legacy-go",
        provider: "opencode-go",
        name: "Legacy go key",
        enabled: true,
      },
      {
        id: "copied-profile-id",
        provider: "opencode-go",
        name: "SecondAccount",
        enabled: true,
      },
    ]);
    expect(JSON.stringify(entries)).not.toContain("private");
  });

  it("edits and removes a saved key that lost its public marker", () => {
    const { store, keys } = fixture();
    store.patch({
      providers: {
        "direct-key-legacy": {
          extends: "codex",
          label: "Old",
          enabled: true,
          params: {},
          env: { OPENAI_API_KEY: "old-private" },
        },
      },
    });
    expect(
      keys.execute({ operation: "edit", catalogVersion: 2, id: "direct-key-legacy", name: "New" })
        .entries,
    ).toMatchObject([{ id: "direct-key-legacy", provider: "codex", name: "New" }]);
    expect(
      (store.get().providers["direct-key-legacy"] as { env: Record<string, string> }).env
        .OPENAI_API_KEY,
    ).toBe("old-private");
    expect(store.get().providers["direct-key-legacy"]).toMatchObject({
      params: { ambleDirectKey: true, ambleDirectKeyProvider: "codex" },
    });
    expect(
      keys.execute({ operation: "remove", catalogVersion: 2, id: "direct-key-legacy" }).entries,
    ).toEqual([]);
    expect(store.get().providers["direct-key-legacy"]).toBeUndefined();
  });

  it("saves named native keys without returning secrets or requiring a gateway", () => {
    const { store, keys } = fixture();
    const first = keys.execute({
      operation: "save",
      provider: "codex",
      name: "Work",
      apiKey: "private-key",
    });
    expect(first.entries).toMatchObject([{ provider: "codex", name: "Work" }]);
    expect(JSON.stringify(first)).not.toContain("private-key");
    expect(JSON.stringify(publicDaemonConfig(store.get()))).not.toContain("private-key");
    const saved = store.get().providers[first.entries[0]!.id] as { env: Record<string, string> };
    expect(saved.env.OPENAI_API_KEY).toBe("private-key");
    expect(ProviderOverridesSchema.safeParse(store.get().providers).success).toBe(true);
    keys.execute({ operation: "save", provider: "codex", name: "work", apiKey: "replacement" });
    expect(keys.list()).toHaveLength(1);
    expect(Object.keys(store.get().providers)).toHaveLength(1);
  });

  it("removes only profiles owned by this feature", () => {
    const { store, keys } = fixture();
    const [entry] = keys.execute({
      operation: "save",
      provider: "claude",
      name: "Personal",
      apiKey: "secret",
    }).entries;
    expect(keys.execute({ operation: "remove", id: "claude" }).diagnostic).toBeTruthy();
    expect(keys.execute({ operation: "remove", id: entry!.id }).entries).toEqual([]);
    expect(store.get().providers[entry!.id]).toBeUndefined();
  });

  it("edits a name without reading or changing the key, and replaces only when supplied", () => {
    const { store, keys } = fixture();
    const first = keys.execute({
      operation: "save",
      catalogVersion: 2,
      provider: "openrouter",
      name: "Work",
      apiKey: "secret-one",
    }).entries[0]!;
    const renamed = keys.execute({
      operation: "edit",
      catalogVersion: 2,
      id: first.id,
      name: "Personal",
    });
    expect(renamed.entries).toMatchObject([
      { id: first.id, provider: "openrouter", name: "Personal" },
    ]);
    expect(JSON.stringify(renamed)).not.toContain("secret-one");
    expect(
      (store.get().providers[first.id] as { env: Record<string, string> }).env.OPENROUTER_API_KEY,
    ).toBe("secret-one");
    keys.execute({
      operation: "edit",
      catalogVersion: 2,
      id: first.id,
      name: "Personal",
      apiKey: "secret-two",
    });
    expect(
      (store.get().providers[first.id] as { env: Record<string, string> }).env.OPENROUTER_API_KEY,
    ).toBe("secret-two");
    const second = keys.execute({
      operation: "save",
      catalogVersion: 2,
      provider: "openrouter",
      name: "Work",
      apiKey: "secret-three",
    }).entries;
    expect(second).toHaveLength(2);
    expect(second.find((entry) => entry.id === first.id)?.name).toBe("Personal");
    keys.execute({
      operation: "save",
      catalogVersion: 2,
      provider: "openrouter",
      name: "work",
      apiKey: "secret-four",
    });
    expect(keys.list()).toHaveLength(2);
    expect(
      keys.execute({ operation: "edit", catalogVersion: 2, id: first.id, name: "Work" }).diagnostic,
    ).toMatch(/already exists/);
  });

  it("creates a Pi profile scoped to its model provider and an OpenCode profile with its native key", () => {
    const { store, keys } = fixture();
    const pi = keys.execute({
      operation: "save",
      catalogVersion: 2,
      provider: "groq",
      name: "Work",
      apiKey: "groq-private",
    }).entries[0]!;
    const zen = keys
      .execute({
        operation: "save",
        catalogVersion: 2,
        provider: "opencode-zen",
        name: "Work",
        apiKey: "zen-private",
      })
      .entries.find((entry) => entry.provider === "opencode-zen")!;
    expect(store.get().providers[pi.id]).toMatchObject({
      extends: "pi",
      params: { ambleDirectModelProvider: "groq" },
      env: { GROQ_API_KEY: "groq-private", AMBLE_DIRECT_PI_PROVIDER: "groq" },
    });
    expect(store.get().providers[zen.id]).toMatchObject({
      extends: "opencode",
      params: { ambleDirectModelProvider: "opencode" },
      env: {
        OPENCODE_API_KEY: "zen-private",
        AMBLE_DIRECT_OPENCODE_PROVIDER: "opencode",
        AMBLE_DIRECT_OPENCODE_KEY_ENV: "OPENCODE_API_KEY",
      },
    });
    const groqOpenCode = keys
      .execute({
        operation: "save",
        catalogVersion: 2,
        provider: "opencode-provider-groq",
        name: "Groq via OpenCode",
        apiKey: "groq-opencode-private",
      })
      .entries.find((entry) => entry.provider === "opencode-provider-groq")!;
    expect(store.get().providers[groqOpenCode.id]).toMatchObject({
      extends: "opencode",
      env: {
        GROQ_API_KEY: "groq-opencode-private",
        AMBLE_DIRECT_OPENCODE_PROVIDER: "groq",
        AMBLE_DIRECT_OPENCODE_KEY_ENV: "GROQ_API_KEY",
      },
    });
    expect(JSON.stringify(keys.execute({ operation: "list", catalogVersion: 2 }))).not.toContain(
      "private",
    );
    expect(keys.execute({ operation: "list" }).entries).toEqual([]);
    const legacy = keys.execute({
      operation: "save",
      provider: "codex",
      name: "Old client",
      apiKey: "old-secret",
    });
    expect(legacy.entries.map((entry) => entry.provider)).toEqual(["codex"]);
    expect(legacy.sources).toBeUndefined();
    expect(keys.execute({ operation: "remove", id: pi.id }).diagnostic).toMatch(
      /no longer available/,
    );
    expect(JSON.stringify(publicDaemonConfig(store.get()))).not.toContain("private");
  });
});
