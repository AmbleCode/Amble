import { expect, test } from "vitest";
import { HostRemoteAccessSchema, type MutableDaemonConfig } from "@getpaseo/protocol/messages";
import { publicHostWakeConfig } from "./config-compatibility.js";

test("old clients receive their strict schema without losing saved control consent", () => {
  const config: MutableDaemonConfig = {
    features: {
      remoteAccess: {
        desktop: { enabled: true, minimumRole: "developer" },
        desktopControl: { enabled: true, minimumRole: "owner" },
        models: { enabled: false, minimumRole: "owner" },
      },
    },
  };
  const legacySchema = HostRemoteAccessSchema.omit({ desktopControl: true });
  const old = publicHostWakeConfig(config, true, true);
  expect(legacySchema.safeParse(old.features?.remoteAccess).success).toBe(true);
  expect(old.features?.remoteAccess?.desktop).toEqual(config.features?.remoteAccess?.desktop);
  expect(old.features?.remoteAccess).not.toHaveProperty("desktopControl");
  expect(config.features?.remoteAccess?.desktopControl?.minimumRole).toBe("owner");
  expect(publicHostWakeConfig(config, true, true, true)).toBe(config);
});
