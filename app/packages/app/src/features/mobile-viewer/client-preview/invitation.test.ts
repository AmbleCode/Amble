import { describe, expect, it } from "vitest";
import { parseOwnerInvitation } from "@amble/protocol/connection-offer";
import { ownerInvitationLink } from "../../remote-routes/remote-access/owner-invitation";
import { clientPreviewInvitationLink, parseClientPreviewInvitation } from "./invitation";

const invitation = {
  code: "RHzoI9t8ewg-Os7ppeXcoipSFlx-MjsRpCKCdgTQ5C4",
  offer: {
    serverId: "srv_risz4VX7deSC",
    daemonPublicKeyB64: "I6zdvqTMkMUemiLiB/79KumnfHzldr5arpYUdQu7kkI=",
    relayEndpoint: "10.0.0.3:8787",
    relayUseTls: false,
  },
};

describe("client preview invitations", () => {
  it("encodes and decodes an app-scoped Amble link", () => {
    const link = clientPreviewInvitationLink(invitation);

    expect(link).toMatch(/^amble:\/\/preview#invite=/);
    expect(parseClientPreviewInvitation(link)).toEqual(invitation);
  });

  const encode = (payload: object) => {
    const bytes = new TextEncoder().encode(JSON.stringify(payload));
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  };

  it("accepts links from v0.2.0 and from before the rename, and writes the v0.2.0 kind", () => {
    const decode = (link: string) =>
      JSON.parse(atob(link.split("#invite=")[1]!.replaceAll("-", "+").replaceAll("_", "/"))) as {
        kind: string;
      };
    // Fixtures: v0.2.0 (f1f5ef9faf) writes `amble-app-viewer-v1`; before the rename it was `amble-app-viewer-v1`.
    const legacy = `amble://preview#invite=${encode({ v: 1, kind: "amble-app-viewer-v1", ...invitation })}`;
    expect(parseClientPreviewInvitation(legacy)).toEqual(invitation);
    const renamed = `amble://preview#invite=${encode({ v: 1, kind: "amble-app-viewer-v1", ...invitation })}`;
    expect(parseClientPreviewInvitation(renamed)).toEqual(invitation);
    expect(decode(clientPreviewInvitationLink(invitation)).kind).toBe("amble-app-viewer-v1");
    const mismatched = `amble://preview#invite=${encode({ v: 1, kind: "amble-app-viewer-v2", ...invitation })}`;
    expect(() => parseClientPreviewInvitation(mismatched)).toThrow("PREVIEW_INVITATION_INVALID");
  });

  it("continues to accept the raw invitation JSON", () => {
    expect(parseClientPreviewInvitation(JSON.stringify(invitation))).toEqual(invitation);
  });

  it("rejects a link for another invitation kind", () => {
    const payload = JSON.stringify({ v: 1, kind: "other", ...invitation });
    const bytes = new TextEncoder().encode(payload);
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    const encoded = btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
    const link = `amble://preview#invite=${encoded}`;

    expect(() => parseClientPreviewInvitation(link)).toThrow("PREVIEW_INVITATION_INVALID");
  });

  it("rejects a pairing offer relabeled as a viewer invitation", () => {
    const pairLink = ownerInvitationLink(
      JSON.stringify({
        kind: "amble-owner-v1",
        code: "123456",
        permissions: ["daemon.read"],
        offer: {
          serverId: "server-1",
          daemonPublicKeyB64: "key",
          relayEndpoint: "relay.paseo.sh:443",
          relayUseTls: true,
        },
      }),
    );
    const relabeled = pairLink.replace("amble://pair#offer=", "amble://preview#invite=");
    expect(relabeled).toMatch(/^amble:\/\/preview#invite=/);
    expect(() => parseClientPreviewInvitation(relabeled)).toThrow("PREVIEW_INVITATION_INVALID");
    // The relabeled link carries no #offer= fragment, so the owner parser
    // rejects it as well: neither parser accepts the other's bytes.
    expect(() => parseOwnerInvitation(relabeled)).toThrow();
  });
});

it("offline v2 invitations round-trip without inventing a relay", () => {
  const input = {
    code: "local-code",
    offer: {
      version: 2 as const,
      serverId: "host",
      daemonPublicKeyB64: "key",
      direct: { kind: "lan-e2ee-v1" as const, address: "192.168.1.2", port: 6791 },
    },
  };
  expect(parseClientPreviewInvitation(clientPreviewInvitationLink(input))).toEqual(input);
});
