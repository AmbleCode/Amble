// The app's guest connection against a stand-in computer that checks every message it is sent.
import { createHash, createHmac } from "node:crypto";
import {
  encodeWorkspaceShareLink,
  WorkspaceShareGuestFrameSchema,
  WorkspaceShareHostFrameSchema,
  workspaceShareLanProofMessage,
  type WorkspaceShareGuestFrame,
} from "@getpaseo/protocol/workspace-share";
import { describe, expect, it, vi } from "vitest";
import { openGuestSession, type GuestChannel, type GuestPorts } from "./guest-client";
import { createGuestChat, joinSharedChat, type GuestChatState } from "./guest-controller";
import { guestLanProof } from "./guest-lan-proof";
import { createSavedChats, type SavedSharedChat } from "./saved-chats";
import { toolBlocks } from "./tool-view";

const relay = {
  serverId: "host-1",
  daemonPublicKeyB64: "a".repeat(43) + "=",
  relayEndpoint: "relay.example:443",
  relayUseTls: true,
};
const secret = "s".repeat(43);
const link = (expiresAt = Date.now() + 60_000) =>
  encodeWorkspaceShareLink({ shareId: "share", secret, expiresAt, relay });

interface Connection {
  sent: WorkspaceShareGuestFrame[];
  push(frame: unknown): void;
  drop(): void;
}

/** What the stand-in refuses: the whole connection, or one message. */
interface Answers {
  /** What the welcome says about the link; older computers say nothing. */
  mode?: "view" | "send";
  refuse?: () => string | undefined;
  reject?: () => string | undefined;
}

function stand(answers: Answers = {}) {
  const connections: Connection[] = [];
  const open = async (): Promise<GuestChannel> => {
    let toGuest: (data: string) => void = () => {};
    let onClose = () => {};
    const push = (frame: unknown) => queueMicrotask(() => toGuest(JSON.stringify(frame)));
    const connection: Connection = { sent: [], push, drop: () => onClose() };
    connections.push(connection);
    return {
      message(listener) {
        toGuest = listener;
        return () => {};
      },
      closed(listener) {
        onClose = listener;
        return () => {};
      },
      close: vi.fn(),
      async send(data) {
        const frame = WorkspaceShareGuestFrameSchema.parse(JSON.parse(data));
        connection.sent.push(frame);
        if (frame.type === "amble.workspace-share.hello") {
          const refused = answers.refuse?.();
          if (refused) {
            push({ type: "amble.workspace-share.closed", code: refused });
            return;
          }
          const welcome = WorkspaceShareHostFrameSchema.parse({
            type: "amble.workspace-share.welcome",
            workspaceLabel: "My app",
            title: "Login fix",
            status: "idle",
            expiresAt: Date.now() + 60_000,
            guestName: frame.name ?? "Guest 1",
            ...(answers.mode ? { mode: answers.mode } : {}),
          });
          push(welcome);
          push({
            type: "amble.workspace-share.snapshot",
            items: [{ type: "assistant_message", text: "Hel" }],
          });
        }
        if (frame.type === "amble.workspace-share.prompt") {
          const rejected = answers.reject?.();
          push(
            rejected
              ? { type: "amble.workspace-share.prompt_rejected", code: rejected }
              : { type: "amble.workspace-share.prompt_accepted" },
          );
        }
      },
    };
  };
  const ports: GuestPorts = { open };
  const last = () => connections.at(-1)!;
  return { ports, connections, last };
}

function memory() {
  let value: string | null = null;
  return createSavedChats({
    read: async () => value,
    write: async (next) => {
      value = next;
    },
  });
}

async function joined(host = stand()) {
  const chats = memory();
  const saved = await joinSharedChat(host.ports, chats, link(), "Ada");
  const states: GuestChatState[] = [];
  const chat = createGuestChat(host.ports, chats, saved, (state) => states.push(state));
  const latest = () => states.at(-1)!;
  await vi.waitFor(() => expect(latest().items).toHaveLength(1));
  return { host, chats, saved, chat, states, latest };
}

