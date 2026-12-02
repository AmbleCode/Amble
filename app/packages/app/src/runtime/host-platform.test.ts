import { describe, expect, it } from "vitest";
import type { DaemonServerInfo } from "@/stores/session-store";
import { selectHostPlatform, type HostPlatformSessionState } from "./host-platform";

function serverInfo(serverId: string, platform: DaemonServerInfo["platform"]): DaemonServerInfo {
  return { serverId, hostname: null, version: null, ...(platform ? { platform } : {}) };
}

describe("host platform selection", () => {
  it("returns the platform the connected daemon reported", () => {
    const state: HostPlatformSessionState = {
      sessions: { "host-1": { serverInfo: serverInfo("host-1", "windows") } },
    };

    expect(selectHostPlatform(state, "host-1")).toBe("windows");
  });

  it("returns null for a daemon that reported no platform and for an unknown session", () => {
    const state: HostPlatformSessionState = {
      sessions: {
        "host-1": { serverInfo: serverInfo("host-1", undefined) },
        "host-2": { serverInfo: null },
      },
    };

    expect(selectHostPlatform(state, "host-1")).toBeNull();
    expect(selectHostPlatform(state, "host-2")).toBeNull();
    expect(selectHostPlatform(state, "missing")).toBeNull();
  });
});
