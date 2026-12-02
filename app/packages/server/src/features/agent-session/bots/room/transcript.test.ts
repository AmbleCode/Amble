import { describe, expect, it, vi } from "vitest";
import { SONG_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/song-creation";
import type { SongBotDocument } from "@getpaseo/protocol/song-bots";
import { formatAgentMessage } from "../../../../server/agent/agent-messages/index.js";
import type { AgentTimelineItem } from "../../../../server/agent/agent-sdk-types.js";
import {
  ROOM_TRANSCRIPT_WINDOW,
  createRoomTranscript,
  handoffTaskText,
  type RoomTranscriptPorts,
  type TranscriptRow,
} from "./transcript.js";

const label = (dotId: string) => ({
  [SONG_AGENT_DESCRIPTOR_LABEL]: JSON.stringify({
    version: 1,
    dotId,
    name: dotId,
    instructions: "x",
    createdAt: 1,
  }),
});
const bot = (id: string, name: string) =>
  ({ id, name, instructions: "i", spaceId: null }) as unknown as SongBotDocument["bots"][number];
const chat = (dotId: string, agentId: string, createdAt = 1) =>
  ({
    draftId: `d-${agentId}`,
    dotId,
    pageId: null,
    title: "t",
    createdAt,
    serverId: "host",
    workspaceId: "w",
    agentId,
  }) as unknown as SongBotDocument["chats"][number];

function document(): Pick<SongBotDocument, "bots" | "projects" | "chats"> {
  return {
    bots: [
      bot("coordinator-p", "Coordinator"),
      bot("research", "Research Bot"),
      bot("writer", "Writer"),
      bot("outsider", "Outsider"),
    ],
    projects: [
      { id: "p", name: "Room", spaceId: null, dotIds: ["research", "writer"] },
      { id: "q", name: "Other", spaceId: null, dotIds: ["outsider"] },
    ],
    chats: [chat("coordinator-p", "agent-coord"), chat("outsider", "agent-out")],
  };
}
const agents = [
  { agentId: "agent-coord", labels: {} },
  { agentId: "agent-research", labels: label("research") },
  { agentId: "agent-writer", labels: label("writer") },
  { agentId: "agent-out", labels: label("outsider") },
];
const t = (n: number) => new Date(Date.UTC(2026, 10, 23, 12, 0, n)).toISOString();
const row = (seq: number, item: AgentTimelineItem): TranscriptRow => ({
  seq,
  timestamp: t(seq),
  item,
});
const say = (seq: number, text: string) => row(seq, { type: "assistant_message", text });

function ports(over: Partial<RoomTranscriptPorts> & { rows?: Record<string, TranscriptRow[]> }) {
  const rows: Record<string, TranscriptRow[]> = over.rows ?? {
    "agent-coord": [say(1, "Plan: research then write.")],
    "agent-research": [say(2, "Found three sources.")],
    "agent-writer": [say(3, "Draft ready.")],
    "agent-out": [say(4, "SECRET from another room")],
  };
  const readTail = vi.fn(async (agentId: string) => ({
    rows: rows[agentId] ?? [],
    hasOlder: false,
  }));
  const value: RoomTranscriptPorts = {
    readDocument: async () => document(),
    agents: async () => agents,
    authorizeAgent: async () => true,
    readTail,
    ...over,
  };
  return { value, readTail };
}
const owner = { ownerAllowed: () => true };

describe("room transcript", () => {
  it("merges the room's Bots newest first, each entry attributed", async () => {
    const { value } = ports({});
    const result = await createRoomTranscript(value).read(owner, {
      action: "read",
      projectId: "p",
    });
    expect(result.entries.map((e) => `${e.botName}: ${e.text}`)).toEqual([
      "Writer: Draft ready.",
      "Research Bot: Found three sources.",
      "Coordinator: Plan: research then write.",
    ]);
    expect(result.members.map((m) => [m.name, m.role, m.readable])).toEqual([
      ["Coordinator", "coordinator", true],
      ["Research Bot", "member", true],
      ["Writer", "member", true],
    ]);
  });

  it("never reads or shows a Bot outside the room", async () => {
    const { value, readTail } = ports({});
    const result = await createRoomTranscript(value).read(owner, {
      action: "read",
      projectId: "p",
    });
    expect(readTail.mock.calls.map((c) => c[0]).sort()).toEqual([
      "agent-coord",
      "agent-research",
      "agent-writer",
    ]);
    expect(JSON.stringify(result)).not.toContain("SECRET");
  });

  it("does not read an agent whose own label names another Bot, even when a chat links it", async () => {
    const mislinked = {
      ...(await ports({}).value.readDocument()),
      chats: [chat("research", "agent-out")],
    };
    const { value, readTail } = ports({ readDocument: async () => mislinked });
    const result = await createRoomTranscript(value).read(owner, {
      action: "read",
      projectId: "p",
    });
    expect(readTail.mock.calls.map((c) => c[0])).not.toContain("agent-out");
    expect(JSON.stringify(result)).not.toContain("SECRET");
  });

  it("is a grouping only: a conversation the Owner does not hold is skipped, not widened", async () => {
    const { value, readTail } = ports({
      authorizeAgent: async (id) => id !== "agent-writer",
    });
    const result = await createRoomTranscript(value).read(owner, {
      action: "read",
      projectId: "p",
    });
    expect(readTail.mock.calls.map((c) => c[0])).not.toContain("agent-writer");
    expect(result.entries.map((e) => e.botName)).not.toContain("Writer");
    expect(result.members.find((m) => m.name === "Writer")?.readable).toBe(false);
  });

  it("refuses a Viewer before reading anything", async () => {
    const { value, readTail } = ports({});
    const readDocument = vi.spyOn(value, "readDocument");
    await expect(
      createRoomTranscript(value).read(
        { ownerAllowed: () => false },
        { action: "read", projectId: "p" },
      ),
    ).rejects.toMatchObject({ code: "DENIED" });
    expect(readDocument).not.toHaveBeenCalled();
    expect(readTail).not.toHaveBeenCalled();
  });

  it("refuses when authority ends while reading, and returns nothing", async () => {
    let allowed = true;
    const { value } = ports({
      readTail: async () => {
        allowed = false;
        return { rows: [say(1, "x")], hasOlder: false };
      },
    });
    await expect(
      createRoomTranscript(value).read(
        { ownerAllowed: () => allowed },
        { action: "read", projectId: "p" },
      ),
    ).rejects.toMatchObject({ code: "DENIED" });
  });

  it("drops a Bot whose conversation is revoked during the read", async () => {
    let calls = 0;
    const { value } = ports({
      authorizeAgent: async (id) => {
        calls += 1;
        // Held at the start; the writer's conversation is gone at the final check.
        return !(id === "agent-writer" && calls > 3);
      },
    });
    const result = await createRoomTranscript(value).read(owner, {
      action: "read",
      projectId: "p",
    });
    expect(result.entries.map((e) => e.botName)).not.toContain("Writer");
  });

  it("rejects an unknown project, a bad cursor and an out-of-range limit", async () => {
    const service = createRoomTranscript(ports({}).value);
    await expect(service.read(owner, { action: "read", projectId: "zzz" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(
      service.read(owner, { action: "read", projectId: "p", cursor: "not-a-cursor" }),
    ).rejects.toMatchObject({ code: "INVALID" });
    await expect(
      service.read(owner, { action: "read", projectId: "p", limit: 1000 }),
    ).rejects.toMatchObject({ code: "INVALID" });
    await expect(
      service.read(owner, { action: "read", projectId: "p", extra: true }),
    ).rejects.toMatchObject({ code: "INVALID" });
  });

  it("reports an unreadable Bots document as unavailable, not as an empty room", async () => {
    const { value } = ports({
      readDocument: async () => {
        throw new Error("boom");
      },
    });
    await expect(
      createRoomTranscript(value).read(owner, { action: "read", projectId: "p" }),
    ).rejects.toMatchObject({ code: "UNAVAILABLE" });
  });

  it("paginates with a cursor and loses nothing at a page edge", async () => {
    const many = Array.from({ length: 7 }, (_, i) => say(i + 1, `m${i + 1}`));
    const { value } = ports({
      rows: { "agent-coord": many, "agent-research": [say(4, "same second")] },
    });
    const service = createRoomTranscript(value);
    const seen: string[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 10; page += 1) {
      const result = await service.read(owner, {
        action: "read",
        projectId: "p",
        limit: 3,
        ...(cursor ? { cursor } : {}),
      });
      expect(result.entries.length).toBeLessThanOrEqual(3);
      seen.push(...result.entries.map((e) => e.text));
      if (!result.nextCursor) break;
      cursor = result.nextCursor;
    }
    expect(seen.sort()).toEqual(["m1", "m2", "m3", "m4", "m5", "m6", "m7", "same second"].sort());
    expect(new Set(seen).size).toBe(seen.length);
  });

  it("shows hand-offs from a room Bot, with sender and target, and hides a sender outside the room", async () => {
    const handoffText = (from: string, task: string) =>
      formatAgentMessage({
        id: `m-${from}`,
        source: { kind: "agent-message", agentId: from },
        text: `Handoff from X (agent ${from}, hop 1).\nTask: ${task}\nReply in your own conversation. Ask the person if you are unsure.`,
      });
    const { value } = ports({
      rows: {
        "agent-writer": [
          row(1, { type: "user_message", text: handoffText("agent-research", "Draft the intro") }),
          row(2, { type: "user_message", text: handoffText("agent-out", "SECRET ask") }),
        ],
      },
    });
    const result = await createRoomTranscript(value).read(owner, {
      action: "read",
      projectId: "p",
    });
    expect(result.entries).toHaveLength(1);
    expect(result.entries[0]).toMatchObject({
      kind: "handoff",
      botName: "Research Bot",
      toBotName: "Writer",
      text: "Draft the intro",
    });
    expect(JSON.stringify(result)).not.toContain("SECRET");
  });

  it("shows the projected form of a delivered hand-off too", async () => {
    const { value } = ports({
      rows: {
        "agent-writer": [
          row(1, {
            type: "tool_call",
            callId: "c",
            name: "agent_message",
            status: "completed",
            error: null,
            detail: { type: "plain_text", text: "t" },
            agentMessage: {
              event: "message",
              sender: { id: "agent-research" },
              text: "Handoff from X (agent agent-research, hop 1).\nTask: Check dates\nConstraints: none",
            },
          } as AgentTimelineItem),
        ],
      },
    });
    const result = await createRoomTranscript(value).read(owner, {
      action: "read",
      projectId: "p",
    });
    expect(result.entries[0]).toMatchObject({ kind: "handoff", text: "Check dates" });
  });

  it("shows the Owner's own messages and refused hand-offs, and skips everything else", async () => {
    const { value } = ports({
      rows: {
        "agent-research": [
          row(1, { type: "user_message", text: "Please look into pricing" }),
          row(2, { type: "reasoning", text: "thinking" }),
          row(3, { type: "notification", level: "warning", message: "Handoff refused: nope." }),
          row(4, { type: "notification", level: "info", message: "Needs your input: secret?" }),
          row(5, { type: "error", message: "boom" }),
        ],
      },
    });
    const result = await createRoomTranscript(value).read(owner, {
      action: "read",
      projectId: "p",
    });
    expect(result.entries.map((e) => [e.kind, e.text]).toReversed()).toEqual([
      ["owner", "Please look into pricing"],
      ["notice", "Handoff refused: nope."],
    ]);
  });

  it("bounds each message and says so", async () => {
    const { value } = ports({ rows: { "agent-coord": [say(1, "x".repeat(9000))] } });
    const result = await createRoomTranscript(value).read(owner, {
      action: "read",
      projectId: "p",
    });
    expect(result.entries[0]!.text.length).toBeLessThanOrEqual(4001);
    expect(result.entries[0]!.truncated).toBe(true);
  });

  it("reads a bounded window of each conversation and reports it as limited", async () => {
    const { value, readTail } = ports({
      readTail: async () => ({ rows: [say(1, "x")], hasOlder: true }),
    });
    const result = await createRoomTranscript(value).read(owner, {
      action: "read",
      projectId: "p",
    });
    expect(result.windowLimited).toBe(true);
    void readTail;
    const spy = vi.fn(async () => ({ rows: [], hasOlder: false }));
    await createRoomTranscript(ports({ readTail: spy }).value).read(owner, {
      action: "read",
      projectId: "p",
    });
    expect(spy).toHaveBeenCalledWith(expect.any(String), ROOM_TRANSCRIPT_WINDOW);
  });

  it("leaves a gap, not a failure, when one conversation cannot be read", async () => {
    const { value } = ports({
      readTail: async (id) => {
        if (id === "agent-research") throw new Error("gone");
        return { rows: [say(1, `from ${id}`)], hasOlder: false };
      },
    });
    const result = await createRoomTranscript(value).read(owner, {
      action: "read",
      projectId: "p",
    });
    expect(result.entries).toHaveLength(2);
    expect(result.windowLimited).toBe(true);
    expect(result.members.find((member) => member.botId === "research")?.readable).toBe(false);
  });

  it("reports an unloaded conversation the host holds no copy of as unreadable, not as empty", async () => {
    const { value } = ports({
      readTail: async (id) =>
        id === "agent-writer"
          ? { rows: [], hasOlder: false, unavailable: true }
          : { rows: [say(1, `from ${id}`)], hasOlder: false },
    });
    const result = await createRoomTranscript(value).read(owner, {
      action: "read",
      projectId: "p",
    });
    const readable = Object.fromEntries(result.members.map((m) => [m.botId, m.readable]));
    expect(readable).toEqual({ "coordinator-p": true, research: true, writer: false });
    expect(result.entries.map((entry) => entry.botId)).not.toContain("writer");
  });

  it("keeps a loaded conversation with no messages yet readable", async () => {
    const { value } = ports({
      rows: { "agent-coord": [], "agent-research": [], "agent-writer": [] },
    });
    const result = await createRoomTranscript(value).read(owner, {
      action: "read",
      projectId: "p",
    });
    expect(result.entries).toEqual([]);
    expect(result.members.every((member) => member.readable)).toBe(true);
  });
});

describe("handoffTaskText", () => {
  it("takes the task out of a host-formatted hand-off and leaves other text alone", () => {
    expect(
      handoffTaskText(
        "Handoff from A (agent x, hop 1).\nTask: do a\nthing\nConstraints: c\nAnswer as: s\nReply in your own conversation. Ask the person if you are unsure.",
      ),
    ).toBe("do a\nthing");
    expect(handoffTaskText("  hello ")).toBe("hello");
  });
});
