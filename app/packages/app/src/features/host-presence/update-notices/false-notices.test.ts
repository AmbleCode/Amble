import { describe, expect, it } from "vitest";
import { lanUnavailableMessage } from "@/features/pairing/pair-device/use-lan-status-refresh";
import { describeRouteOutcomes } from "@/features/app-development/app-preview/route-cause";
import { resolveRemoteDesktopEntryState } from "@/features/remote-desktop/remote-app/desktop";
import { getCurrentProjectRemoveReadiness } from "@/projects/project-remove";

// Existing owners, driven with a computer that has not answered or with an ordinary failure.
describe("no update notice where updating cannot help", () => {
  it("treats a computer that has not answered as offline, not out of date", () => {
    expect(
      resolveRemoteDesktopEntryState({
        supported: false,
        connected: false,
        availability: null,
        failed: false,
      }),
    ).toEqual({ kind: "offline" });
    expect(
      getCurrentProjectRemoveReadiness({
        hosts: [{ serverId: "never-answered", projectId: "project" }],
      }),
    ).toMatchObject({ kind: "ready" });
  });

  it("words an ordinary failure as something to retry", () => {
    expect(lanUnavailableMessage(true, "OWNER_LAN_UNAVAILABLE")).not.toMatch(/update/i);
    expect(describeRouteOutcomes(["relay-failed"])).not.toMatch(/update/i);
  });
});
