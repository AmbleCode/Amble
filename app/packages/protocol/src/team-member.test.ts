import { expect, test } from "vitest";
import { decodeTeamComputerLink, TEAM_COMPUTER_LINK_PREFIX } from "./team-member.js";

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
  kind: "amble-owner-lan-v1",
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
