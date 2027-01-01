import { describe, expect, it } from "vitest";
import { withoutUnknownPermissions } from "./daemon-permissions.js";
import { invitationPermissions, isSameInvitationGrant } from "./invitation-permissions.js";
import { OwnerInvitationSchema, RemotePermissionsSchema } from "./remote-access.js";

const offer = {
  serverId: "srv",
  daemonPublicKeyB64: "key",
  relayEndpoint: "relay.example:443",
  relayUseTls: true,
};

describe("pairing permissions across versions", () => {
  it("leaves newer names out of a code", () => {
    expect(invitationPermissions(["daemon.read", "permissions.manage", "desktop.control"])).toEqual(
      ["daemon.read"],
    );
  });

  it("accepts the reply of a v0.2.9 computer, which names desktop.control only there", () => {
    const code = ["daemon.read", "desktop.use", "permissions.manage"];
    expect(isSameInvitationGrant([...code, "desktop.control"], code)).toBe(true);
    expect(isSameInvitationGrant([...code, "daemon.manage"], code)).toBe(false);
  });

  it("skips names from a newer computer when reading, but not when a request grants them", () => {
    const permissions = ["daemon.read", "something.new"];
    const read = OwnerInvitationSchema.parse({
      kind: "amble-owner-v1",
      code: "123456",
      offer,
      permissions,
    });
    expect(read.permissions).toEqual(["daemon.read"]);
    expect(() => RemotePermissionsSchema.parse(permissions)).toThrow();
  });
});

describe("permission names from a newer computer", () => {
  it("are dropped from server_info before validation and left alone elsewhere", () => {
    const info = {
      type: "session",
      message: {
        type: "status",
        payload: { status: "server_info", permissions: ["daemon.read", "something.new"] },
      },
    };
    expect(withoutUnknownPermissions(info)).toMatchObject({
      message: { payload: { permissions: ["daemon.read"] } },
    });
    const other = { type: "session", message: { type: "agent_update", permissions: ["a.b"] } };
    expect(withoutUnknownPermissions(other)).toBe(other);
  });
});
