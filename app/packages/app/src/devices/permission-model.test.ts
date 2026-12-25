import { describe, expect, it } from "vitest";
import { FULL_ACCESS_PERMISSIONS } from "@/devices/scope-summary";
import {
  PERMISSION_ROWS,
  activeLevels,
  hasDangerousGrant,
  levelOf,
  withLevel,
} from "./permission-model";

describe("permission model", () => {
  it("places every grantable permission in exactly one row", () => {
    const levelPermissions = (row: (typeof PERMISSION_ROWS)[number]) =>
      row.levels.flatMap((level) => [...level.permissions]);
    const placedIn = (permission: string) =>
      PERMISSION_ROWS.filter((row) => levelPermissions(row).includes(permission as never));
    for (const permission of FULL_ACCESS_PERMISSIONS)
      expect(placedIn(permission).length, permission).toBe(1);
    for (const row of PERMISSION_ROWS)
      for (const permission of levelPermissions(row))
        expect(FULL_ACCESS_PERMISSIONS).toContain(permission);
  });

  it("keeps view and control of the screen as separate levels", () => {
    const row = PERMISSION_ROWS.find((r) => r.id === "desktopScreen")!;
    expect(levelOf(row, ["desktop.use"]).id).toBe("view");
    expect(levelOf(row, ["desktop.use", "desktop.control"]).id).toBe("control");
    expect(levelOf(row, ["desktop.control"]).id).toBe("none");
  });

  it("brings what the screen needs when it is turned on, and takes it back when they go", () => {
    const view = withLevel([], "desktopScreen", "view");
    expect(view).toEqual(
      expect.arrayContaining(["desktop.use", "workspace.read", "daemon.read", "daemon.manage"]),
    );
    expect(view).not.toContain("desktop.control");
    expect(withLevel(view, "settings", "view")).not.toContain("desktop.use");
    expect(withLevel(view, "desktopScreen", "none")).toContain("workspace.read");
  });

  it("lowers control to view without losing the screen", () => {
    const control = withLevel([], "desktopScreen", "control");
    const view = withLevel(control, "desktopScreen", "view");
    expect(view).toContain("desktop.use");
    expect(view).not.toContain("desktop.control");
  });

  it("flags powerful grants and not read-only ones", () => {
    expect(hasDangerousGrant(["daemon.read", "workspace.read"])).toBe(false);
    expect(hasDangerousGrant(["workspace.read", "workspace.write"])).toBe(true);
    expect(activeLevels([]).length).toBe(0);
  });

  it("keeps names it does not know", () => {
    expect(withLevel(["something.new"], "workspace", "view")).toEqual([
      "workspace.read",
      "something.new",
    ]);
  });
});
