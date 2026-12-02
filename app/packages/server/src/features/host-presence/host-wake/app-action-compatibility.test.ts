import { expect, test } from "vitest";
import { z } from "zod";
import { publicHostWakeConfig } from "./config-compatibility.js";
import type { MutableDaemonConfig } from "@getpaseo/protocol/messages";

test("old request and push clients receive only supported policy fields without changing saved rules", () => {
  const config = {
    features: {
      remoteAccess: {
        models: { enabled: true, minimumRole: "owner" },
        shareApp: { enabled: true, minimumRole: "developer" },
        publish: { enabled: false, minimumRole: "owner" },
        wake: { enabled: true, minimumRole: "developer" },
      },
    },
  } as MutableDaemonConfig;
  const legacy = z
    .object({ models: z.unknown().optional(), wake: z.unknown().optional() })
    .strict();
  const projected = publicHostWakeConfig(config, true);
  expect(legacy.safeParse(projected.features?.remoteAccess).success).toBe(true);
  expect(projected.features?.remoteAccess?.publish).toBeUndefined();
  expect(publicHostWakeConfig(config, true, true)).toEqual(config);
  expect(config.features?.remoteAccess?.publish?.enabled).toBe(false);
  expect(config.features?.remoteAccess?.shareApp?.minimumRole).toBe("developer");
});
