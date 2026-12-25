import { expect, test } from "vitest";
import {
  OwnerLanConfigSchema,
  OwnerLanOfferSchema,
  ownerLanPinLink,
  parseOwnerLanPin,
} from "./owner-lan.js";
const pin = {
  kind: "amble-owner-lan-v1",
  serverId: "host",
  daemonPublicKeyB64: "A".repeat(43) + "=",
  endpoint: { address: "192.168.1.2", port: 6792 },
};
test("owner pin is strictly separate from credential and preview offers", () => {
  expect(OwnerLanOfferSchema.safeParse(pin).success).toBe(true);
  expect(OwnerLanOfferSchema.safeParse({ ...pin, code: "123456" }).success).toBe(false);
  expect(OwnerLanOfferSchema.safeParse({ ...pin, credential: "secret" }).success).toBe(false);
  expect(OwnerLanOfferSchema.safeParse({ ...pin, kind: "lan-e2ee-v1" }).success).toBe(false);
});
test("owner LAN cannot accept public, loopback or ambiguous endpoint hints", () => {
  for (const address of [
    "127.0.0.1",
    "0.0.0.0",
    "8.8.8.8",
    "192.168.001.2",
    "host.local",
    "192.168.1.999",
  ])
    expect(
      OwnerLanOfferSchema.safeParse({ ...pin, endpoint: { address, port: 6792 } }).success,
    ).toBe(false);
});
test("owner listener enablement requires its own complete configuration", () => {
  expect(OwnerLanConfigSchema.parse({ enabled: false })).toEqual({ enabled: false });
  expect(OwnerLanConfigSchema.safeParse({ enabled: true }).success).toBe(false);
  expect(
    OwnerLanConfigSchema.safeParse({
      enabled: true,
      interfaceName: "Ethernet",
      address: "192.168.1.2",
      port: 6792,
    }).success,
  ).toBe(true);
});

test("an amble:// owner pin is read like the amble:// link it is emitted as", () => {
  const link = ownerLanPinLink(pin);
  expect(link.startsWith("amble://owner-lan#pin=")).toBe(true);
  const alias = `amble://${link.slice("amble://".length)}`;
  expect(parseOwnerLanPin(alias)).toEqual(parseOwnerLanPin(link));
});
