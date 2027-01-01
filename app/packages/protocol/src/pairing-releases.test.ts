import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ConnectionOfferV2Schema, parseOwnerInvitation } from "./connection-offer.js";
import { FULL_ACCESS_PERMISSIONS } from "./daemon-permissions.js";
import { invitationPermissions, isSameInvitationGrant } from "./invitation-permissions.js";
import { OWNER_V1_EMIT } from "./lyre-wire-names.js";

/** Written by scripts/record-pairing-releases.mjs from each release tag. Never edit one by hand. */
interface Release {
  release: string;
  permissions: string[];
  enrollmentKinds: string[];
  enrollmentKeys: string[];
  codeOmits: string[];
}

const folder = new URL("../fixtures/pairing/", import.meta.url);
const releases = readdirSync(folder).map(
  (name) => JSON.parse(readFileSync(new URL(name, folder), "utf8")) as Release,
);

it("covers every release from the first public one", () => {
  expect(releases.map((item) => item.release)).toEqual(
    expect.arrayContaining(["v0.2.4", "v0.2.5", "v0.2.6", "v0.2.7", "v0.2.8", "v0.2.9"]),
  );
});

describe.each(releases)("$release", (release) => {
  it("app can read a code this computer makes", () => {
    // A new permission fails here until a code leaves it out (invitation-permissions.ts).
    const named = invitationPermissions(FULL_ACCESS_PERMISSIONS);
    expect(named.filter((name) => !release.permissions.includes(name))).toEqual([]);
    expect(release.enrollmentKinds).toContain(OWNER_V1_EMIT);
    // Released apps reject an enrollment block with a field they do not know.
    const fields = Object.keys(ConnectionOfferV2Schema.shape.enrollment.unwrap().shape);
    expect(fields.filter((field) => !release.enrollmentKeys.includes(field))).toEqual([]);
  });

  it("computer's code and reply are accepted by this app", () => {
    const granted = release.permissions.filter((name) => name !== "app.share");
    const offer = {
      v: 2,
      serverId: "srv_fixture",
      daemonPublicKeyB64: "A".repeat(43) + "=",
      relay: { endpoint: "relay.amblecode.com:443", useTls: true },
      enrollment: {
        kind: release.enrollmentKinds[0],
        code: "123456",
        permissions: granted.filter((name) => !release.codeOmits.includes(name)),
      },
    };
    const encoded = Buffer.from(JSON.stringify(offer)).toString("base64url");
    const invitation = parseOwnerInvitation(`https://app.amblecode.com/#offer=${encoded}`);
    expect(isSameInvitationGrant(granted, invitation.permissions)).toBe(true);
  });
});
