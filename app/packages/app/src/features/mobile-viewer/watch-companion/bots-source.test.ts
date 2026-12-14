import { describe, expect, it } from "vitest";
import characters from "../../../../plugins/watch-characters.json";
import { MASCOT_CHOICES } from "@/features/agent-session/bots/mascot-characters";
import {
  emptyDotsData,
  type Dot,
  type DotChat,
  type DotsData,
} from "@/features/agent-session/bots/model";
import { orbPaletteIndex } from "@/features/agent-session/bots/pets/look/bot-look";
import { readWatchBots, watchBotCharacter, type WatchBotsInput, watchCallBot } from "./bots-source";
import { WATCH_MAX_BOTS, WATCH_MAX_BYTES, watchJsonBytes, type WatchSnapshot } from "./contract";
import { createWatchController, type WatchTarget } from "./controller";

const dot = (id: string, patch: Partial<Dot> = {}): Dot => ({
  id,
  name: id,
  instructions: "",
  spaceId: null,
  ...patch,
});
const chat = (dotId: string, agentId: string, createdAt: number, serverId = "host"): DotChat => ({
  draftId: `draft-${agentId}`,
  dotId,
  pageId: null,
  title: agentId,
  createdAt,
  serverId,
  workspaceId: "workspace",
  agentId,
});
const target = (agentId: string, patch: Partial<WatchTarget> = {}): WatchTarget => ({
  serverId: "host",
  agentId,
  identity: "connection:project",
  title: agentId,
  computer: "My Mac",
  project: "Garden",
  status: "idle",
  latestReply: "",
  updatedAt: 1,
  ...patch,
});

function input(data: Partial<DotsData>, patch: Partial<WatchBotsInput> = {}): WatchBotsInput {
  return {
    data: { ...emptyDotsData(), ...data },
    roster: { pinned: [], hidden: [] },
    targets: [],
    hosts: [
      { serverId: "host", label: "My Mac" },
      { serverId: "away", label: "Studio" },
    ],
    online: (serverId) => serverId === "host",
    rawLook: () => null,
    ...patch,
  };
}

describe("watch Bot list", () => {
  it("says nothing until the saved list has been read", () => {
    expect(readWatchBots({ ...input({}), data: null })).toBeUndefined();
    expect(readWatchBots(input({}))).toEqual([]);
  });

  it("puts waiting Bots first and keeps the phone's order for the rest", () => {
    const rows = readWatchBots(
      input(
        {
          dots: [dot("a"), dot("b"), dot("c")],
          chats: [chat("a", "one", 3), chat("b", "two", 2), chat("c", "three", 1)],
          messageOrder: ["bot:b", "bot:a", "bot:c"],
        },
        { targets: [target("one"), target("two"), target("three", { status: "needsInput" })] },
      ),
    )!;
    expect(rows.map((row) => row.botId)).toEqual(["c", "b", "a"]);
    expect(rows[0]).toMatchObject({ state: "needsYou", waiting: 1, computer: "My Mac" });
  });

  it("follows pins and leaves hidden Bots out", () => {
    const rows = readWatchBots(
      input(
        { dots: [dot("a"), dot("b"), dot("c")] },
        { roster: { pinned: ["c"], hidden: ["a"] } },
      ),
    )!;
    expect(rows.map((row) => row.botId)).toEqual(["c", "b"]);
  });

  it("tells apart working, ready, a failed latest chat, an offline computer and no chat", () => {
    const rows = readWatchBots(
      input(
        {
          dots: ["work", "ready", "bad", "gone", "new"].map((id) => dot(id)),
          chats: [
            chat("work", "w", 1),
            chat("ready", "r", 1),
            chat("bad", "older", 1),
            chat("bad", "newest", 2),
            chat("gone", "g", 1, "away"),
          ],
        },
        {
          targets: [
            target("w", { status: "working" }),
            target("r", { status: "ready" }),
            target("older"),
            target("newest", { status: "error" }),
          ],
        },
      ),
    )!;
    const byId = new Map(rows.map((row) => [row.botId, row]));
    expect(byId.get("work")?.state).toBe("working");
    expect(byId.get("ready")?.state).toBe("ready");
    expect(byId.get("bad")).toMatchObject({
      state: "attention",
      chat: { serverId: "host", agentId: "newest" },
    });
    expect(byId.get("gone")).toMatchObject({ state: "offline", computer: "Studio" });
    expect(byId.get("gone")?.chat).toBeUndefined();
    expect(byId.get("new")).toMatchObject({ state: "noChat", computer: "" });
  });

  it("sends the bundled character the phone draws, or the orb colour", () => {
    const data = { dots: [dot("auto"), dot("picked", { mascot: "office-rose" })] };
    const faces = readWatchBots(input(data))!.map((row) => row.look);
    expect(faces).toEqual([
      { kind: "character", id: watchBotCharacter("auto", undefined) },
      { kind: "character", id: "office-rose" },
    ]);
    expect(readWatchBots(input(data, { rawLook: () => "orb" }))![0].look).toEqual({
      kind: "orb",
      color: orbPaletteIndex("auto"),
    });
    const pets = { dots: [dot("auto", { mascot: "pet:cat" })] };
    const picture = () => ({ rev: "abcdef0123456789", credit: "Pet by someone" });
    expect(readWatchBots(input(pets, { picture }))![0].look).toEqual({
      kind: "pet",
      rev: "abcdef0123456789",
      fallback: watchBotCharacter("auto", undefined),
      credit: "Pet by someone",
    });
    expect(readWatchBots(input(pets, { picture, rawLook: () => "orb" }))![0].look.kind).toBe("orb");
    // A pet the phone has not sent a picture for shows the automatic character.
    expect(watchBotCharacter("auto", "petdex:cat")).toBe(watchBotCharacter("auto", undefined));
  });
});