describe("joining by link", () => {
  it("checks the link works, then keeps it with the chosen name", async () => {
    const host = stand();
    const chats = memory();
    const saved = await joinSharedChat(host.ports, chats, ` ${link()} `, " Ada ");
    expect(saved).toMatchObject({ shareId: "share", secret, title: "Login fix", name: "Ada" });
    await expect(chats.list()).resolves.toHaveLength(1);
    expect(host.last().sent[0]).toEqual({
      type: "amble.workspace-share.hello",
      v: 1,
      shareId: "share",
      secret,
      name: "Ada",
    });
  });

  it("tries a link past its first end time, which the owner may have renewed", async () => {
    const host = stand();
    await expect(joinSharedChat(host.ports, memory(), link(Date.now() - 1))).resolves.toBeDefined();
  });

  it("keeps nothing for text that is not a link, or a link the computer refuses", async () => {
    const chats = memory();
    const host = stand({ refuse: () => "WORKSPACE_SHARE_INVITATION_INVALID" });
    await expect(joinSharedChat(host.ports, chats, "not a link")).rejects.toThrow(
      "WORKSPACE_SHARE_INVITATION_INVALID",
    );
    expect(host.connections).toHaveLength(0);
    await expect(joinSharedChat(host.ports, chats, link())).rejects.toThrow(
      "WORKSPACE_SHARE_INVITATION_INVALID",
    );
    await expect(chats.list()).resolves.toEqual([]);
  });

  it("sends nothing when no route reaches the computer", async () => {
    const ports: GuestPorts = { open: async () => Promise.reject(new Error("offline")) };
    await expect(openGuestSession(ports, { shareId: "share", secret, relay })).rejects.toThrow(
      "WORKSPACE_SHARE_UNAVAILABLE",
    );
  });

  it("hands the link's secret to the route so a browser can prove it on the local network", async () => {
    const open = vi.fn(async () => Promise.reject(new Error("offline")));
    await expect(openGuestSession({ open }, { shareId: "share", secret, relay })).rejects.toThrow(
      "WORKSPACE_SHARE_UNAVAILABLE",
    );
    expect(open).toHaveBeenCalledWith(relay, secret);
  });

  it("proves the link with the message the sharing computer checks", async () => {
    const expected = createHmac("sha256", createHash("sha256").update(secret).digest())
      .update(workspaceShareLanProofMessage("host"))
      .digest("base64url");
    await expect(guestLanProof(secret, "host")).resolves.toBe(expected);
  });

  it("gives up on a computer that does not answer as a sharing computer", async () => {
    const host = stand();
    const { open } = host.ports;
    host.ports.open = async (route) => {
      const channel = await open(route);
      return {
        ...channel,
        send: async () => host.last().push({ type: "lyre.identity.denied" }),
      };
    };
    await expect(openGuestSession(host.ports, { shareId: "share", secret, relay })).rejects.toThrow(
      "WORKSPACE_SHARE_UNAVAILABLE",
    );
  });
});

describe("a joined chat", () => {
  it("folds live rows into the history and shows who is here", async () => {
    const { host, chat, latest } = await joined();
    const { push } = host.last();
    push({
      type: "amble.workspace-share.item",
      item: { type: "assistant_message", text: "lo" },
    });
    push({ type: "amble.workspace-share.participants", names: ["Ada", "Grace"] });
    push({ type: "amble.workspace-share.something_newer" });
    push({ type: "amble.workspace-share.status", status: "working", expiresAt: 5 });
    await vi.waitFor(() => expect(latest().status).toBe("working"));
    expect(latest()).toMatchObject({
      phase: "ready",
      items: [{ type: "assistant_message", text: "Hello" }],
      people: ["Ada", "Grace"],
      expiresAt: 5,
      name: "Ada",
    });
    chat.stop();
  });

  it("replaces the history when the computer sends it again, in parts", async () => {
    const { host, chat, latest } = await joined();
    const { push } = host.last();
    push({
      type: "amble.workspace-share.snapshot",
      items: [{ type: "user_message", text: "one" }],
    });
    push({
      type: "amble.workspace-share.snapshot_more",
      items: [{ type: "user_message", text: "two" }],
    });
    await vi.waitFor(() => expect(latest().items).toHaveLength(2));
    expect(latest().items).toMatchObject([{ text: "one" }, { text: "two" }]);
    chat.stop();
  });

  it("sends one message at a time and reports why one was not taken", async () => {
    let reject: string | undefined;
    const { chat, latest, host } = await joined(stand({ reject: () => reject }));
    await expect(chat.send("hello")).resolves.toBe(true);
    reject = "WORKSPACE_SHARE_AGENT_BUSY";
    await expect(chat.send("again")).resolves.toBe(false);
    expect(latest()).toMatchObject({ problem: reject, sending: false, phase: "ready" });
    expect(
      host.last().sent.filter((frame) => frame.type === "amble.workspace-share.prompt"),
    ).toHaveLength(2);
    chat.stop();
  });

  it("asks for a new name and keeps the one the computer accepted", async () => {
    const { chat, host, chats, latest } = await joined();
    chat.rename("Grace");
    expect(host.last().sent.at(-1)).toEqual({
      type: "amble.workspace-share.set_name",
      name: "Grace",
    });
    host.last().push({ type: "amble.workspace-share.renamed", guestName: "Grace 2" });
    await vi.waitFor(() => expect(latest().name).toBe("Grace 2"));
    await vi.waitFor(async () => expect((await chats.list())[0]?.name).toBe("Grace 2"));
    chat.stop();
  });

  it.each([
    ["WORKSPACE_SHARE_ENDED", "ended"],
    ["WORKSPACE_SHARE_EXPIRED", "expired"],
  ] as const)("clears what was read on %s", async (code, phase) => {
    const { chat, host, chats, latest } = await joined();
    host.last().push({ type: "amble.workspace-share.closed", code });
    await vi.waitFor(() => expect(latest().phase).toBe(phase));
    expect(latest().items).toEqual([]);
    await expect(chat.send("more")).resolves.toBe(false);
    await vi.waitFor(async () => expect((await chats.list())[0]?.ended).toBe(phase));
    // A link that is over is no use to anyone, so its secret is not kept.
    expect((await chats.list())[0]?.secret).toBe("");
    chat.stop();
  });

  it("reconnects after a lost connection with the same link and name", async () => {
    const { chat, host, latest } = await joined();
    const before = host.connections.length;
    host.last().drop();
    await vi.waitFor(() => expect(latest().phase).toBe("offline"));
    await vi.waitFor(() => expect(host.connections.length).toBe(before + 1), { timeout: 3000 });
    await vi.waitFor(() => expect(latest().phase).toBe("ready"));
    expect(host.last().sent[0]).toMatchObject({ secret, name: "Ada" });
    chat.stop();
  });

  it("keeps trying while the link is full, and says so", async () => {
    let refuse: string | undefined;
    const host = stand({ refuse: () => refuse });
    const chats = memory();
    const saved = await joinSharedChat(host.ports, chats, link());
    refuse = "WORKSPACE_SHARE_GUESTS_FULL";
    const states: GuestChatState[] = [];
    const chat = createGuestChat(host.ports, chats, saved, (state) => states.push(state));
    await vi.waitFor(() =>
      expect(states.at(-1)).toMatchObject({ phase: "offline", problem: refuse }),
    );
    chat.stop();
  });

  it("stays ended when the computer refuses the saved link", async () => {
    const host = stand({ refuse: () => "WORKSPACE_SHARE_ENDED" });
    const states: GuestChatState[] = [];
    const chats = memory();
    const saved: SavedSharedChat = {
      shareId: "share",
      secret,
      relay,
      workspaceLabel: "w",
      title: "t",
      expiresAt: Date.now() + 1000,
    };
    await chats.save(saved);
    const chat = createGuestChat(host.ports, chats, saved, (state) => states.push(state));
    await vi.waitFor(() => expect(states.at(-1)?.phase).toBe("ended"));
    chat.stop();
  });

  it("says it is still there while connected", async () => {
    const host = stand();
    host.ports.pingMs = 10;
    const session = await openGuestSession(host.ports, { shareId: "share", secret, relay });
    await vi.waitFor(() =>
      expect(host.last().sent).toContainEqual({ type: "amble.workspace-share.ping" }),
    );
    session.close();
  });
});

