import { describe, expect, test } from "vitest";
import { PreviewOfferSchema } from "@getpaseo/protocol/client-preview";
import { buildApprovalPreviewOffer, buildCurrentPreviewOffer } from "./offer.js";

const base = {
  serverId: "test-host",
  daemonPublicKeyB64: "test-key",
  relayAllowed: true,
  webAccessEnabled: true,
  relayControlReady: false,
  relayEndpoint: "relay.example.test:443",
  relayUseTls: true,
};
const direct = { kind: "lan-e2ee-v1" as const, address: "192.168.1.25", port: 6791 };
const overlay = { kind: "lan-e2ee-v1" as const, address: "100.101.102.103", port: 6791 };

describe("current preview offer", () => {
  test("refuses relay-only invitations during disconnect or quota backoff", () => {
    expect(() => buildCurrentPreviewOffer(base)).toThrow("PREVIEW_ACCESS_UNAVAILABLE");
    expect(() =>
      buildCurrentPreviewOffer({ ...base, relayAllowed: false, relayControlReady: true }),
    ).toThrow("PREVIEW_ACCESS_UNAVAILABLE");
  });

  test("issues relay-only invitation after control is ready", () => {
    const offer = buildCurrentPreviewOffer({ ...base, relayControlReady: true });
    expect(PreviewOfferSchema.parse(offer)).toEqual(offer);
    expect(offer).toHaveProperty("relayEndpoint", base.relayEndpoint);
  });

  test("keeps direct preview available without an unavailable relay fallback", () => {
    const directOnly = buildCurrentPreviewOffer({ ...base, direct });
    expect(PreviewOfferSchema.parse(directOnly)).toEqual(directOnly);
    expect(directOnly).toMatchObject({ version: 2, direct });
    expect(directOnly).not.toHaveProperty("relay");
    const both = buildCurrentPreviewOffer({ ...base, direct, relayControlReady: true });
    expect(both).toHaveProperty("relay.endpoint", base.relayEndpoint);
  });

  test("keeps LAN and overlay candidates together with the relay fallback", () => {
    const offer = buildCurrentPreviewOffer({
      ...base,
      direct,
      overlay,
      relayControlReady: true,
    });
    expect(PreviewOfferSchema.parse(offer)).toEqual(offer);
    expect(offer).toMatchObject({
      version: 2,
      direct,
      overlay,
      relay: { endpoint: base.relayEndpoint },
    });
  });

  test("an overlay-only offer omits the LAN candidate", () => {
    const offer = buildCurrentPreviewOffer({ ...base, overlay });
    expect(PreviewOfferSchema.parse(offer)).toEqual(offer);
    expect(offer).toMatchObject({ version: 2, overlay });
    expect(offer).not.toHaveProperty("direct");
  });
});

describe("approval preview offer", () => {
  test("names Web Access only when the owner disabled it and no direct route exists", () => {
    expect(() =>
      buildApprovalPreviewOffer({
        ...base,
        webAccessEnabled: false,
        relayAllowed: false,
        relayControlReady: true,
      }),
    ).toThrow("WEB_ACCESS_UNAVAILABLE");
  });

  test("relay configuration off does not claim the owner's Web Access setting is off", () => {
    expect(() =>
      buildApprovalPreviewOffer({ ...base, relayAllowed: false, relayControlReady: true }),
    ).toThrow("PREVIEW_ACCESS_UNAVAILABLE");
  });

  test("keeps the generic code when Web Access is on but the relay is not connected", () => {
    expect(() => buildApprovalPreviewOffer(base)).toThrow("PREVIEW_ACCESS_UNAVAILABLE");
  });

  test("still issues a direct invitation with Web Access off, like the current offer", () => {
    const offer = buildApprovalPreviewOffer({
      ...base,
      direct,
      webAccessEnabled: false,
      relayAllowed: false,
    });
    expect(offer).toEqual(buildCurrentPreviewOffer({ ...base, direct, relayAllowed: false }));
  });

  test("matches the current offer when the relay is ready", () => {
    const ready = { ...base, relayControlReady: true };
    expect(buildApprovalPreviewOffer(ready)).toEqual(buildCurrentPreviewOffer(ready));
  });
});