describe("watch snapshot with Bots", () => {
  function controllerFor(targets: WatchTarget[], count: number) {
    let id = 0;
    return createWatchController({
      readTargets: () => targets.slice(),
      readBots: () =>
        Array.from({ length: count }, (_, index) => ({
          botId: `bot-${index}`,
          name: "n".repeat(80),
          look: { kind: "orb", color: 1 } as const,
          state: "idle" as const,
          waiting: 0,
          computer: "My Mac",
          ...(index === 0 ? { chat: { serverId: "host", agentId: "chat" } } : {}),
        })),
      send: async () => {},
      canSend: () => true,
      now: () => 100,
      uuid: () => `00000000-0000-4000-8000-${String(++id).padStart(12, "0")}`,
    });
  }

  it("bounds the list and names, and says how many there are", () => {
    const snapshot = controllerFor([target("chat")], 30).snapshot();
    expect(snapshot.bots).toHaveLength(WATCH_MAX_BOTS);
    expect(snapshot.botsTotal).toBe(30);
    expect(snapshot.bots![0].name).toHaveLength(40);
    expect(snapshot.bots![0].chat?.targetId).toBe(snapshot.agents[0].id);
    expect(JSON.stringify(snapshot).indexOf('"bots"')).toBeLessThan(
      JSON.stringify(snapshot).indexOf('"agents"'),
    );
  });

  it("keeps the Bots when long commands fill the message", () => {
    const command = "x".repeat(9000);
    const targets = Array.from({ length: 20 }, (_, index) =>
      target(index === 0 ? "chat" : `agent-${index}`, {
        approval: { requestId: "r", title: "t", detail: "d", command },
        status: "needsInput",
      }),
    );
    const controller = createWatchController({
      readTargets: () => targets.slice(),
      readBots: () =>
        Array.from({ length: WATCH_MAX_BOTS }, (_, index) => ({
          botId: `bot-${index}`,
          name: "Bot",
          look: { kind: "orb", color: 0 } as const,
          state: "idle" as const,
          waiting: 0,
          computer: "My Mac",
        })),
      send: async () => {},
      respond: async () => true,
      canSend: () => true,
      now: () => 100,
      uuid: () => crypto.randomUUID(),
    });
    const snapshot: WatchSnapshot = controller.snapshot();
    expect(snapshot.bots).toHaveLength(WATCH_MAX_BOTS);
    expect(snapshot.agents.length).toBeLessThan(20);
    expect(watchJsonBytes(JSON.stringify(snapshot))).toBeLessThanOrEqual(WATCH_MAX_BYTES);
  });

  it("sends to a Bot's chat through the same checks as an agent", async () => {
    const send = async () => {};
    let id = 0;
    const targets = Array.from({ length: 25 }, (_, index) =>
      target(index === 24 ? "chat" : `agent-${index}`, { updatedAt: 100 - index }),
    );
    const controller = createWatchController({
      readTargets: () => targets.slice(),
      readBots: () => [
        {
          botId: "bot",
          name: "Bot",
          look: { kind: "orb", color: 0 },
          state: "idle",
          waiting: 0,
          computer: "My Mac",
          chat: { serverId: "host", agentId: "chat" },
        },
      ],
      send,
      canSend: () => true,
      now: () => 100,
      uuid: () => `00000000-0000-4000-8000-${String(++id).padStart(12, "0")}`,
    });
    const snapshot = controller.snapshot();
    await expect(
      controller.handle({
        version: 1,
        action: "send",
        sessionId: snapshot.sessionId,
        targetId: snapshot.bots![0].chat!.targetId,
        messageId: "10000000-0000-4000-8000-000000000001",
        text: "Hello",
      }),
    ).resolves.toEqual({ ok: true, messageId: "10000000-0000-4000-8000-000000000001" });
  });

  it("reads a Bot's latest reply only when the Bot is opened", async () => {
    const targets = [target("chat", { latestReply: "r".repeat(2000), updatedAt: 7 })];
    const controller = controllerFor(targets, 2);
    const snapshot = controller.snapshot();
    expect(JSON.stringify(snapshot.bots)).not.toContain("rrrr");
    const open = (botId: string) =>
      controller.handle({ version: 1, action: "bot", sessionId: snapshot.sessionId, botId });
    const reply = await open(snapshot.bots![0].id);
    expect(reply).toMatchObject({ ok: true, bot: { chatTitle: "chat", updatedAt: 7 } });
    expect("bot" in reply && reply.bot.reply).toHaveLength(1200);
    await expect(open(snapshot.bots![1].id)).resolves.toEqual({
      ok: false,
      code: "WATCH_TARGET_UNAVAILABLE",
    });
    targets.length = 0;
    await expect(open(snapshot.bots![0].id)).resolves.toEqual({
      ok: false,
      code: "WATCH_TARGET_UNAVAILABLE",
    });
  });

  it("shows a waiting note on a Bot whose chat is not in the agent list", async () => {
    let id = 0;
    const targets = Array.from({ length: 25 }, (_, index) =>
      target(index === 24 ? "chat" : `agent-${index}`, { updatedAt: 100 - index }),
    );
    const controller = createWatchController({
      readTargets: () => targets.slice(),
      readBots: () => [
        {
          botId: "bot",
          name: "Bot",
          look: { kind: "orb", color: 0 },
          state: "idle",
          waiting: 0,
          computer: "My Mac",
          chat: { serverId: "host", agentId: "chat" },
        },
      ],
      busy: () => true,
      send: async () => {},
      canSend: () => true,
      now: () => 100,
      uuid: () => `00000000-0000-4000-8000-${String(++id).padStart(12, "0")}`,
    });
    const snapshot = controller.snapshot();
    await controller.handle({
      version: 1,
      action: "send",
      sessionId: snapshot.sessionId,
      targetId: snapshot.bots![0].chat!.targetId,
      messageId: "10000000-0000-4000-8000-000000000002",
      text: "Later",
      queueIfBusy: true,
    });
    expect(controller.snapshot().bots![0].chat?.pendingSend).toBeDefined();
    controller.dispose();
  });

  it("sends only a picture the list names", async () => {
    let id = 0;
    const controller = createWatchController({
      readTargets: () => [],
      readBots: () => [
        {
          botId: "bot",
          name: "Bot",
          look: { kind: "pet", rev: "abcdef0123456789", fallback: "mint" },
          state: "noChat",
          waiting: 0,
          computer: "",
        },
      ],
      picture: () => "aGk=",
      send: async () => {},
      canSend: () => true,
      now: () => 100,
      uuid: () => `00000000-0000-4000-8000-${String(++id).padStart(12, "0")}`,
    });
    const { sessionId } = controller.snapshot();
    const ask = (rev: string) =>
      controller.handle({ version: 1, action: "picture", sessionId, rev });
    await expect(ask("abcdef0123456789")).resolves.toEqual({
      ok: true,
      picture: { rev: "abcdef0123456789", data: "aGk=" },
    });
    await expect(ask("0000000000000000")).resolves.toEqual({
      ok: false,
      code: "WATCH_TARGET_UNAVAILABLE",
    });
  });

  it("sends no Bots field until the phone has read them", () => {
    const controller = createWatchController({
      readTargets: () => [],
      send: async () => {},
      canSend: () => true,
      now: () => 1,
      uuid: () => "00000000-0000-4000-8000-000000000001",
    });
    expect(controller.snapshot()).not.toHaveProperty("bots");
    expect(controller.wipe()).not.toHaveProperty("bots");
  });
});

describe("watch app faces", () => {
  it("ships a picture for every character the phone can send", () => {
    expect(Object.keys(characters).sort()).toEqual(MASCOT_CHOICES.map((entry) => entry.id).sort());
  });
});

describe("watch call identity", () => {
  it("names the Bot whose chat is being called", () => {
    const chats = [{ dotId: "scout", serverId: "host", agentId: "agent" }];
    expect(watchCallBot(chats, JSON.stringify(["host", "agent"]))).toBe("scout");
    expect(watchCallBot(chats, JSON.stringify(["other", "agent"]))).toBeUndefined();
  });
});
