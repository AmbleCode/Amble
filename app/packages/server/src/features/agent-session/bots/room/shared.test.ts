import { describe, expect, it, vi } from "vitest";
import { BOT_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/bot-creation";
import type { BotDocument } from "@getpaseo/protocol/bots";
import { ROOM_RECIPIENTS_MAX, ROOM_SEND_RATE_MAX } from "@getpaseo/protocol/bot-room";
import type { AgentTimelineItem } from "../../../../server/agent/agent-sdk-types.js";
import { formatRoomPrompt, isPassReply, roomPromptText } from "./prompt.js";
import { createRoomShared, RoomError, type RoomSharedPorts } from "./shared.js";
import type { TranscriptRow } from "./transcript.js";

const label = (dotId: string) => ({
  [BOT_AGENT_DESCRIPTOR_LABEL]: JSON.stringify({
    version: 1,
    dotId,
    name: dotId,
    instructions: "x",
    createdAt: 1,
  }),
});
const bot = (id: string, name: string) =>
  ({ id, name, instructions: "i", spaceId: null }) as unknown as BotDocument["bots"][number];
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
  }) as unknown as BotDocument["chats"][number];

function document(): Pick<BotDocument, "bots" | "projects" | "chats"> {
  return {
    bots: [
      bot("coordinator-p", "Coordinator"),
      bot("research", "Research Bot"),
      bot("writer", "Writer"),
      bot("outsider", "Outsider"),
    ],
    projects: [
      { id: "p", name: "Launch", spaceId: null, dotIds: ["research", "writer"] },
      { id: "q", name: "Other", spaceId: null, dotIds: ["outsider"] },
    ],
    chats: [chat("coordinator-p", "agent-coord")],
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
const prompt = (text: string) => formatRoomPrompt({ roomName: "Launch", text });

function ports(over: Partial<RoomSharedPorts> & { rows?: Record<string, TranscriptRow[]> } = {}) {
  const rows: Record<string, TranscriptRow[]> = over.rows ?? {};
  const sent: Array<{ agentId: string; prompt: string; messageId: string }> = [];
  const readTail = vi.fn(async (agentId: string) => ({
    rows: rows[agentId] ?? [],
    hasOlder: false,
  }));
  const sendToAgent = vi.fn(
    async (input: { agentId: string; prompt: string; messageId: string }) => {
      sent.push(input);
      const list = rows[input.agentId] ?? [];
      list.push(row(list.length + 1, { type: "user_message", text: input.prompt }));
      rows[input.agentId] = list;
    },
  );
  const value: RoomSharedPorts = {
    readDocument: async () => document(),
    agents: async () => agents,
    authorizeAgent: async () => true,
    readTail,
    isWorking: () => false,
    sendToAgent,
    now: () => 1_000_000,
    ...over,
  };
  return { value, readTail, sendToAgent, sent, rows };
}
const owner = { ownerAllowed: () => true };

describe("shared room prompt", () => {
  it("keeps only the Owner text visible and recognizes PASS", () => {
    const text = prompt("Draft the launch note.");
    expect(roomPromptText(text)).toBe("Draft the launch note.");
    expect(roomPromptText("ordinary owner message")).toBeNull();
    expect(isPassReply("PASS")).toBe(true);
    expect(isPassReply("Pass: not mine")).toBe(true);
    expect(isPassReply("Passed along the draft")).toBe(false);
  });
});

describe("shared room", () => {
  it("delivers one Owner message to each Bots own conversation and reports working", async () => {
    const { value, sendToAgent, sent } = ports({
      rows: {
        "agent-research": [row(1, { type: "assistant_message", text: "Earlier work." })],
      },
    });
    value.isWorking = (agentId) => agentId === "agent-research" || agentId === "agent-writer";
    const result = await createRoomShared(value).execute(owner, {
      action: "send",
      projectId: "p",
      text: "Draft the launch note.",
    });
    expect(sent.map((s) => s.agentId).sort()).toEqual([
      "agent-coord",
      "agent-research",
      "agent-writer",
    ]);
    expect(sent.every((s) => s.prompt.includes("Draft the launch note."))).toBe(true);
    expect(sent.every((s) => roomPromptText(s.prompt) === "Draft the launch note.")).toBe(true);
    expect(new Set(sent.map((s) => s.messageId)).size).toBe(3);
    expect(sendToAgent).toHaveBeenCalledTimes(3);
    expect(result.statuses).toEqual([
      { botId: "coordinator-p", status: "working" },
      { botId: "research", status: "working" },
      { botId: "writer", status: "working" },
    ]);
    expect(result.entries.filter((entry) => entry.kind === "owner")).toHaveLength(3);
    expect(
      result.entries
        .filter((entry) => entry.kind === "owner")
        .every((entry) => entry.text === "Draft the launch note."),
    ).toBe(true);
  });

  it("never sends to or reads a Bot outside the room, even when authorized", async () => {
    const { value, sendToAgent, readTail } = ports({
      rows: {
        "agent-out": [row(1, { type: "assistant_message", text: "SECRET from another room" })],
      },
    });
    const service = createRoomShared(value);
    await service.execute(owner, { action: "send", projectId: "p", text: "Hello room." });
    expect(sendToAgent.mock.calls.map((c) => c[0].agentId)).not.toContain("agent-out");
    const result = await service.execute(owner, { action: "read", projectId: "p" });
    expect(readTail.mock.calls.map((c) => c[0])).not.toContain("agent-out");
    expect(JSON.stringify(result)).not.toContain("SECRET");
  });

  it("adds no access: an unauthorized target is skipped and marked unavailable", async () => {
    const { value, sendToAgent } = ports({
      authorizeAgent: async (agentId) => agentId !== "agent-writer",
    });
    const result = await createRoomShared(value).execute(owner, {
      action: "send",
      projectId: "p",
      text: "Hello room.",
    });
    expect(sendToAgent.mock.calls.map((c) => c[0].agentId).sort()).toEqual([
      "agent-coord",
      "agent-research",
    ]);
    expect(result.statuses.find((s) => s.botId === "writer")?.status).toBe("unavailable");
  });

  it("marks answered, passed and failed from each Bots own reply", async () => {
    const { value, rows } = ports({
      rows: {
        "agent-coord": [
          row(1, { type: "user_message", text: prompt("Status?") }),
          row(2, { type: "assistant_message", text: "On track." }),
        ],
        "agent-research": [
          row(1, { type: "user_message", text: prompt("Status?") }),
          row(2, { type: "assistant_message", text: "PASS" }),
        ],
        "agent-writer": [row(1, { type: "user_message", text: prompt("Status?") })],
      },
    });
    const result = await createRoomShared(value).execute(owner, {
      action: "read",
      projectId: "p",
    });
    expect(result.statuses).toEqual([
      { botId: "coordinator-p", status: "answered" },
      { botId: "research", status: "passed" },
      { botId: "writer", status: "failed" },
    ]);
    expect(rows["agent-research"]).toHaveLength(2);
    expect(result.entries.some((entry) => entry.text === "PASS")).toBe(false);
  });

  it("does not trigger another room send when a Bot replies or mentions another Bot", async () => {
    const { value, sendToAgent } = ports();
    const service = createRoomShared(value);
    const sent = await service.execute(owner, {
      action: "send",
      projectId: "p",
      text: "Hello room.",
    });
    expect(sent.statuses.every((s) => s.status === "working")).toBe(true);
    expect(sendToAgent).toHaveBeenCalledTimes(3);
    // A reply naming another Bot only exists in the transcript; reading it sends nothing.
    value.readTail = async (agentId) =>
      agentId === "agent-research"
        ? {
            rows: [
              row(1, { type: "user_message", text: prompt("Hello room.") }),
              row(2, { type: "assistant_message", text: "@Writer, take the draft." }),
            ],
            hasOlder: false,
          }
        : { rows: [], hasOlder: false };
    const after = await service.execute(owner, { action: "read", projectId: "p" });
    expect(sendToAgent).toHaveBeenCalledTimes(3);
    expect(after.statuses.find((s) => s.botId === "research")?.status).toBe("answered");
  });

  it("caps recipients per message and says the room has more Bots", async () => {
    const manyBots = Array.from({ length: ROOM_RECIPIENTS_MAX + 2 }, (_, i) =>
      bot(`b${i}`, `Bot ${i}`),
    );
    const { value, sendToAgent } = ports({
      readDocument: async () => ({
        bots: [...document().bots, ...manyBots],
        projects: [
          {
            id: "p",
            name: "Launch",
            spaceId: null,
            dotIds: [...document().projects[0]!.dotIds, ...manyBots.map((b) => b.id)],
          },
        ],
        chats: document().chats,
      }),
      agents: async () => [
        ...agents,
        ...manyBots.map((b) => ({ agentId: `agent-${b.id}`, labels: label(b.id) })),
      ],
    });
    const result = await createRoomShared(value).execute(owner, {
      action: "send",
      projectId: "p",
      text: "Hello room.",
    });
    expect(sendToAgent).toHaveBeenCalledTimes(ROOM_RECIPIENTS_MAX);
    expect(result.recipientsLimited).toBe(true);
  });

  it("rate-limits sends per project so a room cannot be flooded", async () => {
    const { value, sendToAgent } = ports();
    let now = 1_000_000;
    value.now = () => now;
    const service = createRoomShared(value);
    for (let i = 0; i < ROOM_SEND_RATE_MAX; i += 1) {
      await service.execute(owner, { action: "send", projectId: "p", text: `Message ${i}` });
    }
    const calls = sendToAgent.mock.calls.length;
    await expect(
      service.execute(owner, { action: "send", projectId: "p", text: "Too many" }),
    ).rejects.toMatchObject({ message: "BOT_ROOM_LIMIT" });
    expect(sendToAgent).toHaveBeenCalledTimes(calls);
    now += 60_001;
    await expect(
      service.execute(owner, { action: "send", projectId: "p", text: "Later" }),
    ).resolves.toMatchObject({ projectId: "p" });
  });

  it("keeps the rest of the room going when one delivery fails", async () => {
    const { value } = ports();
    value.sendToAgent = vi.fn(async ({ agentId }: { agentId: string }) => {
      if (agentId === "agent-writer") throw new Error("provider down");
    });
    value.isWorking = () => false;
    const result = await createRoomShared(value).execute(owner, {
      action: "send",
      projectId: "p",
      text: "Hello room.",
    });
    expect(result.statuses.find((s) => s.botId === "research")?.status).toBe("working");
    expect(result.statuses.find((s) => s.botId === "writer")?.status).toBe("failed");
  });

  it("refuses a Viewer before reading or sending anything", async () => {
    const { value, readTail, sendToAgent } = ports();
    const service = createRoomShared(value);
    await expect(
      service.execute({ ownerAllowed: () => false }, { action: "send", projectId: "p", text: "x" }),
    ).rejects.toMatchObject({ message: "BOT_ROOM_DENIED" });
    expect(readTail).not.toHaveBeenCalled();
    expect(sendToAgent).not.toHaveBeenCalled();
  });

  it("has a strict request and never truncates an over-long message", async () => {
    const service = createRoomShared(ports().value);
    await expect(
      service.execute(owner, { action: "send", projectId: "p", text: "x".repeat(4001) }),
    ).rejects.toBeInstanceOf(RoomError);
    await expect(
      service.execute(owner, { action: "send", projectId: "p", text: "x", botIds: ["x"] }),
    ).rejects.toMatchObject({ message: "BOT_ROOM_INVALID" });
    await expect(
      service.execute(owner, { action: "send", projectId: "missing", text: "x" }),
    ).rejects.toMatchObject({ message: "BOT_ROOM_NOT_FOUND" });
  });
});

describe("shared room Needs you and Stop", () => {
  const read = { action: "read", projectId: "p" } as const;

  it("reports who waits on the Owner and which run can be stopped", async () => {
    const { value } = ports();
    value.needsYou = (agentId) => agentId === "agent-research";
    value.activeRun = (agentId) => (agentId === "agent-research" ? "run-1" : null);
    const result = await createRoomShared(value).execute(owner, read);
    expect(result.statuses).toContainEqual(
      expect.objectContaining({ botId: "research", needsYou: true, runToken: "run-1" }),
    );
    expect(result.statuses.find((entry) => entry.botId === "writer")).toEqual({
      botId: "writer",
      status: "idle",
    });
  });

  it("stops only the run the Owner saw, of a Bot in the room", async () => {
    const { value } = ports();
    const stopped: string[] = [];
    value.activeRun = (agentId) => (agentId === "agent-research" ? "run-2" : null);
    value.stopRun = async (agentId) => void stopped.push(agentId);
    const room = createRoomShared(value);
    const stop = (botId: string, runToken: string) =>
      room.execute(owner, { action: "stop", projectId: "p", botId, runToken });

    await stop("research", "run-1");
    expect(stopped).toEqual([]);
    await stop("research", "run-2");
    expect(stopped).toEqual(["agent-research"]);
    await expect(stop("outsider", "run-2")).rejects.toThrow("BOT_ROOM_NOT_FOUND");
    await expect(
      room.execute(
        { ownerAllowed: () => false },
        { action: "stop", projectId: "p", botId: "research", runToken: "run-2" },
      ),
    ).rejects.toThrow("BOT_ROOM_DENIED");
    expect(stopped).toEqual(["agent-research"]);
  });
});
