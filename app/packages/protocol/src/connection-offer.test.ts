// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";

import {
  ConnectionOfferSchema,
  ConnectionOfferV2Schema,
  ConnectionOfferV3Schema,
  decodeOfferFragmentPayload,
  encodeConnectionOffer,
  parseConnectionOffer,
  parseConnectionOfferFromUrl,
  parseOwnerInvitation,
  ownerInvitationFromConnectionOffer,
} from "./connection-offer.js";
import { DAEMON_PERMISSIONS } from "./messages.js";

const VALID_ROUTE_ID = "rt-2nrmx77olntinarpfhkhs7win5pheswrd3tjcup6foc3uqkiz4dq";

function encodeBase64UrlNoPadUtf8(input: string): string {
  return Buffer.from(input, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

describe("connection offer", () => {
  it("owner enrollment keeps pinned identity and rejects legacy authority", () => {
    const old = ConnectionOfferSchema.parse({
      v: 2,
      serverId: "host",
      daemonPublicKeyB64: "key",
      relay: { endpoint: "127.0.0.1:1234", useTls: false },
    });
    expect(() => ownerInvitationFromConnectionOffer(old)).toThrow("OWNER_HOST_UPDATE_REQUIRED");
    const offered = {
      ...old,
      enrollment: { kind: "amble-owner-v1", code: "one-use", permissions: [...DAEMON_PERMISSIONS] },
    };
    const invitation = parseOwnerInvitation(
      "https://app.example/#offer=" + encodeBase64UrlNoPadUtf8(JSON.stringify(offered)),
    );
    expect(invitation.offer).toEqual({
      serverId: "host",
      daemonPublicKeyB64: "key",
      relayEndpoint: "127.0.0.1:1234",
      relayUseTls: false,
    });
    expect(invitation.code).toBe("one-use");
    expect(parseOwnerInvitation(JSON.stringify(invitation))).toEqual(invitation);
    expect(() => parseOwnerInvitation("x".repeat(4097))).toThrow("OWNER_INVITATION_INVALID");
  });
  it("decodes base64url JSON payloads", () => {
    const payload = {
      v: 2,
      serverId: "server-123",
      daemonPublicKeyB64: "pubkey",
      relay: { endpoint: "relay.paseo.sh:443" },
    };

    expect(decodeOfferFragmentPayload(encodeBase64UrlNoPadUtf8(JSON.stringify(payload)))).toEqual(
      payload,
    );
  });

  it("parses connection offers from QR-style URLs", () => {
    const offer = ConnectionOfferSchema.parse({
      v: 2,
      serverId: "server-123",
      daemonPublicKeyB64: "pubkey",
      relay: { endpoint: "relay.paseo.sh:443" },
    });
    const encoded = encodeBase64UrlNoPadUtf8(JSON.stringify(offer));

    expect(parseConnectionOfferFromUrl(`https://app.paseo.sh/#offer=${encoded}`)).toEqual(offer);
  });

  it("leaves relay TLS unset when absent", () => {
    expect(
      ConnectionOfferSchema.parse({
        v: 2,
        serverId: "server-123",
        daemonPublicKeyB64: "pubkey",
        relay: { endpoint: "relay.example.com:80" },
      }),
    ).toEqual({
      v: 2,
      serverId: "server-123",
      daemonPublicKeyB64: "pubkey",
      relay: { endpoint: "relay.example.com:80" },
    });
  });

  it("round-trips relay TLS in offers without rejecting extra relay fields", () => {
    const offer = ConnectionOfferSchema.parse({
      v: 2,
      serverId: "server-123",
      daemonPublicKeyB64: "pubkey",
      relay: { endpoint: "relay.example.com:443", useTls: true, extra: "future" },
    });
    const encoded = encodeBase64UrlNoPadUtf8(JSON.stringify(offer));

    expect(parseConnectionOfferFromUrl(`https://app.paseo.sh/#offer=${encoded}`)).toEqual({
      v: 2,
      serverId: "server-123",
      daemonPublicKeyB64: "pubkey",
      relay: { endpoint: "relay.example.com:443", useTls: true },
    });
  });

  it("returns null when the URL has no offer fragment", () => {
    expect(parseConnectionOfferFromUrl("https://app.paseo.sh/pair")).toBeNull();
  });

  it("keeps v: 2 encoding byte-identical to JSON base64url", () => {
    const v2 = ConnectionOfferV2Schema.parse({
      v: 2,
      serverId: "srv_legacy",
      daemonPublicKeyB64: "pubkey",
      relay: { endpoint: "relay.paseo.sh:443", useTls: true },
      minimumSecurityMode: "protected",
    });

    const encoded = encodeConnectionOffer(v2);
    expect(encoded).toBe(encodeBase64UrlNoPadUtf8(JSON.stringify(v2)));
    expect(parseConnectionOffer(decodeOfferFragmentPayload(encoded))).toEqual(v2);
  });

  it("encodes and parses v: 3 offers with routeId and optional security mode", () => {
    const v3 = ConnectionOfferV3Schema.parse({
      v: 3,
      serverId: "srv_123",
      daemonPublicKeyB64: "pubkey",
      relay: { endpoint: "relay.paseo.sh:443", useTls: true, routeId: VALID_ROUTE_ID },
      minimumSecurityMode: "protected",
    });

    const encoded = encodeConnectionOffer(v3);
    expect(parseConnectionOfferFromUrl(`https://app.paseo.sh/#offer=${encoded}`)).toEqual(v3);
    expect(ConnectionOfferSchema.parse(decodeOfferFragmentPayload(encoded))).toEqual(v3);
  });

  it.each(["", "srv_not_a_route", "rt-bad", `rt-${"A".repeat(52)}`, `rt-${"a".repeat(51)}`])(
    "rejects invalid v: 3 routeId %j",
    (badRouteId) => {
      const invalid = {
        v: 3,
        serverId: "srv_123",
        daemonPublicKeyB64: "pubkey",
        relay: { endpoint: "relay.paseo.sh:443", routeId: badRouteId },
      };
      expect(() => ConnectionOfferSchema.parse(invalid)).toThrow();
      expect(() => parseConnectionOffer(invalid)).toThrow();
    },
  );
});
