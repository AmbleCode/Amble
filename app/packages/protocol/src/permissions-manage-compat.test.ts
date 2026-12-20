import { describe, expect, it } from "vitest";

import {
  withLegacyPermissionsManage,
  withoutPermissionsManage,
} from "./permissions-manage-compat.js";

describe("permissions.manage and older peers", () => {
  const message = {
    type: "paired.devices.response",
    payload: { principals: [{ permissions: ["access.manage", "permissions.manage"] }] },
  };

  it("is left out for a peer that does not know it", () => {
    expect(withoutPermissionsManage(message).payload.principals[0]?.permissions).toEqual([
      "access.manage",
    ]);
  });

  it("comes with access.manage from a computer that does not know it", () => {
    const legacy = { permissions: ["access.manage"], other: { permissions: ["daemon.read"] } };
    expect(withLegacyPermissionsManage(legacy)).toEqual({
      permissions: ["access.manage", "permissions.manage"],
      other: { permissions: ["daemon.read"] },
    });
  });
});