describe("tool calls", () => {
  const tool = {
    type: "tool" as const,
    callId: "c",
    name: "Bash",
    status: "failed" as const,
    summary: "cat .env",
  };

  it("show the command, its output and why it failed", () => {
    expect(
      toolBlocks({
        ...tool,
        detail: {
          kind: "shell",
          command: "cat .env",
          exitCode: 1,
          output: { lines: ["KEY=value", "more"], truncated: true },
        },
        error: "boom",
      }),
    ).toEqual([
      { id: "command", lines: ["$ cat .env"], truncated: false },
      { id: "output", lines: ["KEY=value", "more"], truncated: true },
      { id: "exit", lines: ["exit 1"], truncated: false },
      { id: "error", lines: ["boom"], truncated: false },
    ]);
  });

  it.each([
    [{ kind: "read", path: "a", content: { lines: ["inside"], truncated: false } }, "inside"],
    [{ kind: "edit", path: "a", diff: { lines: ["+new"], truncated: false } }, "+new"],
    [{ kind: "fetch", url: "u", result: { lines: ["page"], truncated: false } }, "page"],
    [{ kind: "other", output: { lines: ["raw"], truncated: false } }, "raw"],
    [{ kind: "plan", text: "step one" }, "step one"],
  ])("show what a %j call holds", (detail, shown) => {
    const blocks = toolBlocks({ ...tool, detail: detail as GuestDetail });
    expect(blocks.flatMap((block) => block.lines)).toContain(shown);
  });
});

type GuestDetail = Parameters<typeof toolBlocks>[0]["detail"];

// Spec rule SL-13 (app/docs/shared-chat.md): a view-only link reads, and the app sends nothing.
describe("a view-only link", () => {
  it("is marked view only from the welcome, and an older computer's silence means it can send", async () => {
    const view = await joined(stand({ mode: "view" }));
    expect(view.latest().viewOnly).toBe(true);
    view.chat.stop();
    const older = await joined(stand());
    expect(older.latest().viewOnly).toBe(false);
    older.chat.stop();
  });

  it("sends no message, whatever the screen asks", async () => {
    const { chat, host, latest } = await joined(stand({ mode: "view" }));
    await expect(chat.send("hello")).resolves.toBe(false);
    expect(host.last().sent.some((frame) => frame.type === "amble.workspace-share.prompt")).toBe(
      false,
    );
    expect(latest()).toMatchObject({ sending: false, phase: "ready" });
    chat.stop();
  });

  it("keeps reading live rows", async () => {
    const { chat, host, latest } = await joined(stand({ mode: "view" }));
    host.last().push({
      type: "amble.workspace-share.item",
      item: { type: "assistant_message", text: "lo" },
    });
    await vi.waitFor(() => expect(latest().items).toHaveLength(1));
    expect(latest().items).toMatchObject([{ text: "Hello" }]);
    chat.stop();
  });
});
