import { expect, test } from "vitest";
import { DEVELOPER_PERMISSIONS, DeveloperPermissionsSchema } from "./developer-access.js";

test("developer enrollment permissions must match the exact accepted contract", () => {
  expect(DeveloperPermissionsSchema.safeParse(DEVELOPER_PERMISSIONS.toReversed()).success).toBe(
    true,
  );
  for (const permissions of [
    [...DEVELOPER_PERMISSIONS, "daemon.write"],
    ["workspace.read", "workspace.write"],
    ["workspace.read", "workspace.read", "daemon.read"],
  ])
    expect(DeveloperPermissionsSchema.safeParse(permissions).success).toBe(false);
});
