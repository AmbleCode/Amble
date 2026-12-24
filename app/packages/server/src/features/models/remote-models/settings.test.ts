import { describe, expect, it, vi } from "vitest";
import { PersistedConfigSchema } from "../../../server/persisted-config.js";
import { remoteProviderId, saveRemoteSelections } from "./settings.js";
import type { ProviderOverride } from "@amble/protocol/provider-config";

const ref = { sourceServerId: "desktop", provider: "claude", model: "claude-opus-5-5" };
const managedId = remoteProviderId(ref.sourceServerId);
const nativeId = `${managedId}-opencode`;
const legacy: ProviderOverride = {
  extends: "remote",
  label: "Desktop PC · OpenCode",
  remoteModels: [ref],
  ambleTools: { enabled: false },
  params: { ambleRemoteExecutor: "opencode" },
};

describe("native borrowed-model tool policy", () => {
  it("repairs the old generated disable and preserves a later explicit disable", () => {
    const config = PersistedConfigSchema.parse({ agents: { providers: { [nativeId]: legacy } } });
    const repaired = config.agents!.providers![nativeId]!;
    expect(repaired.ambleTools).toEqual({ enabled: true });
    expect(repaired.params).toMatchObject({ ambleRemoteToolsPolicyVersion: 1 });
    const disabled = { ...repaired, ambleTools: { enabled: false } };
    expect(
      PersistedConfigSchema.parse({ agents: { providers: { [nativeId]: disabled } } }).agents!
        .providers![nativeId]!.ambleTools,
    ).toEqual({ enabled: false });
  });

  it("preserves customized denials and a versioned managed disable", () => {
    const customized = {
      ...legacy,
      ambleTools: { enabled: false, disabledTools: ["create_agents"] },
    };
    const providers = PersistedConfigSchema.parse({
      agents: {
        providers: {
          [nativeId]: customized,
          [managedId]: {
            extends: "remote",
            label: "Desktop PC",
            remoteModels: [ref],
            ambleTools: { enabled: false },
            params: { ambleRemoteToolsPolicyVersion: 1 },
          },
          "custom-remote": legacy,
        },
      },
    }).agents!.providers!;
    expect(providers[nativeId]!.ambleTools).toEqual(customized.ambleTools);
    expect(providers[managedId]!.ambleTools).toEqual({ enabled: false });
    expect(providers["custom-remote"]!.ambleTools).toEqual({ enabled: false });
  });

  it("saves native defaults with tools enabled and retains explicit policies on resave", () => {
    let providers: Record<string, ProviderOverride> = {};
    const patch = vi.fn((input) => {
      providers = { ...providers, ...input.providers };
    });
    const store = { get: () => ({ providers }), patch };
    saveRemoteSelections(store as never, [ref], { desktop: "Desktop PC" });
    expect(providers[nativeId]!.ambleTools).toEqual({ enabled: true });
    expect(providers[nativeId]!.params).toMatchObject({ ambleRemoteToolsPolicyVersion: 1 });
    expect(providers[managedId]!.ambleTools).toEqual({ enabled: true });
    providers[nativeId]!.ambleTools = { enabled: false, disabledTools: ["create_agent"] };
    saveRemoteSelections(store as never, [ref]);
    expect(providers[nativeId]!.ambleTools).toEqual({
      enabled: false,
      disabledTools: ["create_agent"],
    });
  });

  it("repairs the legacy managed default once without losing later choices", () => {
    const managed = { ...legacy, label: "Desktop PC", params: undefined };
    const config = PersistedConfigSchema.parse({ agents: { providers: { [managedId]: managed } } });
    const repaired = config.agents!.providers![managedId]!;
    expect(repaired.ambleTools).toEqual({ enabled: true });
    expect(repaired.params).toEqual({ ambleRemoteToolsPolicyVersion: 1 });
    let providers: Record<string, ProviderOverride> = {
      [managedId]: { ...repaired, ambleTools: { enabled: false, disabledTools: ["create_agent"] } },
    };
    const store = {
      get: () => ({ providers }),
      patch: (input: { providers: Record<string, ProviderOverride> }) => {
        providers = input.providers;
      },
    };
    saveRemoteSelections(store as never, [ref]);
    expect(providers[managedId]!.ambleTools).toEqual({
      enabled: false,
      disabledTools: ["create_agent"],
    });
    expect(
      PersistedConfigSchema.parse({ agents: { providers } }).agents!.providers![managedId]!
        .ambleTools,
    ).toEqual({ enabled: false, disabledTools: ["create_agent"] });
  });

  it("leaves custom managed policies and nongenerated profiles intact", () => {
    for (const overrides of [
      { ambleTools: { enabled: false, disabledTools: ["create_agents"] } },
      { params: { custom: true } },
      { params: { ambleRemoteToolsPolicyVersion: 1 } },
    ]) {
      const managed = { ...legacy, params: undefined, ...overrides };
      const providers = PersistedConfigSchema.parse({
        agents: { providers: { [managedId]: managed, custom: managed } },
      }).agents!.providers!;
      expect(providers[managedId]!.ambleTools).toEqual(managed.ambleTools);
      expect(providers.custom!.ambleTools).toEqual(managed.ambleTools);
    }
  });
});
