import { expect, test } from "vitest";
import {
  decodeTeamComputerLink,
  decodeTeamInvite,
  encodeTeamInvite,
  TEAM_COMPUTER_LINK_PREFIX,
} from "./team-member.js";

const encode = (link: object) =>
  TEAM_COMPUTER_LINK_PREFIX + encodeURIComponent(JSON.stringify(link));
const key = (fill: number) => Buffer.alloc(32, fill).toString("base64");
const relay = {
  serverId: "host-1",
  daemonPublicKeyB64: key(1),
  relayEndpoint: "relay.example.test:443",
  relayUseTls: true,
};
const lan = {
  kind: "lyre-owner-lan-v1",
  serverId: "host-1",
  daemonPublicKeyB64: key(1),
  endpoint: { address: "192.168.1.20", port: 6000 },
};

test("a computer link names exactly one computer", () => {
  expect(decodeTeamComputerLink(encode({ label: "Desk", lan })).label).toBe("Desk");
  for (const other of [{ serverId: "mallory" }, { daemonPublicKeyB64: key(2) }])
    expect(() =>
      decodeTeamComputerLink(encode({ label: "Desk", relay, lan: { ...lan, ...other } })),
    ).toThrow("TEAM_COMPUTER_LINK_INVALID");
});

test("an invite link carries a team code and optionally a computer, and nothing else", () => {
  const code = "11111111-1111-4111-8111-111111111111";
  expect(decodeTeamInvite(encodeTeamInvite({ code }))).toEqual({ code });
  const value = encodeTeamInvite({ code, computer: { label: "Bürö", relay } });
  expect(value).toMatch(/^[A-Za-z0-9_-]+$/);
  expect(decodeTeamInvite(value).computer?.label).toBe("Bürö");
  const extra = Buffer.from(JSON.stringify({ code, role: "owner" })).toString("base64url");
  for (const bad of ["", "not base64!", extra, "a".repeat(8001)])
    expect(() => decodeTeamInvite(bad)).toThrow("TEAM_INVITE_LINK_INVALID");
});
