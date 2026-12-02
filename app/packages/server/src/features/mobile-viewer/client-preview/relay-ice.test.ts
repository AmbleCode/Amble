import { describe, expect, test, vi } from "vitest";
import { provisionPreviewRelayIce } from "./relay-ice.js";

const turn = { urls: "turns:relay.example:443", username: "temporary", credential: "secret" };
function rig() {
  return {
    authorized: vi.fn(async () => true),
    relayAllowed: vi.fn(() => true),
    getTurnServers: vi.fn(async (): Promise<unknown> => [turn]),
  };
}
describe("paid preview TURN provisioning", () => {
  test("never provisions for a denied project or unpaid host", async () => {
    for (const gate of ["authorized", "relayAllowed"] as const) {
      const input = rig();
      if (gate === "authorized") input.authorized.mockResolvedValue(false);
      else input.relayAllowed.mockReturnValue(false);
      expect(await provisionPreviewRelayIce(input)).toEqual({
        status: "denied",
        code: "PREVIEW_ACCESS_DENIED",
      });
      expect(input.getTurnServers).not.toHaveBeenCalled();
    }
  });
  test("rechecks project and entitlement after provisioning", async () => {
    for (const gate of ["authorized", "relayAllowed"] as const) {
      const input = rig();
      input.getTurnServers.mockImplementation(async () => {
        if (gate === "authorized") input.authorized.mockResolvedValue(false);
        else input.relayAllowed.mockReturnValue(false);
        return [turn];
      });
      expect(await provisionPreviewRelayIce(input)).toEqual({
        status: "denied",
        code: "PREVIEW_ACCESS_DENIED",
      });
    }
  });
  test.each([
    [],
    [{ urls: "stun:relay.example" }],
    [{ ...turn, credential: "" }],
    [{ ...turn, urls: "https://relay.example" }],
    Array(9).fill(turn),
  ])("fails closed for unusable TURN configuration %j", async (servers) => {
    const input = rig();
    input.getTurnServers.mockResolvedValue(servers);
    expect(await provisionPreviewRelayIce(input)).toEqual({
      status: "denied",
      code: "PREVIEW_ACCESS_UNAVAILABLE",
    });
  });
  test("gateway failure does not silently downgrade to LAN", async () => {
    const input = rig();
    input.getTurnServers.mockRejectedValue(new Error("upstream secret"));
    expect(await provisionPreviewRelayIce(input)).toEqual({
      status: "denied",
      code: "PREVIEW_ACCESS_UNAVAILABLE",
    });
  });
  test("copies short lived validated credentials without persisting them", async () => {
    const input = rig();
    const urls = [turn.urls];
    input.getTurnServers.mockResolvedValue([{ ...turn, urls }]);
    const result = await provisionPreviewRelayIce(input);
    urls[0] = "turn:changed.example";
    expect(result).toEqual({ status: "ready", iceServers: [{ ...turn, urls: [turn.urls] }] });
  });
});
