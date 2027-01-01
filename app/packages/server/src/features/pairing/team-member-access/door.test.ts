// A teammate's connection end to end against the real grant store, admission and shared chats.
import { randomUUID } from "node:crypto";
import {
  TeamMemberHostFrameSchema,
  decodeTeamComputerLink,
  type TeamMemberHostFrame,
} from "@getpaseo/protocol/team-member";
import { parseWorkspaceShareLink } from "@getpaseo/protocol/workspace-share";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  AGENT,
  guestPort,
  settled,
  shareFixture,
  WORKSPACE,
  type ShareFixture,
} from "../../conversations/workspace-share/fixtures.js";
import { closeTestSnapshots, PairingSnapshot } from "../client-identity/testing.js";
import { composeTeamMemberAccess } from "./compose.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const org = randomUUID();
const account = randomUUID();
const ownerId = randomUUID();
const memberRef = randomUUID();
const proof = "a".repeat(64);
let f: ShareFixture;
let home: string;
let member = true;
let switchOn = true;
let access: ReturnType<typeof composeTeamMemberAccess>;

beforeEach(async () => {
  f = await shareFixture();
  home = createTempDirSync("team-door-", { cleanup: "manual" });
  member = true;
  switchOn = true;
  access = composeTeamMemberAccess({
    pairings: new PairingSnapshot(home),
    hostId: "host-1",
    daemonPublicKeyB64: "key",
    enabled: async () => switchOn,
    verify: async (context) => ({
      ...context,
      accountId: account,
      memberRef,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      member,
      entitled: true,
    }),
    ports: {
      chats: async () => [
        { id: AGENT, title: "Login fix", workspaceId: WORKSPACE },
        { id: "other", title: "Private", workspaceId: "workspace-2" },
        { id: "inner", title: "Helper", workspaceId: WORKSPACE, internal: true },
      ],
      workspaceProject: async (id) =>
        id === WORKSPACE
          ? { projectId: "p1", projectName: "App" }
          : { projectId: "p2", projectName: "Secret" },
      shares: f.service,
      routes: () => f.state.routes,
      computerName: () => "Desk",
    },
  });
});
afterEach(async () => {
  access.close();
  closeTestSnapshots();
  removeTempDirSync(home);
  await f.dispose();
});

async function share(level: "off" | "read" | "send" = "read") {
  await access.owner.run({ kind: "link", orgId: org, ownerId });
  return access.owner.run({
    kind: "set",
    accountId: account,
    memberRef,
    label: "Sam",
    revision: null,
    chats: { level, projectIds: ["p1"], chatIds: [] },
  });
}

function connect() {
  const frames: TeamMemberHostFrame[] = [];
  const listeners = new Map<string, (...args: unknown[]) => void>();
  let closed = false;
  const socket = {
    send: (data: string) => void frames.push(TeamMemberHostFrameSchema.parse(JSON.parse(data))),
    close: () => {
      closed = true;
      listeners.get("close")?.();
    },
    on: (event: string, listener: (...args: unknown[]) => void) =>
      void listeners.set(event, listener),
  };
  access.door.attach(socket, JSON.stringify({ type: "amble.team-member.hello", v: 1 }));
  const say = (frame: object) => listeners.get("message")?.(JSON.stringify(frame));
  const next = async <T extends TeamMemberHostFrame["type"]>(type: T) => {
    await settled(() => frames.some((frame) => frame.type === type));
    const at = frames.findIndex((frame) => frame.type === type);
    return frames.splice(at, 1)[0] as Extract<TeamMemberHostFrame, { type: T }>;
  };
  const enter = async () => {
    const { context } = await next("amble.team-member.challenge");
    say({ type: "amble.team-member.prove", context, proof });
    return next("amble.team-member.ready");
  };
  const open = async (chatId = AGENT) => {
    say({ type: "amble.team-member.open", chatId });
    const { invitation } = await next("amble.team-member.opened");
    const link = parseWorkspaceShareLink(invitation);
    const port = guestPort();
    const guest = await f.service.join(
      { shareId: link.shareId, secret: link.secret, name: "Owner" },
      port,
    );
    guest.start();
    return { guest, port, link };
  };
  return { frames, say, next, enter, open, isClosed: () => closed };
}

