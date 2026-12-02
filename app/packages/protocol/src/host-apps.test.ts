import { describe, expect, it } from "vitest";
import {
  HOST_APPS_FEATURE,
  HOST_APPS_MAX,
  HOST_APP_ICON_MAX_CHARS,
  HostAppSchema,
  HostAppsListResponseSchema,
} from "./host-apps.js";
import { ServerInfoStatusPayloadSchema } from "./messages.js";

function app(input: Partial<Record<"id" | "name" | "target" | "iconDataUrl", unknown>> = {}) {
  return {
    id: "app-1",
    name: "Unity",
    target: "C:\\Program Files\\Unity\\Hub\\Editor\\Unity.exe",
    ...input,
  };
}

describe("host apps protocol", () => {
  it("keeps the feature name stable", () => {
    expect(HOST_APPS_FEATURE).toBe("hostApps");
  });

  it("accepts an app with and without an icon", () => {
    expect(HostAppSchema.safeParse(app()).success).toBe(true);
    expect(
      HostAppSchema.safeParse(app({ iconDataUrl: "data:image/png;base64,iVBORw0KGgo=" })).success,
    ).toBe(true);
  });

  it("bounds names, targets and icon data", () => {
    expect(HostAppSchema.safeParse(app({ name: "" })).success).toBe(false);
    expect(HostAppSchema.safeParse(app({ name: "x".repeat(201) })).success).toBe(false);
    expect(HostAppSchema.safeParse(app({ target: "x".repeat(501) })).success).toBe(false);
    expect(
      HostAppSchema.safeParse(
        app({ iconDataUrl: `data:image/png;base64,${"A".repeat(HOST_APP_ICON_MAX_CHARS)}` }),
      ).success,
    ).toBe(false);
  });

  it("bounds the catalog size", () => {
    const tooMany = Array.from({ length: HOST_APPS_MAX + 1 }, (_, index) =>
      app({ id: `app-${index}` }),
    );
    const parsed = HostAppsListResponseSchema.safeParse({
      type: "host.apps.list.response",
      payload: { requestId: "req-1", supported: true, apps: tooMany },
    });
    expect(parsed.success).toBe(false);
  });

  it("parses server_info with and without the feature flag", () => {
    const legacy = ServerInfoStatusPayloadSchema.parse({
      status: "server_info",
      serverId: "old-host",
    });
    expect(legacy.features?.hostApps).toBeUndefined();
    const current = ServerInfoStatusPayloadSchema.parse({
      status: "server_info",
      serverId: "new-host",
      features: { hostApps: true },
    });
    expect(current.features?.hostApps).toBe(true);
  });
});
