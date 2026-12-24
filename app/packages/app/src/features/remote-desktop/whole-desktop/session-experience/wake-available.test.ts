import { describe, expect, it } from "vitest";
import { NO_WAKE } from "@/features/host-presence/host-wake/contract";
import { canSendWakeFromHere, wakeRouteConfigured } from "./wake-available";

const grant = {
  allowed: true,
  targets: [{ mac: "aa:bb:cc:dd:ee:ff", broadcast: "192.168.1.255" }],
};

describe("wake route", () => {
  it("is configured only with the build flag, a sender and an allowed grant with targets", () => {
    const base = { buildEnabled: true, canSendFromHere: true, grant };
    expect(wakeRouteConfigured(base)).toBe(true);
    expect(wakeRouteConfigured({ ...base, buildEnabled: false })).toBe(false);
    expect(wakeRouteConfigured({ ...base, canSendFromHere: false })).toBe(false);
    expect(wakeRouteConfigured({ ...base, grant: NO_WAKE })).toBe(false);
    expect(wakeRouteConfigured({ ...base, grant: { allowed: true, targets: [] } })).toBe(false);
  });

  it("cannot send from a plain browser but can from native apps and the desktop bridge", () => {
    expect(canSendWakeFromHere({ platform: "web", hasDesktopBridge: false })).toBe(false);
    expect(canSendWakeFromHere({ platform: "web", hasDesktopBridge: true })).toBe(true);
    expect(canSendWakeFromHere({ platform: "ios", hasDesktopBridge: false })).toBe(true);
  });
});