describe("a teammate's connection", () => {
  it("lists only the chats in the granted project", async () => {
    await share();
    const ready = await connect().enter();
    expect(ready.chats).toEqual([
      { chatId: AGENT, title: "Login fix", projectName: "App", level: "read" },
    ]);
  });

  it("refuses a chat outside the grant, whatever id is asked for", async () => {
    await share("send");
    const connection = connect();
    await connection.enter();
    for (const chatId of ["other", "inner", "missing"]) {
      connection.say({ type: "amble.team-member.open", chatId });
      await expect(connection.next("amble.team-member.refused")).resolves.toMatchObject({ chatId });
    }
  });

  it("never offers a Bot's chat inside a granted project", async () => {
    await share("send");
    f.agents.set(AGENT, { ...f.view(AGENT), managed: true });
    const connection = connect();
    expect((await connection.enter()).chats).toEqual([]);
    connection.say({ type: "amble.team-member.open", chatId: AGENT });
    await connection.next("amble.team-member.refused");
  });

  it("lets a reader read and not send, under the name the owner gave", async () => {
    await share("read");
    const connection = connect();
    await connection.enter();
    const { guest, port } = await connection.open();
    expect(guest.mode).toBe("view");
    await expect(guest.prompt("hi")).rejects.toThrow("WORKSPACE_SHARE_DENIED");
    await settled(() => port.of("amble.workspace-share.welcome").length > 0);
    expect(port.of("amble.workspace-share.welcome")[0]!.guestName).toBe("Sam");
    guest.rename("Owner");
    expect(port.of("amble.workspace-share.renamed")[0]!.guestName).toBe("Sam");
  });

  it("cuts the chat off and stops the teammate's turn when the owner removes them", async () => {
    await share("send");
    const connection = connect();
    await connection.enter();
    const { guest, port } = await connection.open();
    await guest.prompt("run the tests");
    await access.owner.run({ kind: "revoke", accountId: account });
    await settled(() => port.codes.length > 0 && f.state.stopped.length > 0);
    expect(port.codes).toEqual(["WORKSPACE_SHARE_ENDED"]);
    expect(connection.isClosed()).toBe(true);
    await expect(guest.prompt("again")).rejects.toThrow();
    expect(
      (
        await connect()
          .enter()
          .catch(() => null)
      )?.chats,
    ).toBeUndefined();
  });

  it("keeps one person to three connections and counts their opens together", async () => {
    await share("send");
    const connections = [connect(), connect(), connect()];
    for (const connection of connections) await connection.enter();
    const fourth = connect();
    await fourth.enter();
    expect(connections[0]!.isClosed()).toBe(true);
    expect(connections[1]!.isClosed()).toBe(false);
    for (let count = 0; count < 20; count += 1) {
      fourth.say({ type: "amble.team-member.open", chatId: "missing" });
      await fourth.next("amble.team-member.refused");
    }
    connections[1]!.say({ type: "amble.team-member.open", chatId: "missing" });
    await settled(() => connections[1]!.isClosed());
  });

  it("closes the chat when the teammate's connection goes", async () => {
    await share("send");
    const connection = connect();
    await connection.enter();
    const { link, port } = await connection.open();
    connection.say({ type: "amble.team-member.unknown" });
    await settled(() => port.codes.length > 0);
    await expect(
      f.service.join({ shareId: link.shareId, secret: link.secret }, guestPort()),
    ).rejects.toThrow("WORKSPACE_SHARE_INVITATION_INVALID");
  });

  it("closes a removed member at the next renewal", async () => {
    await share();
    const connection = connect();
    await connection.enter();
    member = false;
    connection.say({ type: "amble.team-member.renew" });
    const { context } = await connection.next("amble.team-member.challenge");
    connection.say({ type: "amble.team-member.prove", context, proof });
    await settled(connection.isClosed);
  });

  it("leaves the owner's own link for the same chat alone", async () => {
    await share();
    await f.invite();
    const connection = connect();
    await connection.enter();
    await connection.open();
    expect(await f.service.list()).toHaveLength(2);
  });

  it("closes on anything before the proof", async () => {
    await share();
    const connection = connect();
    connection.say({ type: "amble.team-member.open", chatId: AGENT });
    await settled(connection.isClosed);
  });
});

