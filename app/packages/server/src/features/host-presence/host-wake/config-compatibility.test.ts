import { expect, test } from "vitest";
import { HostRemoteAccessSchema, MutableDaemonConfigSchema } from "@getpaseo/protocol/messages";
import { publicHostWakeConfig } from "./config-compatibility.js";

const SPEECH_FEATURES = {
  dictation: { enabled: false, stt: { provider: "local" } },
  voiceMode: { enabled: false, stt: { provider: "local" }, tts: { provider: "local" } },
} as const;

test("old-client config projections omit only wake and preserve the host policy", () => {
  const config = MutableDaemonConfigSchema.parse({
    mcp: { injectIntoAgents: false },
    providers: {},
    features: {
      ...SPEECH_FEATURES,
      remoteAccess: {
        desktop: { enabled: true, minimumRole: "developer" },
        models: { enabled: false, minimumRole: "owner" },
        wake: { enabled: true, minimumRole: "developer" },
      },
    },
  });
  const legacy = HostRemoteAccessSchema.omit({ wake: true }).strict();
  expect(legacy.safeParse(config.features?.remoteAccess).success).toBe(false);
  const projected = publicHostWakeConfig(config, undefined);
  expect(legacy.safeParse(projected.features?.remoteAccess).success).toBe(true);
  expect(projected.features?.remoteAccess).toEqual({
    desktop: config.features?.remoteAccess?.desktop,
    models: config.features?.remoteAccess?.models,
  });
  expect(config.features?.remoteAccess?.wake?.enabled).toBe(true);
  expect(publicHostWakeConfig(config, false)).toEqual(projected);
  expect(publicHostWakeConfig(config, true)).toBe(config);
  expect(publicHostWakeConfig(projected, undefined)).toBe(projected);
});

test("old-client config projections omit the new files policy unless requested", () => {
  const config = MutableDaemonConfigSchema.parse({
    mcp: { injectIntoAgents: false },
    providers: {},
    features: {
      ...SPEECH_FEATURES,
      remoteAccess: {
        models: { enabled: true, minimumRole: "owner" },
        files: { enabled: true, minimumRole: "developer" },
      },
    },
  });
  const legacy = HostRemoteAccessSchema.omit({ files: true }).strict();
  const projected = publicHostWakeConfig(config, undefined);
  expect(legacy.safeParse(projected.features?.remoteAccess).success).toBe(true);
  expect(projected.features?.remoteAccess?.files).toBeUndefined();
  expect(publicHostWakeConfig(config, undefined, true, true, true)).toBe(config);
  expect(config.features?.remoteAccess?.files?.enabled).toBe(true);
});
