import { expect, test } from "vitest";
import { ownerLanPinLink } from "@getpaseo/protocol/owner-lan";
import { DEVICE_PERMISSIONS } from "@getpaseo/protocol/remote-access";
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
  expect(invitation.permissions).toEqual([...DEVICE_PERMISSIONS]);
  expect(invitation.permissions).not.toContain("hub.execute");
  expect(() => prepareOwnerLanInvitation("192.168.1.3:6792", link, "123456")).toThrow(
    "OWNER_IDENTITY_DENIED",
  );
});