describe("refusals from the security review", () => {
  it("lets anonymous peers neither use up challenges nor hold the door shut", async () => {
    await share();
    for (let i = 0; i < 40; i++) {
      const stranger = connect();
      await stranger.next("amble.team-member.challenge");
      if (i % 2) stranger.say({ type: "amble.team-member.bad" });
    }
    await expect(connect().enter()).resolves.toMatchObject({ chats: [{ chatId: AGENT }] });
  });

  it("keeps an admitted teammate renewing while strangers arrive", async () => {
    await share();
    const connection = connect();
    await connection.enter();
    for (let i = 0; i < 40; i++) connect();
    connection.say({ type: "amble.team-member.renew" });
    const { context } = await connection.next("amble.team-member.challenge");
    connection.say({ type: "amble.team-member.prove", context, proof });
    await connection.open();
    expect(connection.isClosed()).toBe(false);
  });

  it("cuts off a peer that opens chats in a loop", async () => {
    await share();
    const connection = connect();
    await connection.enter();
    for (let i = 0; i < 21; i++) {
      connection.say({ type: "amble.team-member.open", chatId: "missing" });
      if (i < 20) await connection.next("amble.team-member.refused");
    }
    await settled(connection.isClosed);
  });

  it("admits one connection per invitation, so passing it on lets nobody else in", async () => {
    await share();
    const connection = connect();
    await connection.enter();
    const { link } = await connection.open();
    await expect(
      f.service.join({ shareId: link.shareId, secret: link.secret }, guestPort()),
    ).rejects.toThrow("WORKSPACE_SHARE_GUESTS_FULL");
  });

  it("marks the chat as a guest's turn while their message runs", async () => {
    await share("send");
    const connection = connect();
    await connection.enter();
    const { guest } = await connection.open();
    expect(f.service.isGuestTurn(AGENT)).toBe(false);
    await guest.prompt("run the tests");
    expect(f.service.isGuestTurn(AGENT)).toBe(true);
    // Removing them does not hand the tools back while their turn is still stopping.
    await access.owner.run({ kind: "revoke", accountId: account });
    expect(f.service.isGuestTurn(AGENT)).toBe(true);
  });
});

describe("the owner's requests", () => {
  it("gives out a computer link that holds no credential, only while shared", async () => {
    expect((await access.owner.run({ kind: "get" })).computerLink).toBeNull();
    const state = await share();
    const link = decodeTeamComputerLink(state.computerLink!);
    expect(link.label).toBe("Desk");
    expect(state.computerLink).not.toMatch(/secret|token/i);
    expect((await access.owner.run({ kind: "unlink" })).computerLink).toBeNull();
  });

  it("refuses an edit made against an older state", async () => {
    await share();
    await expect(share()).rejects.toThrow("TEAM_ACCESS_STALE");
  });
});

describe("with Team switched off", () => {
  it("gives nothing: no linking, no grant, no computer link", async () => {
    switchOn = false;
    await expect(access.owner.run({ kind: "link", orgId: org, ownerId })).rejects.toThrow(
      "TEAM_ACCESS_OFF",
    );
    await expect(share()).rejects.toThrow("TEAM_ACCESS_OFF");
    expect((await access.owner.run({ kind: "get" })).computerLink).toBeNull();
  });

  it("refuses a teammate who was granted before it was turned off", async () => {
    await share("send");
    switchOn = false;
    await expect(connect().enter()).rejects.toThrow();
  });

  it("closes a connected teammate at the next renewal", async () => {
    await share("send");
    const connection = connect();
    await connection.enter();
    switchOn = false;
    connection.say({ type: "amble.team-member.renew" });
    const { context } = await connection.next("amble.team-member.challenge");
    connection.say({ type: "amble.team-member.prove", context, proof });
    await settled(connection.isClosed);
  });

  it("still lets the owner remove a person and unlink", async () => {
    await share();
    switchOn = false;
    const revoked = await access.owner.run({ kind: "revoke", accountId: account });
    expect(revoked.people).toEqual([]);
    expect((await access.owner.run({ kind: "unlink" })).orgId).toBeNull();
  });
});
