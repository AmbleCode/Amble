import { expect, test } from "vitest";
import { PairedDeviceOperationSchema, PairedDeviceResultSchema } from "./paired-devices.js";
import { SessionInboundMessageSchema, SessionOutboundMessageSchema } from "./messages.js";
test("new requests register alongside existing preview access", () => {
  expect(
    SessionInboundMessageSchema.parse({
      type: "paired.devices.request",
      requestId: "request",
      operation: { action: "network-state", input: {} },
    }).type,
  ).toBe("paired.devices.request");
  expect(
    SessionInboundMessageSchema.parse({ type: "preview.access.state.request", requestId: "legacy" })
      .type,
  ).toBe("preview.access.state.request");
});
test("strict operations cannot issue Owner invitations or accept extra authority", () => {
  expect(
    PairedDeviceOperationSchema.safeParse({ action: "owner-approve", input: { label: "Owner" } })
      .success,
  ).toBe(false);
  expect(
    PairedDeviceOperationSchema.safeParse({ action: "network-state", input: {}, owner: true })
      .success,
  ).toBe(false);
  expect(PairedDeviceOperationSchema.safeParse({ action: "network-save", input: {} }).success).toBe(
    false,
  );
});
test("network drafts reject invalid ports and public addresses", () => {
  for (const port of [0, 65536, 1.5])
    expect(
      PairedDeviceOperationSchema.safeParse({
        action: "network-save",
        input: {
          owner: { enabled: true, interfaceName: "Ethernet", address: "192.168.1.3", port },
        },
      }).success,
    ).toBe(false);
  expect(
    PairedDeviceOperationSchema.safeParse({
      action: "network-save",
      input: {
        owner: { enabled: true, interfaceName: "Ethernet", address: "8.8.8.8", port: 6792 },
      },
    }).success,
  ).toBe(false);
});
test("response bounds reject oversized lists before UI consumption", () => {
  expect(
    PairedDeviceResultSchema.safeParse({
      action: "state",
      value: {
        serverId: "host",
        permissions: [],
        principals: Array.from({ length: 257 }, (_, index) => ({
          id: String(index),
          label: "Device",
          permissions: [],
        })),
        projects: [],
      },
    }).success,
  ).toBe(false);
  expect(
    SessionOutboundMessageSchema.parse({
      type: "paired.devices.response",
      payload: { requestId: "request", result: { action: "wake", value: { ok: true } } },
    }).type,
  ).toBe("paired.devices.response");
});
