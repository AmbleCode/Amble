import { describe, expect, test } from "vitest";
import { IdentityOperationSchema } from "./client-identity.js";
import { ServerInfoStatusPayloadSchema } from "./messages.js";
import {
  OwnerAccountEnrollRequestSchema,
  OwnerAccountEnrollmentSchema,
  AuthenticatedOwnerLanOfferSchema,
  OwnerOverlayOfferSchema,
  OwnerReadySchema,
  OwnerManagementRequestSchema,
  OwnerManagementResponseSchema,
} from "./remote-access.js";

test("paired facts are opt-in and remain optional on list responses", () => {
  const request = {
    type: "lyre.owner.manage",
    action: "list",
    credential: "c",
    accessToken: "a".repeat(20),
  };
  expect(OwnerManagementRequestSchema.parse(request)).toEqual(request);
  expect(
    OwnerManagementRequestSchema.parse({ ...request, includePairingFacts: true }),
  ).toMatchObject({ includePairingFacts: true });
  const response = {
    type: "lyre.owner.managed",
    action: "list",
    serverId: "host",
    principals: [{ id: "p", label: "Phone" }],
    users: [],
  };
  expect(OwnerManagementResponseSchema.parse(response)).toEqual(response);
  expect(
    OwnerManagementResponseSchema.parse({
      ...response,
      principals: [
        { ...response.principals[0], pairedBy: "This computer", pairedAt: 1, lastSeenAt: 2 },
      ],
    }),
  ).toMatchObject({ principals: [{ pairedBy: "This computer", pairedAt: 1, lastSeenAt: 2 }] });
});

describe("owner management permission choices", () => {
  test("approve may name the permissions a new device gets, and old approvals stay valid", () => {
    const plain = {
      type: "lyre.owner.manage",
      action: "approve",
      credential: "c",
      label: "Laptop",
    };
    expect(OwnerManagementRequestSchema.parse(plain)).toEqual(plain);
    const chosen = { ...plain, permissions: ["daemon.read", "workspace.read"] };
    expect(OwnerManagementRequestSchema.parse(chosen)).toEqual(chosen);
    expect(() => OwnerManagementRequestSchema.parse({ ...plain, permissions: [] })).toThrow();
  });

  test("a host lists the permissions it can grant for a new device", () => {
    const ask = { type: "lyre.owner.manage", action: "permissions", credential: "c" };
    expect(OwnerManagementRequestSchema.parse(ask)).toEqual(ask);
    const listed = {
      type: "lyre.owner.managed",
      action: "permissions",
      permissions: ["daemon.read", "workspace.read"],
    };
    expect(OwnerManagementResponseSchema.parse(listed)).toEqual(listed);
    expect(() =>
      OwnerManagementResponseSchema.parse({ ...listed, permissions: [] }),
    ).toThrow();
  });

  test("server info advertises chosen invitation permissions and stays parseable", () => {
    expect(
      ServerInfoStatusPayloadSchema.parse({
        status: "server_info",
        serverId: "host",
        features: { deviceInvitationPermissions: true },
      }),
    ).toMatchObject({ features: { deviceInvitationPermissions: true } });
  });
});

const request = {
  type: "lyre.owner.account",
  accessToken: "account-token-abcdefghijklmnopqrstuvwxyz",
  identity: { signature: "A".repeat(86) + "==" },
  deviceModel: "Reviewer phone",
};
const relayOffer = {
  serverId: "srv_host",
  daemonPublicKeyB64: "A".repeat(43) + "=",
  relayEndpoint: "relay.example.test:443",
  relayUseTls: true,
};

describe("account-authorized owner admission wire contract", () => {
  test("owner.account is a declared identity operation", () => {
    expect(IdentityOperationSchema.parse("owner.account")).toBe("owner.account");
    expect(() => IdentityOperationSchema.parse("owner.unknown")).toThrow();
  });
  test("enrollment request is strict and bounds the token", () => {
    expect(OwnerAccountEnrollRequestSchema.parse(request)).toEqual(request);
    expect(() => OwnerAccountEnrollRequestSchema.parse({ ...request, extra: true })).toThrow();
    expect(() =>
      OwnerAccountEnrollRequestSchema.parse({ ...request, accessToken: "short" }),
    ).toThrow();
    expect(() =>
      OwnerAccountEnrollRequestSchema.parse({ ...request, accessToken: "with space and stuff" }),
    ).toThrow();
  });
  test("enrollment response carries the credential and optional relay link", () => {
    const enrollment = {
      principalId: "principal-1",
      label: "Reviewer phone",
      credential: "credential",
      permissions: ["daemon.read", "workspace.read"],
    };
    expect(OwnerAccountEnrollmentSchema.parse(enrollment)).toEqual(enrollment);
    expect(OwnerAccountEnrollmentSchema.parse({ ...enrollment, relayOffer }).relayOffer).toEqual(
      relayOffer,
    );
    expect(OwnerAccountEnrollmentSchema.parse({ ...enrollment, relayOffer: null }).relayOffer).toBe(
      null,
    );
    expect(() => OwnerAccountEnrollmentSchema.parse({ ...enrollment, permissions: [] })).toThrow();
  });
  test("relay endpoints are limited to host:port shapes before any dial", () => {
    const enrollment = {
      principalId: "principal-1",
      label: "Reviewer phone",
      credential: "credential",
      permissions: ["daemon.read", "workspace.read"],
    };
    for (const relayEndpoint of [
      "https://user:pass@host/path",
      "relay.example.test:443/path",
      "host with spaces:443",
    ]) {
      expect(() =>
        OwnerAccountEnrollmentSchema.parse({
          ...enrollment,
          relayOffer: { ...relayOffer, relayEndpoint },
        }),
      ).toThrow();
    }
    expect(
      OwnerAccountEnrollmentSchema.parse({
        ...enrollment,
        relayOffer: { ...relayOffer, relayEndpoint: "[::1]:443" },
      }).relayOffer?.relayEndpoint,
    ).toBe("[::1]:443");
  });
});

