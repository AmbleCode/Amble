import { expect, test } from "vitest";
import { DAEMON_PERMISSIONS } from "@getpaseo/protocol/messages";
import { ownerLanPinLink } from "@getpaseo/protocol/owner-lan";
import { FULL_ACCESS_PERMISSIONS } from "@/devices/scope-summary";
import { prepareOwnerLanInvitation } from "./owner-lan-pairing";
const pin = {
  kind: "amble-owner-lan-v1",
  serverId: "host",
  daemonPublicKeyB64: "A".repeat(43) + "=",
  endpoint: { address: "192.168.1.2", port: 6792 },
};
test("first-time code alone cannot construct an enrollment", () => {
  expect(() => prepareOwnerLanInvitation("192.168.1.2:6792", "", "123456")).toThrow(
    "OWNER_REPAIR_REQUIRED",
  );
});
test("host transferred pin binds enrollment endpoint and keeps code outside verification link", () => {
  const link = ownerLanPinLink(pin);
  expect(link).not.toContain("123456");
  const invitation = prepareOwnerLanInvitation("192.168.1.2:6792", link, "123456");
  expect(invitation.offer).toEqual(pin);
  expect(invitation.code).toBe("123456");
  // The host issues its owner set, which leaves app.share out; the built invitation must
  // match it or enrollment refuses the grant.
  expect(invitation.permissions).toEqual([...FULL_ACCESS_PERMISSIONS]);
  expect(invitation.permissions).not.toContain("app.share");
  expect(DAEMON_PERMISSIONS).toContain("app.share");
  expect(() => prepareOwnerLanInvitation("192.168.1.3:6792", link, "123456")).toThrow(
    "OWNER_IDENTITY_DENIED",
  );
});
