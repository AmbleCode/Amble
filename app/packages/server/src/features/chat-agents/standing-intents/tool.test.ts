import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createStandingIntentHost, type StandingIntentHost } from "./host.js";
import { createStandingIntentsOwnerService } from "./owner.js";
import { createStandingIntentStore, type StandingIntentStore } from "./store.js";
import { registerStandingIntentTools } from "./tool.js";

/** What the tool returns; each action fills in its own part. */
interface ToolData {
  code: string;
  cancelled: boolean;
  intent: { id: string } & Record<string, unknown>;
  intents: Array<Record<string, unknown>>;
}
type Handler = (
  input: unknown,
  context: object,
) => Promise<{ structuredContent?: unknown; isError?: boolean }>;
const T0 = Date.UTC(2026, 11, 15, 9, 0, 0);
const connection = { connectionId: "c1", bot: { dotId: "b1" } };
const message = (text: string, userId = "alice", channelId = "chat-1") => ({
  platform: "telegram",
  channelId,
  userId,
  text,
});

describe("standing_intent tool and chat turn", () => {
  let directory: string;
  let clock: number;
  let store: StandingIntentStore;
  let host: StandingIntentHost;
  beforeEach(async () => {
    directory = await mkdtemp(path.join(tmpdir(), "intents-tool-"));
    clock = T0;
    store = createStandingIntentStore({ directory, now: () => clock });
    host = createStandingIntentHost({ store });
  });
  afterEach(() => rm(directory, { recursive: true, force: true }));

  const toolFor = (agentId: string | undefined, scope: Record<string, unknown> = {}) => {
    const registered = new Map<string, Handler>();
    registerStandingIntentTools(
      { callerAgentId: agentId, ...scope },
      host,
      (name, _config, handler) => void registered.set(name, handler as Handler),
      () => clock,
    );
    return registered.get("standing_intent");
  };
  const call = async (agentId: string, input: object) => {
    const result = await toolFor(agentId)!(input, {});
    return { ...result, data: result.structuredContent as ToolData };
  };
  const startTurn = (agentId: string, text: string, userId = "alice", channelId = "chat-1") =>
    host.beginTurn({
      agentId,
      connection,
      message: message(text, userId, channelId),
      botSender: false,
    });

  it("is not registered without a caller, for voice, or without a store", () => {
    expect(toolFor(undefined)).toBeUndefined();
    expect(toolFor("a1", { voiceOnly: true })).toBeUndefined();
    const registered: string[] = [];
    registerStandingIntentTools(
      { callerAgentId: "a1" },
      undefined,
      (name) => void registered.push(name),
    );
    expect(registered).toEqual([]);
    expect(toolFor("a1")).toBeDefined();
    expect(toolFor(undefined, { agentSchemas: true })).toBeDefined();
  });

  it("refuses with no chat person: an in-app prompt, a schedule or another bot", async () => {
    const result = await call("a1", { action: "create", description: "x", triggerKeywords: ["y"] });
    expect(result.isError).toBe(true);
    expect(result.data.code).toBe("STANDING_INTENT_NO_CHAT");
    const bot = await host.beginTurn({
      agentId: "a1",
      connection,
      message: message("hi"),
      botSender: true,
    });
    expect(bot.context).toBeUndefined();
    expect((await call("a1", { action: "list" })).isError).toBe(true);
  });

  it("creates for this person, then fires in a later turn and not for someone else", async () => {
    const turn = await startTurn("a1", "remind me about the launch checklist");
    const created = await call("a1", {
      action: "create",
      description: "Confirm the rollback owner",
      triggerKeywords: ["Launch Checklist"],
      maxFires: "2",
      cooldownSeconds: "0",
    });
    expect(created.isError).toBeUndefined();
    expect(created.data.intent).toMatchObject({
      scope: "channel",
      senderScope: "sender",
      maxFires: 2,
      cooldownSeconds: 0,
      triggerKeywords: ["launch checklist"],
    });
    turn.end();

    const later = await startTurn("a2", "how is the launch checklist?");
    expect(later.context).toContain("Confirm the rollback owner");
    later.end();
    const other = await startTurn("a2", "how is the launch checklist?", "bob");
    expect(other.context).toBeUndefined();
    other.end();
    const elsewhere = await host.beginTurn({
      agentId: "a2",
      connection: { connectionId: "c2", bot: { dotId: "b1" } },
      message: message("launch checklist"),
      botSender: false,
    });
    expect(elsewhere.context).toBeUndefined();
  });

  it("holds the person's identity only while the turn runs", async () => {
    const turn = await startTurn("a1", "hello");
    expect((await call("a1", { action: "list" })).isError).toBeUndefined();
    turn.end();
    expect((await call("a1", { action: "list" })).data.code).toBe("STANDING_INTENT_NO_CHAT");
  });

  it("lists and cancels only the person's own intents in their own Bot", async () => {
    const aliceTurn = await startTurn("a1", "hello");
    const mine = await call("a1", {
      action: "create",
      description: "Mine",
      triggerKeywords: ["alpha"],
    });
    aliceTurn.end();
    const bobTurn = await startTurn("a3", "hello", "bob");
    expect((await call("a3", { action: "list" })).data.intents).toEqual([]);
    const refused = await call("a3", { action: "cancel", id: mine.data.intent.id });
    expect(refused.data).toEqual({ cancelled: false, intent: null });
    bobTurn.end();
    const again = await startTurn("a1", "hello");
    expect((await call("a1", { action: "list" })).data.intents).toHaveLength(1);
    expect((await call("a1", { action: "cancel", id: mine.data.intent.id })).data.cancelled).toBe(
      true,
    );
    expect((await call("a1", { action: "list", status: "armed" })).data.intents).toEqual([]);
    again.end();
  });

  it("applies conversation and anywhere scope, and anyone as the creator's choice", async () => {
    const turn = await startTurn("a1", "hello");
    await call("a1", {
      action: "create",
      description: "Here only",
      triggerKeywords: ["beta"],
      scope: "conversation",
    });
    await call("a1", {
      action: "create",
      description: "Everyone everywhere",
      triggerKeywords: ["gamma"],
      scope: "anywhere",
      senderScope: "anyone",
    });
    turn.end();
    expect((await startTurn("a2", "beta", "alice", "chat-2")).context).toBeUndefined();
    expect((await startTurn("a2", "beta", "alice", "chat-1")).context).toContain("Here only");
    expect((await startTurn("a2", "gamma", "bob", "chat-9")).context).toContain(
      "Everyone everywhere",
    );
  });

  it("rejects bad input without storing anything", async () => {
    const turn = await startTurn("a1", "hello");
    const bad = [
      { action: "create", description: "x", triggerKeywords: [] },
      { action: "create", description: "x", triggerKeywords: ["y"], maxFires: 0 },
      { action: "create", description: "x", triggerKeywords: ["y"], maxFires: 1.5 },
      { action: "create", description: "x", triggerKeywords: ["y"], maxFires: "many" },
      { action: "create", description: "x", triggerKeywords: ["y"], cooldownSeconds: -1 },
      {
        action: "create",
        description: "x",
        triggerKeywords: ["y"],
        expiresAt: "2020-01-01T00:00:00Z",
      },
      { action: "create", description: "x", triggerKeywords: ["y"], expiresAt: "soon" },
      { action: "create", description: "x", triggerKeywords: ["y"], scope: "everywhere" },
      { action: "create", description: "x".repeat(501), triggerKeywords: ["y"] },
      { action: "create", triggerKeywords: ["y"] },
      { action: "cancel" },
      { action: "explode" },
      { action: "list", extra: true },
    ];
    for (const input of bad)
      expect((await call("a1", input)).isError, JSON.stringify(input)).toBe(true);
    expect((await call("a1", { action: "list" })).data.intents).toEqual([]);
    turn.end();
  });

  it("accepts numeric strings and zero cooldown", async () => {
    const turn = await startTurn("a1", "hello");
    const { data } = await call("a1", {
      action: "create",
      description: "x",
      triggerKeywords: ["y"],
      maxFires: "5",
      cooldownSeconds: "0",
      expiresAt: new Date(T0 + 3_600_000).toISOString(),
    });
    expect(data.intent).toMatchObject({
      maxFires: 5,
      cooldownSeconds: 0,
      expiresAt: T0 + 3_600_000,
    });
    turn.end();
  });

  it("does not let a store failure block the reply", async () => {
    const failing = createStandingIntentHost({
      store: { ...store, match: () => Promise.reject(new Error("disk")) },
      onDiagnostic: () => undefined,
    });
    const turn = await failing.beginTurn({
      agentId: "a1",
      connection,
      message: message("launch checklist"),
      botSender: false,
    });
    expect(turn.context).toBeUndefined();
  });

  it("keeps connections without a Bot apart from Bots", async () => {
    const plain = { connectionId: "c1" };
    const turn = await host.beginTurn({
      agentId: "p1",
      connection: plain,
      message: message("hi"),
      botSender: false,
    });
    await call("p1", { action: "create", description: "Plain", triggerKeywords: ["delta"] });
    turn.end();
    expect((await startTurn("a2", "delta")).context).toBeUndefined();
    const again = await host.beginTurn({
      agentId: "p2",
      connection: plain,
      message: message("delta"),
      botSender: false,
    });
    expect(again.context).toContain("Plain");
  });

  describe("the owner's list", () => {
    it("lists every key with the Bot id, cancels any, and needs the owner check", async () => {
      const owner = createStandingIntentsOwnerService(store);
      const turn = await startTurn("a1", "hello");
      await call("a1", { action: "create", description: "Mine", triggerKeywords: ["alpha"] });
      turn.end();
      const allow = { authorize: async () => true };
      const listed = await owner.execute(allow, { action: "intent_list" });
      expect(listed.intents).toHaveLength(1);
      expect(listed.intents[0]).toMatchObject({
        botId: "b1",
        description: "Mine",
        status: "armed",
      });
      expect(listed.intents[0]).not.toHaveProperty("ownerKey");
      await expect(
        owner.execute(
          { authorize: async () => false },
          { action: "intent_cancel", intentId: listed.intents[0]!.id },
        ),
      ).rejects.toThrow("BOT_KNOWLEDGE_DENIED");
      const after = await owner.execute(allow, {
        action: "intent_cancel",
        intentId: listed.intents[0]!.id,
      });
      expect(after.intents[0]!.status).toBe("cancelled");
    });
  });
});