describe("authenticated overlay route metadata", () => {
  const overlayOffer = {
    kind: "amble-owner-overlay-v1",
    serverId: relayOffer.serverId,
    daemonPublicKeyB64: relayOffer.daemonPublicKeyB64,
    endpoint: { address: "100.101.102.103", port: 6792 },
  };
  test("only shared-range or private numeric endpoints are accepted", () => {
    expect(OwnerOverlayOfferSchema.parse(overlayOffer)).toEqual(overlayOffer);
    for (const address of [
      "100.63.255.255",
      "100.128.0.0",
      "172.32.0.1",
      "169.254.1.1",
      "127.0.0.1",
      "8.8.8.8",
      "0.0.0.0",
      "100.101.102.999",
      "fd7a:115c:a1e0::1",
    ])
      expect(() =>
        OwnerOverlayOfferSchema.parse({ ...overlayOffer, endpoint: { address, port: 6792 } }),
      ).toThrow();
    expect(
      OwnerOverlayOfferSchema.parse({
        ...overlayOffer,
        endpoint: { address: "100.64.0.0", port: 65535 },
      }).endpoint.address,
    ).toBe("100.64.0.0");
    // ADR-0323: an owner-chosen VPN adapter may use an RFC 1918 address.
    for (const address of ["10.147.17.5", "172.16.0.9", "192.168.191.20"])
      expect(
        OwnerOverlayOfferSchema.parse({ ...overlayOffer, endpoint: { address, port: 6792 } })
          .endpoint.address,
      ).toBe(address);
  });
  test("ready metadata carries or withdraws the overlay route additively", () => {
    expect(OwnerReadySchema.parse({ type: "lyre.owner.ready" })).toEqual({
      type: "lyre.owner.ready",
    });
    expect(OwnerReadySchema.parse({ type: "lyre.owner.ready", overlayOffer }).overlayOffer).toEqual(
      overlayOffer,
    );
    expect(
      OwnerReadySchema.parse({ type: "lyre.owner.ready", overlayOffer: null }).overlayOffer,
    ).toBeNull();
    expect(() =>
      OwnerReadySchema.parse({
        type: "lyre.owner.ready",
        overlayOffer: { ...overlayOffer, kind: "amble-owner-lan-v1" },
      }),
    ).toThrow();
  });
});

describe("authenticated LAN route metadata", () => {
  const lanOffer = {
    kind: "amble-owner-lan-v1",
    serverId: relayOffer.serverId,
    daemonPublicKeyB64: relayOffer.daemonPublicKeyB64,
    endpoint: { address: "192.168.1.20", port: 6792 },
  };
  test("accepts only private numeric LAN endpoints", () => {
    expect(AuthenticatedOwnerLanOfferSchema.parse(lanOffer)).toEqual(lanOffer);
    for (const address of ["100.101.102.103", "8.8.8.8", "0.0.0.0", "192.168.1.999"])
      expect(() =>
        AuthenticatedOwnerLanOfferSchema.parse({
          ...lanOffer,
          endpoint: { address, port: 6792 },
        }),
      ).toThrow();
  });
  test("server info carries or withdraws the LAN route additively", () => {
    expect(
      ServerInfoStatusPayloadSchema.parse({
        status: "server_info",
        serverId: relayOffer.serverId,
        authenticatedLanOffer: lanOffer,
      }).authenticatedLanOffer,
    ).toEqual(lanOffer);
    expect(
      ServerInfoStatusPayloadSchema.parse({
        status: "server_info",
        serverId: relayOffer.serverId,
        authenticatedLanOffer: null,
      }).authenticatedLanOffer,
    ).toBeNull();
  });
});
