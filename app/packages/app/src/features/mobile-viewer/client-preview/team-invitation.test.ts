import { expect, test } from "vitest";
import { formatTeamInviteExpiry, teamInvitationLink } from "./team-invitation";

const offer = {
  serverId: "server-1",
  daemonPublicKeyB64: "key",
  relayEndpoint: "relay.paseo.sh:443",
  relayUseTls: true,
} as const;

test("team link encodes code, team, expiry, and offer", () => {
  const link = teamInvitationLink({
    code: "team-code",
    teamId: "team-1",
    expiresAt: 1_700_086_400_000,
    offer: { ...offer },
  });
  expect(link.startsWith("amble://preview#teaminvite=")).toBe(true);
  const encoded = link.slice(link.indexOf("#teaminvite=") + "#teaminvite=".length);
  const payload = JSON.parse(
    new TextDecoder().decode(
      Uint8Array.from(atob(encoded.replaceAll("-", "+").replaceAll("_", "/")), (c) =>
        c.charCodeAt(0),
      ),
    ),
  );
  expect(payload).toMatchObject({
    v: 1,
    kind: "amble-team-viewer-v1",
    code: "team-code",
    teamId: "team-1",
    expiresAt: 1_700_086_400_000,
  });
  expect(payload.offer).toEqual({ ...offer });
});

test("team link rejects invalid payloads", () => {
  expect(() =>
    teamInvitationLink({ code: "", teamId: "t", expiresAt: 5, offer: { ...offer } }),
  ).toThrow();
});

test("expiry formats relative and absolute parts and fails closed", () => {
  const now = 1_700_000_000_000;
  expect(formatTeamInviteExpiry(now + 60_000, now)).toMatch(/^Expires in 1 minute · /);
  expect(formatTeamInviteExpiry(now + 23 * 3_600_000, now)).toMatch(/^Expires in 23 hours · /);
  expect(formatTeamInviteExpiry(now + 24 * 3_600_000, now)).toMatch(/^Expires in 1 day · /);
  expect(formatTeamInviteExpiry(now - 1, now)).toMatch(/^Expired · /);
  expect(formatTeamInviteExpiry(Number.NaN, now)).toMatch(/^Expired · /);
});
