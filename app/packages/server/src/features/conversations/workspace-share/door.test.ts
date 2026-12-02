// A guest's connection, against a real share record: what it may say and what it is told.
import { EventEmitter } from "node:events";
import {
  WorkspaceShareHostFrameSchema,
  type WorkspaceShareHostFrame,
} from "@getpaseo/protocol/workspace-share";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createWorkspaceShareDoor } from "./door.js";
import { AGENT, shareFixture, type ShareFixture } from "./fixtures.js";

let f: ShareFixture;
beforeEach(async () => {
  f = await shareFixture();
});
afterEach(async () => {
  await f.dispose();
});

class Socket extends EventEmitter {
  readonly frames: WorkspaceShareHostFrame[] = [];
  closedWith: string | undefined;
  send(data: string) {
    // Every outgoing frame must satisfy the published schema.
    this.frames.push(WorkspaceShareHostFrameSchema.parse(JSON.parse(data)));
  }
  close(_code?: number, reason?: string) {
    if (this.closedWith !== undefined) return;
    this.closedWith = reason ?? "";
    this.emit("close");
  }
  push(frame: unknown) {
    this.emit("message", typeof frame === "string" ? frame : JSON.stringify(frame));
  }
  async next<T extends WorkspaceShareHostFrame["type"]>(type: `${T}`) {
    return vi.waitFor(() => {
      const found = this.frames.find((frame) => frame.type === type);
      if (!found) throw new Error(`no ${type}`);
      return found as Extract<WorkspaceShareHostFrame, { type: `${T}` }>;
    });
  }
}

const hello = (shareId: string, secret: string, name?: string) => ({
  type: "amble.workspace-share.hello",
  v: 1,
  shareId,
  secret,
  ...(name ? { name } : {}),
});

function open(first: unknown, door = createWorkspaceShareDoor({ service: f.service })) {
  const socket = new Socket();
  door.attach(socket, typeof first === "string" ? first : JSON.stringify(first));
  return socket;
}

async function connected() {
  const { parsed } = await f.invite();
  const socket = open(hello(parsed.shareId, parsed.secret, "Ada"));
  await socket.next("amble.workspace-share.snapshot");
  return { socket, ...parsed };
}

const prompt = (text: string, extra: Record<string, unknown> = {}) => ({
  type: "amble.workspace-share.prompt",
  text,
  ...extra,
});

