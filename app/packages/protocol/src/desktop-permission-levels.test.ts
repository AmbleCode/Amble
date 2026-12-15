import { describe, expect, test } from "vitest";
import {
  DESKTOP_PERMISSION_LEVELS,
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
});
