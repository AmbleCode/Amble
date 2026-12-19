import { expect, test } from "vitest";
import { DAEMON_PERMISSIONS } from "./daemon-permissions.js";
import {
  DEVICE_PERMISSION_GROUPS,
  DEVICE_PERMISSION_GROUP_IDS,
  DEVICE_PERMISSIONS,
} from "./device-permission-groups.js";

test("device permission groups cover every Owner device permission and omit Hub execution", () => {
  const ownerPermissions = DAEMON_PERMISSIONS.filter(
    (permission) => permission !== "app.share" && permission !== "hub.execute",
  );
  expect([...DEVICE_PERMISSIONS].sort()).toEqual([...ownerPermissions].sort());
  expect(DEVICE_PERMISSIONS).not.toContain("hub.execute");
  expect(DEVICE_PERMISSIONS).not.toContain("app.share");
  expect(new Set(DEVICE_PERMISSIONS).size).toBe(DEVICE_PERMISSIONS.length);
  expect(DEVICE_PERMISSION_GROUP_IDS).toEqual(DEVICE_PERMISSION_GROUPS.map((group) => group.id));
  for (const group of DEVICE_PERMISSION_GROUPS) {
    expect(group.permissions.length).toBeGreaterThan(0);
    expect(group.permissions.every((permission) => DAEMON_PERMISSIONS.includes(permission))).toBe(
      true,
    );
  }
});
