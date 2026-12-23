import { describe, expect, it } from "vitest";
import { withLegacyDesktopControl, withoutDesktopControl } from "./desktop-control-compat.js";

describe("desktop.control and older peers", () => {
  const message = {
    type: "paired.devices.response",
    payload: { principals: [{ permissions: ["desktop.use", "desktop.control"] }] },
  };

  it("is left out for a peer that does not know it", () => {
    expect(withoutDesktopControl(message).payload.principals[0]?.permissions).toEqual([
      "desktop.use",
    ]);
  });

  it("comes with desktop.use from a computer that does not know it", () => {
    const legacy = { permissions: ["desktop.use"], other: { permissions: ["daemon.read"] } };
    expect(withLegacyDesktopControl(legacy)).toEqual({
      permissions: ["desktop.use", "desktop.control"],
      other: { permissions: ["daemon.read"] },
    });
  });

  it("does not add control to a list without remote desktop", () => {
    expect(withLegacyDesktopControl({ permissions: ["workspace.read"] })).toEqual({
      permissions: ["workspace.read"],
    });
  });
});
