import { expect, expectTypeOf, test } from "vitest";
import * as permissions from "./daemon-permissions.js";
import * as messages from "./messages.js";
import { RemotePermissionsSchema } from "./remote-access.js";

test("existing messages exports retain permission object and type identity", () => {
  expect(messages.DAEMON_PERMISSIONS).toBe(permissions.DAEMON_PERMISSIONS);
  expect(messages.DaemonPermissionSchema).toBe(permissions.DaemonPermissionSchema);
  expectTypeOf<messages.DaemonPermission>().toEqualTypeOf<permissions.DaemonPermission>();
});

test("permission membership and ordering retain the established policy", () => {
  expect(permissions.DAEMON_PERMISSIONS).toEqual([
    "daemon.read",
    "daemon.manage",
    "tunnel.manage",
    "access.manage",
    "app.share",
    "workspace.read",
    "workspace.write",
    "workspace.manage",
    "desktop.use",
    "automation.manage",
    "hub.execute",
    "publish.manage",
    "peer.manage",
    "deploy.manage",
    "deploy.admin",
    "permissions.manage",
    "desktop.control",
  ]);
  for (const permission of permissions.DAEMON_PERMISSIONS) {
    expect(permissions.DaemonPermissionSchema.parse(permission)).toBe(permission);
    expect(RemotePermissionsSchema.parse([permission])).toEqual([permission]);
  }
  expect(RemotePermissionsSchema.parse([...permissions.DAEMON_PERMISSIONS])).toEqual(
    permissions.DAEMON_PERMISSIONS,
  );
  expect(permissions.FULL_ACCESS_PERMISSIONS).toEqual(
    permissions.DAEMON_PERMISSIONS.filter((permission) => permission !== "app.share"),
  );
  expect(permissions.FULL_ACCESS_PERMISSIONS).not.toContain("app.share");
});

test.each(["", "unknown", "desktop.manage", "daemon.read ", null, 1])(
  "denies unknown or malformed permission %j",
  (permission) => {
    expect(permissions.DaemonPermissionSchema.safeParse(permission).success).toBe(false);
    expect(RemotePermissionsSchema.safeParse([permission]).success).toBe(false);
  },
);

test("remote grants retain their nonempty 32-member bounds", () => {
  expect(RemotePermissionsSchema.safeParse([]).success).toBe(false);
  expect(RemotePermissionsSchema.parse(Array(32).fill("desktop.use"))).toHaveLength(32);
  expect(RemotePermissionsSchema.safeParse(Array(33).fill("desktop.use")).success).toBe(false);
});
