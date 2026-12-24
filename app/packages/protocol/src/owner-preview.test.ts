import { expect, test } from "vitest";
import { OwnerPreviewRequestSchema, pinnedOwnerPreviewOffer } from "./owner-preview.js";
const identity = { serverId: "host", daemonPublicKeyB64: "key" };
test("metadata control cannot carry a target, enrollment code or permission escalation", () => {
  const request = { type: "amble.owner.preview-offer", credential: "credential" };
  expect(OwnerPreviewRequestSchema.safeParse(request).success).toBe(true);
  for (const extra of [{ code: "123456" }, { remote: {} }, { permissions: ["*"] }])
    expect(OwnerPreviewRequestSchema.safeParse({ ...request, ...extra }).success).toBe(false);
});
test("only an explicit overlay-direct opt-in is accepted as an extra routing field", () => {
  const request = { type: "amble.owner.preview-offer", credential: "credential" };
  expect(OwnerPreviewRequestSchema.safeParse({ ...request, overlayDirect: true }).success).toBe(
    true,
  );
  for (const overlayDirect of [false, "true", 1])
    expect(OwnerPreviewRequestSchema.safeParse({ ...request, overlayDirect }).success).toBe(false);
});
test("a version 2 offer can carry the owner overlay direct endpoint", () => {
  const offer = {
    version: 2,
    serverId: "host",
    daemonPublicKeyB64: "key",
    direct: { kind: "lan-e2ee-v1", address: "100.101.102.103", port: 6791 },
    relay: { endpoint: "relay.example:443", useTls: true },
  };
  expect(pinnedOwnerPreviewOffer({ type: "amble.owner.preview-offer", offer }, identity)).toEqual(
    offer,
  );
});
test("malformed metadata fails with a bounded diagnostic without echoing hostile payloads", () => {
  expect(() => pinnedOwnerPreviewOffer({ type: "hostile-private-value" }, identity)).toThrow(
    "OWNER_IDENTITY_DENIED",
  );
});
test("explicit unavailable metadata preserves its diagnostic", () => {
  expect(() =>
    pinnedOwnerPreviewOffer(
      { type: "amble.owner.preview-unavailable", code: "PREVIEW_ACCESS_UNAVAILABLE" },
      identity,
    ),
  ).toThrow("PREVIEW_ACCESS_UNAVAILABLE");
});
