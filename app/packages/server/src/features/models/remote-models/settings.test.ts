import { describe, expect, it, vi } from "vitest";
import { PersistedConfigSchema } from "../../../server/persisted-config.js";
import { remoteProviderId, saveRemoteSelections } from "./settings.js";
import type { ProviderOverride } from "@getpaseo/protocol/provider-config";

const ref = { sourceServerId: "desktop", provider: "claude", model: "claude-opus-5-5" };
const managedId = remoteProviderId(ref.sourceServerId);
const nativeId = `${managedId}-opencode`;
const legacy: ProviderOverride = {
  extends: "remote",
  label: "Desktop PC · OpenCode",
  remoteModels: [ref],
  paseoTools: { enabled: false },
  params: { ambleRemoteExecutor: "opencode" },
};

describe("native borrowed-model tool policy", () => {
  it("repairs the old generated disable and preserves a later explicit disable", () => {
    const config = PersistedConfigSchema.parse({ agents: { providers: { [nativeId]: legacy } } });
    const repaired = config.agents!.providers![nativeId]!;
    expect(repaired.paseoTools).toEqual({ enabled: true });
    expect(repaired.params).toMatchObject({ ambleRemoteToolsPolicyVersion: 1 });
    const disabled = { ...repaired, paseoTools: { enabled: false } };
    expect(
      PersistedConfigSchema.parse({ agents: { providers: { [nativeId]: disabled } } }).agents!
        .providers![nativeId]!.paseoTools,
    ).toEqual({ enabled: false });
  });

  it("preserves customized denials and a versioned managed disable", () => {
    const customized = {
      ...legacy,
      paseoTools: { enabled: false, disabledTools: ["create_agents"] },
    };
    const providers = PersistedConfigSchema.parse({
      agents: {
        providers: {
          [nativeId]: customized,
          [managedId]: {
            extends: "remote",
            label: "Desktop PC",
            remoteModels: [ref],
            paseoTools: { enabled: false },
            params: { ambleRemoteToolsPolicyVersion: 1 },
          },
          "custom-remote": legacy,
        },
      },
    }).agents!.providers!;
    expect(providers[nativeId]!.paseoTools).toEqual(customized.paseoTools);
    expect(providers[managedId]!.paseoTools).toEqual({ enabled: false });
    expect(providers["custom-remote"]!.paseoTools).toEqual({ enabled: false });
  });

  it("saves native defaults with tools enabled and retains explicit policies on resave", () => {
    let providers: Record<string, ProviderOverride> = {};
    const patch = vi.fn((input) => {
      providers = { ...providers, ...input.providers };
    });
    const store = { get: () => ({ providers }), patch };
    saveRemoteSelections(store as never, [ref], { desktop: "Desktop PC" });
    expect(providers[nativeId]!.paseoTools).toEqual({ enabled: true });
    expect(providers[nativeId]!.params).toMatchObject({ ambleRemoteToolsPolicyVersion: 1 });
    expect(providers[managedId]!.paseoTools).toEqual({ enabled: true });
    providers[nativeId]!.paseoTools = { enabled: false, disabledTools: ["create_agent"] };
    saveRemoteSelections(store as never, [ref]);
    expect(providers[nativeId]!.paseoTools).toEqual({
      enabled: false,
      disabledTools: ["create_agent"],
    });
  });

  it("repairs the legacy managed default once without losing later choices", () => {
    const managed = { ...legacy, label: "Desktop PC", params: undefined };
    const config = PersistedConfigSchema.parse({ agents: { providers: { [managedId]: managed } } });
    const repaired = config.agents!.providers![managedId]!;
    expect(repaired.paseoTools).toEqual({ enabled: true });
    expect(repaired.params).toEqual({ ambleRemoteToolsPolicyVersion: 1 });
    let providers: Record<string, ProviderOverride> = {
      [managedId]: { ...repaired, paseoTools: { enabled: false, disabledTools: ["create_agent"] } },
    };
    const store = {
      get: () => ({ providers }),
      patch: (input: { providers: Record<string, ProviderOverride> }) => {
        providers = input.providers;
      },
    };
    saveRemoteSelections(store as never, [ref]);
    expect(providers[managedId]!.paseoTools).toEqual({
      enabled: false,
      disabledTools: ["create_agent"],
    });
    expect(
      PersistedConfigSchema.parse({ agents: { providers } }).agents!.providers![managedId]!
        .paseoTools,
    ).toEqual({ enabled: false, disabledTools: ["create_agent"] });
  });

  it("leaves custom managed policies and nongenerated profiles intact", () => {
    for (const overrides of [
      { paseoTools: { enabled: false, disabledTools: ["create_agents"] } },
      { params: { custom: true } },
      { params: { ambleRemoteToolsPolicyVersion: 1 } },
    ]) {
      const managed = { ...legacy, params: undefined, ...overrides };
      const providers = PersistedConfigSchema.parse({
        agents: { providers: { [managedId]: managed, custom: managed } },
      }).agents!.providers!;
      expect(providers[managedId]!.paseoTools).toEqual(managed.paseoTools);
      expect(providers.custom!.paseoTools).toEqual(managed.paseoTools);
    }
  });
});
