import { describe, expect, test } from "vitest";
import {
  DESKTOP_PERMISSION_CAPABILITIES,
  DESKTOP_PERMISSION_LEVELS,
  capabilityChange,
  effectiveCapabilities,
  elevatedCapabilityAllowed,
  effectivePermissionLevel,
  elevatedServiceMayInject,
  permissionLevelChange,
} from "./desktop-permission-levels.js";

describe("remote desktop permission levels", () => {
  test("run from the default to the most access", () => {
    expect(DESKTOP_PERMISSION_LEVELS).toEqual([
      "standard",
      "security-prompts",
      "administrator-windows",
      "administrator-approval",
    ]);
  });

  test("anything not clearly reported is Standard", () => {
    for (const report of [undefined, null, "", "uac", "Security-Prompts", 2, {}])
      expect(effectivePermissionLevel(report)).toBe("standard");
    expect(effectivePermissionLevel("security-prompts")).toBe("security-prompts");
  });

  test("raising always needs approval at the computer; lowering never does", () => {
    expect(permissionLevelChange("standard", "security-prompts")).toBe("approve-at-computer");
    expect(permissionLevelChange("administrator-approval", "standard")).toBe("lower");
    expect(permissionLevelChange("standard", "standard")).toBe("none");
  });

  test("the privileged service reaches only what the level names", () => {
    const targets = [
      "ordinary-window",
      "credential-prompt",
      "administrator-window",
      "administrator-approval",
      "lock-screen",
      "unknown",
    ] as const;
    const reached = DESKTOP_PERMISSION_LEVELS.map((level) =>
      targets.filter((target) => elevatedServiceMayInject(level, target)),
    );
    // Ordinary windows stay with Amble's unprivileged input at every level.
    expect(reached).toEqual([
      [],
      ["credential-prompt"],
      ["credential-prompt", "administrator-window"],
      ["credential-prompt", "administrator-window", "administrator-approval"],
    ]);
  });

  test("secure attention is a capability, not a level, and never rides on standard", () => {
    expect(DESKTOP_PERMISSION_CAPABILITIES).toEqual(["secure-attention", "lock-screen"]);
    expect(
      elevatedCapabilityAllowed("security-prompts", ["secure-attention"], "secure-attention"),
    ).toBe(true);
    expect(elevatedCapabilityAllowed("security-prompts", [], "secure-attention")).toBe(false);
    expect(elevatedCapabilityAllowed("standard", ["secure-attention"], "secure-attention")).toBe(
      false,
    );
    expect(effectiveCapabilities("standard", ["secure-attention"])).toEqual([]);
    // A level above standard does not grant it by itself.
    expect(effectiveCapabilities("administrator-approval", [])).toEqual([]);
  });

  test("granting a capability needs approval at the computer; dropping it does not", () => {
    expect(capabilityChange(false, true)).toBe("approve-at-computer");
    expect(capabilityChange(true, false)).toBe("lower");
    expect(capabilityChange(true, true)).toBe("none");
  });
});
