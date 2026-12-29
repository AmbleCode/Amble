import { decodeTeamInvite, encodeTeamComputerLink } from "@getpaseo/protocol/team-member";
import { beforeEach, expect, test, vi } from "vitest";
import {
  addTeamComputer,
  holdTeamInvite,
  offerFor,
  readTeamInvite,
  rememberOffer,
  teamComputerLinks,
  teamInviteLink,
} from "./invite-store";

const stored = vi.hoisted(() => new Map<string, string>());
vi.mock("@/storage/legacy-key-storage", () => ({
  default: {
    getItem: async (key: string) => stored.get(key) ?? null,
    setItem: async (key: string, value: string) => void stored.set(key, value),
    removeItem: async (key: string) => void stored.delete(key),
  },
}));

const code = "11111111-1111-4111-8111-111111111111";
const computer = {
  label: "Desk",
  lan: {
    kind: "lyre-owner-lan-v1" as const,
    serverId: "s1",
    daemonPublicKeyB64: Buffer.alloc(32, 1).toString("base64"),
    endpoint: { address: "192.168.1.20", port: 6000 },
  },
};

beforeEach(() => stored.clear());

test("reads back its own link, and a bare code from an older app", () => {
  expect(readTeamInvite(teamInviteLink(code))).toEqual({ code });
  expect(readTeamInvite(` ${code.toUpperCase()} `)).toEqual({ code });
  expect(readTeamInvite("https://example.com/join#member=nonsense")).toBeNull();
  expect(readTeamInvite("hello")).toBeNull();
});

test("refuses to hold something that is not an invite", async () => {
  await expect(holdTeamInvite("nonsense")).rejects.toThrow();
  expect(stored.size).toBe(0);
  const value = teamInviteLink(code).split("#member=")[1]!;
  await holdTeamInvite(value);
  expect(decodeTeamInvite(value).code).toBe(code);
});

test("lists a computer once, and offers only on the computer it was meant for", async () => {
  await addTeamComputer(computer);
  await addTeamComputer({ ...computer, label: "Desk again" });
  expect(await teamComputerLinks()).toEqual([
    encodeTeamComputerLink({ ...computer, label: "Desk again" }),
  ]);
  await rememberOffer("i1", { serverId: "s1", level: "send", projectIds: ["p1"] });
  expect(await offerFor("i1", "s1")).toEqual({ level: "send", projectIds: ["p1"] });
  expect(await offerFor("i1", "s2")).toBeNull();
});