describe("guest connection", () => {
  it("welcomes whoever presents the link's secret", async () => {
    const { socket, shareId, secret } = await connected();
    expect(socket.frames[0]).toMatchObject({
      type: "amble.workspace-share.welcome",
      title: "Login fix",
      workspaceLabel: "My app",
      guestName: "Ada",
    });
    // The same link works again, from anywhere.
    const again = open(hello(shareId, secret));
    await again.next("amble.workspace-share.welcome");
    expect(socket.closedWith).toBeUndefined();
  });

  it("takes a message and a new name", async () => {
    const { socket } = await connected();
    socket.push(prompt("hello"));
    await socket.next("amble.workspace-share.prompt_accepted");
    expect(f.state.turns).toHaveLength(1);
    socket.push({ type: "amble.workspace-share.set_name", name: "Grace" });
    await expect(socket.next("amble.workspace-share.renamed")).resolves.toMatchObject({
      guestName: "Grace",
    });
    socket.push({ type: "amble.workspace-share.ping" });
    expect(socket.closedWith).toBeUndefined();
  });

  it("says why a message was not taken, and stays open", async () => {
    const { socket } = await connected();
    f.agents.set(AGENT, { ...f.view(AGENT), pendingPermissions: 1 });
    socket.push(prompt("hello"));
    await expect(socket.next("amble.workspace-share.prompt_rejected")).resolves.toMatchObject({
      code: "WORKSPACE_SHARE_AGENT_BUSY",
    });
    expect(socket.closedWith).toBeUndefined();
  });

  it.each([
    ["choosing a model", prompt("x", { model: "opus" })],
    ["choosing a provider", prompt("x", { provider: "codex" })],
    ["choosing an account", prompt("x", { accountId: "other" })],
    ["choosing a permission mode", prompt("x", { modeId: "bypassPermissions" })],
    ["choosing thinking", prompt("x", { thinkingOptionId: "max" })],
    ["naming another chat", prompt("x", { agentId: "other-agent" })],
    ["attaching a file", prompt("x", { attachments: [] })],
    ["changing the model", { type: "amble.workspace-share.set_model", model: "opus" }],
    ["changing the mode", { type: "amble.workspace-share.set_mode", modeId: "default" }],
    ["answering a permission", { type: "amble.workspace-share.permission", behavior: "allow" }],
    ["reading a file", { type: "amble.workspace-share.read_file", path: "package.json" }],
    ["opening a terminal", { type: "amble.workspace-share.terminal" }],
    ["a daemon session message", { type: "session", message: { type: "fetch_agents_request" } }],
    ["an owner hello", { type: "hello", clientId: "x", clientType: "mobile", protocolVersion: 1 }],
    ["owner admission", { type: "lyre.owner.admit", credential: "x" }],
    ["a preview request", { type: "lyre.preview.link", credential: "x" }],
    ["a second hello", hello("share", "s".repeat(43))],
    ["text that is not JSON", "not json"],
    ["an oversized message", prompt("x".repeat(200_000))],
  ])("closes the connection for %s", async (_name, frame) => {
    const { socket } = await connected();
    socket.push(frame);
    await vi.waitFor(() => expect(socket.closedWith).toBe("WORKSPACE_SHARE_DENIED"));
    expect(f.state.turns).toEqual([]);
  });

  it.each([
    ["a message before hello", prompt("x")],
    ["a hello with extra fields", { ...hello("share", "s".repeat(43)), agentId: "a" }],
    ["a hello of another version", { ...hello("share", "s".repeat(43)), v: 2 }],
  ])("refuses %s", async (_name, frame) => {
    await f.invite();
    const socket = open(frame);
    await vi.waitFor(() => expect(socket.closedWith).toBe("WORKSPACE_SHARE_DENIED"));
    expect(f.state.turns).toEqual([]);
  });

  it("tells a wrong secret nothing but that the link does not work", async () => {
    const { parsed } = await f.invite();
    const socket = open(hello(parsed.shareId, "w".repeat(43)));
    await vi.waitFor(() => expect(socket.closedWith).toBe("WORKSPACE_SHARE_INVITATION_INVALID"));
    expect(socket.frames.map((frame) => frame.type)).toEqual(["amble.workspace-share.closed"]);
  });

  it("frees the place of a guest whose connection closes", async () => {
    const { socket } = await connected();
    expect((await f.service.list())[0]?.participants).toEqual(["Ada"]);
    socket.close();
    expect((await f.service.list())[0]?.participants).toEqual([]);
  });

  it("drops a guest who has gone silent, and keeps one who says it is there", async () => {
    const { parsed } = await f.invite();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const door = createWorkspaceShareDoor({ service: f.service });
      const silent = open(hello(parsed.shareId, parsed.secret), door);
      const present = open(hello(parsed.shareId, parsed.secret), door);
      await vi.waitFor(() => expect(present.frames.length).toBeGreaterThan(0));
      for (let minute = 0; minute < 6; minute += 1) {
        await vi.advanceTimersByTimeAsync(60_000);
        present.push({ type: "amble.workspace-share.ping" });
      }
      expect(silent.closedWith).toBe("WORKSPACE_SHARE_UNAVAILABLE");
      expect(present.closedWith).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ["revocation", async (shareId: string) => void (await f.service.revoke(shareId))],
    [
      "archiving the chat",
      async () => {
        f.agents.set(AGENT, { ...f.view(AGENT), archived: true });
        f.changed();
      },
    ],
  ])("is closed by %s and sends nothing afterwards", async (_name, end) => {
    const { socket, shareId } = await connected();
    await end(shareId);
    await vi.waitFor(() => expect(socket.closedWith).toBe("WORKSPACE_SHARE_ENDED"));
    const sent = socket.frames.length;
    expect(socket.frames.at(-1)).toEqual({
      type: "amble.workspace-share.closed",
      code: "WORKSPACE_SHARE_ENDED",
    });
    socket.push(prompt("anyone there?"));
    f.row({ type: "item", item: { type: "assistant_message", text: "later" } });
    f.changed();
    await new Promise((resolve) => setTimeout(resolve, 900));
    expect(socket.frames).toHaveLength(sent);
    expect(f.state.turns).toEqual([]);
  });
});
