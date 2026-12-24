import { describe, expect, test } from "vitest";

import { MutableDaemonConfigPatchSchema, MutableDaemonConfigSchema } from "./messages.js";
import { ProviderOverrideSchema, ProviderAmbleToolsPolicySchema } from "./provider-config.js";

describe("provider Amble-tool policy", () => {
  test("accepts arbitrary tool IDs and leaves an empty policy enabled by default", () => {
    expect(
      ProviderAmbleToolsPolicySchema.parse({
        disabledTools: ["future_tool", "browser_future_tool"],
      }),
    ).toEqual({
      disabledTools: ["future_tool", "browser_future_tool"],
    });
    expect(ProviderAmbleToolsPolicySchema.parse({})).toEqual({});
    expect(ProviderOverrideSchema.parse({}).ambleTools).toBeUndefined();
  });

  test("accepts ambleTools on persisted provider overrides", () => {
    expect(
      ProviderOverrideSchema.parse({
        extends: "claude",
        ambleTools: {
          enabled: false,
          disabledTools: ["create_workspace"],
        },
      }).ambleTools,
    ).toEqual({
      enabled: false,
      disabledTools: ["create_workspace"],
    });
  });

  test("accepts ambleTools when reading and patching mutable daemon providers", () => {
    expect(
      MutableDaemonConfigSchema.parse({
        mcp: { injectIntoAgents: true },
        providers: {
          codex: {
            ambleTools: { enabled: false, disabledTools: ["future_tool"] },
          },
        },
      }).providers.codex?.ambleTools,
    ).toEqual({
      enabled: false,
      disabledTools: ["future_tool"],
    });

    expect(
      MutableDaemonConfigPatchSchema.parse({
        providers: {
          codex: {
            ambleTools: { disabledTools: ["browser_future_tool"] },
          },
        },
      }).providers?.codex?.ambleTools,
    ).toEqual({ disabledTools: ["browser_future_tool"] });
  });
});
