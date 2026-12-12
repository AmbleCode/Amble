import { afterEach, expect, test, vi } from "vitest";
import type { TeamComputerLink, TeamProofContext } from "@getpaseo/protocol/team-member";
import { openTeamSession, type TeamSessionInput } from "./team-session";

const key = Buffer.alloc(32, 1).toString("base64");
const link: TeamComputerLink = {
  label: "Desk",
  relay: {
    serverId: "host-1",
    daemonPublicKeyB64: key,
    relayEndpoint: "relay.test:443",
    relayUseTls: true,
  } as TeamComputerLink["relay"],
};
const context: TeamProofContext = {
  purpose: "team-member-admission",
  hostId: "host-1",
  daemonPublicKeyB64: key,
  orgId: "11111111-1111-4111-8111-111111111111",
  challenge: "c".repeat(64),
};
const chats = [{ chatId: "a", title: "Fix", projectName: "App", level: "read" as const }];

function computer(challenge: TeamProofContext = context) {
  const sent: Array<{ type: string }> = [];
  let receive: (data: string) => void = () => {};
  const closed = vi.fn();
  const say = (frame: object) => queueMicrotask(() => receive(JSON.stringify(frame)));
  const channel = {
    send: async (data: string) => {
      const frame = JSON.parse(data) as { type: string };
      sent.push(frame);
      if (frame.type === "amble.team-member.hello" || frame.type === "amble.team-member.renew")
        say({ type: "amble.team-member.challenge", context: challenge });
      if (frame.type === "amble.team-member.prove") say({ type: "amble.team-member.ready", chats });
    },
    message: (listener: (data: string) => void) => {
      receive = listener;
      return () => {};
    },
    closed: () => () => {},
    close: closed,
  };
  const input: TeamSessionInput = {
    ports: { open: async () => channel },
    link,
    prove: vi.fn(async () => "a".repeat(64)),
    ended: vi.fn(),
    renewMs: 1000,
  };
  return { input, sent, say, closed };
}

afterEach(() => {
  vi.useRealTimers();
});

test("proves membership to the named computer, lists chats and opens one", async () => {
  const { input, say } = computer();
  const session = await openTeamSession(input);
  expect(session.chats).toEqual(chats);
  const opened = session.open("a");
  say({ type: "amble.team-member.opened", chatId: "a", invitation: "amble://shared-chat#x" });
  await expect(opened).resolves.toBe("amble://shared-chat#x");
});

test("never proves itself to a computer other than the one in the link", async () => {
  for (const other of [
    { ...context, hostId: "host-2" },
    { ...context, daemonPublicKeyB64: "x" },
  ]) {
    const { input } = computer(other);
    await expect(openTeamSession(input)).rejects.toThrow("TEAM_ACCESS_DENIED");
    expect(input.prove).not.toHaveBeenCalled();
  }
});

test("renews while open and reports the end", async () => {
  vi.useFakeTimers();
  const { input, sent, say, closed } = computer();
  const session = await openTeamSession(input);
  await vi.advanceTimersByTimeAsync(1000);
  expect(input.prove).toHaveBeenCalledTimes(2);
  say({ type: "amble.team-member.closed", code: "TEAM_ACCESS_ENDED" });
  await vi.advanceTimersByTimeAsync(5000);
  expect(input.ended).toHaveBeenCalledTimes(1);
  expect(closed).toHaveBeenCalled();
  expect(sent.filter((frame) => frame.type === "amble.team-member.renew")).toHaveLength(1);
  await expect(session.open("a")).rejects.toThrow("TEAM_ACCESS_DENIED");
});

test("fails against a computer that does not offer teams", async () => {
  const { input, say } = computer();
  input.ports = {
    open: async () => {
      const channel = await computer().input.ports.open(link.relay!);
      let receive: (data: string) => void = () => {};
      return {
        ...channel,
        message: (listener: (data: string) => void) => {
          receive = listener;
          return () => {};
        },
        send: async () => queueMicrotask(() => receive('{"type":"lyre.owner.error"}')),
      };
    },
  };
  void say;
  await expect(openTeamSession(input)).rejects.toThrow("TEAM_ACCESS_DENIED");
});

test("a link whose routes name two computers cannot borrow the other one's challenge", async () => {
  // The channel is the LAN one; the challenge names the relay computer.
  const { input } = computer();
  input.link = {
    ...link,
    lan: {
      kind: "lyre-owner-lan-v1",
      serverId: "mallory",
      daemonPublicKeyB64: Buffer.alloc(32, 2).toString("base64"),
      endpoint: { address: "192.168.1.66", port: 1 },
    } as TeamComputerLink["lan"],
  };
  await expect(openTeamSession(input)).rejects.toThrow("TEAM_ACCESS_DENIED");
  expect(input.prove).not.toHaveBeenCalled();
});

test("stays connected when a renewal cannot reach the account service, not when it is refused", async () => {
  vi.useFakeTimers();
  const { input, sent } = computer();
  await openTeamSession(input);
  vi.mocked(input.prove).mockRejectedValueOnce(new Error("TEAM_ACCESS_UNAVAILABLE"));
  await vi.advanceTimersByTimeAsync(1000);
  expect(input.ended).not.toHaveBeenCalled();
  vi.mocked(input.prove).mockRejectedValueOnce(new Error("TEAM_ACCESS_DENIED"));
  await vi.advanceTimersByTimeAsync(1000);
  expect(input.ended).toHaveBeenCalledTimes(1);
  expect(sent.filter((frame) => frame.type === "amble.team-member.prove")).toHaveLength(1);
});
