import { describe, expect, test } from "vitest";
import { parseOwnerInvitation } from "@getpaseo/protocol/connection-offer";
import { clientPreviewInvitationLink } from "../../mobile-viewer/client-preview/invitation";
import {
  ownerInvitationLink,
  ownerLanInvitationLink,
  parseOwnerLanInvitationLink,
} from "./owner-invitation";

const invitation = JSON.stringify({
  kind: "amble-owner-v1",
  code: "123456",
  permissions: ["daemon.read"],
  offer: {
    serverId: "server-1",
    daemonPublicKeyB64: "key",
    relayEndpoint: "relay.paseo.sh:443",
    relayUseTls: true,
  },
});

describe("owner invitation links", () => {
  test("uses Amble's external pairing scheme for newly generated links", () => {
    expect(ownerInvitationLink(invitation)).toMatch(/^amble:\/\/pair#offer=/);
  });

  test("rejects a viewer invitation relabeled as a pairing offer", () => {
    const viewerLink = clientPreviewInvitationLink({
      code: "RHzoI9t8ewg-Os7ppeXcoipSFlx-MjsRpCKCdgTQ5C4",
      offer: {
        serverId: "srv_risz4VX7deSC",
        daemonPublicKeyB64: "I6zdvqTMkMUemiLiB/79KumnfHzldr5arpYUdQu7kkI=",
        relayEndpoint: "10.0.0.3:8787",
        relayUseTls: false,
      },
    });
    const relabeled = viewerLink.replace("amble://preview#invite=", "amble://pair#offer=");
    expect(relabeled).toMatch(/^amble:\/\/pair#offer=/);
    expect(() => parseOwnerInvitation(relabeled)).toThrow();
  });
});

test("complete LAN invitations round-trip through bounded owner-transferred links", () => {
  const lanInvitation = {
    kind: "amble-owner-lan-enrollment-v1",
    code: "123456",
    permissions: ["daemon.read"],
    offer: {
      kind: "amble-owner-lan-v1",
      serverId: "Host café",
      daemonPublicKeyB64: "A".repeat(43) + "=",
      endpoint: { address: "192.168.1.2", port: 6792 },
    },
  };
  const link = ownerLanInvitationLink(lanInvitation);
  expect(parseOwnerLanInvitationLink(link)).toEqual(lanInvitation);
  expect(ownerInvitationLink(link)).toBe(link);
  for (const bad of [
    "x".repeat(8193),
    "lyre://preview#invite=code",
    "lyre://owner-lan#invite=broken",
  ])
    expect(() => parseOwnerLanInvitationLink(bad)).toThrow();
  expect(() => ownerLanInvitationLink({ ...lanInvitation, code: "12" })).toThrow();
  expect(() => ownerLanInvitationLink({ ...lanInvitation, credential: "forbidden" })).toThrow();
});
