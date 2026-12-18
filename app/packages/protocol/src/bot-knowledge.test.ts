import { expect, test } from "vitest";
import { SessionInboundMessageSchema, SessionOutboundMessageSchema } from "./messages.js";
import {
  BotKnowledgeAnyRequestSchema,
  BotKnowledgeRequestSchema,
  BotKnowledgeResultSchema,
} from "./bot-knowledge.js";

// Person-level facts and keyword recall are additive: nothing an older peer sends changes.
const envelope = (request: unknown) => ({
  type: "bot.knowledge.request",
  requestId: "r1",
  request,
});

test("person-level fact requests are part of the session union and strict", () => {
  for (const request of [
    { action: "person_list" },
    { action: "person_save", factId: "f", expectedRevision: null, text: "Fact", enabled: true },
    { action: "person_delete", factId: "f", expectedRevision: "r" },
  ])
    expect(SessionInboundMessageSchema.safeParse(envelope(request)).success).toBe(true);
  expect(
    SessionInboundMessageSchema.safeParse(
      envelope({ action: "person_list", agentId: "extra-authority" }),
    ).success,
  ).toBe(false);
  expect(
    BotKnowledgeAnyRequestSchema.safeParse({
      action: "person_save",
      factId: "f",
      expectedRevision: null,
      text: "x".repeat(4001),
      enabled: true,
    }).success,
  ).toBe(false);
});

test("every request an older app sends still parses; person actions are not Bot-scoped requests", () => {
  expect(
    BotKnowledgeRequestSchema.safeParse({
      action: "recall_memories",
      agentId: "a",
      memoryIds: ["m"],
    }).success,
  ).toBe(true);
  expect(BotKnowledgeRequestSchema.safeParse({ action: "person_list" }).success).toBe(false);
  expect(
    SessionInboundMessageSchema.safeParse(envelope({ action: "snapshot", agentId: "agent" }))
      .success,
  ).toBe(true);
});

test("keyword recall is optional-field only and bounded", () => {
  const base = { action: "recall_memories", agentId: "a" };
  expect(
    BotKnowledgeRequestSchema.safeParse({ ...base, query: "sales sheet", limit: 5 }).success,
  ).toBe(true);
  expect(BotKnowledgeRequestSchema.safeParse({ ...base, query: "" }).success).toBe(false);
  expect(BotKnowledgeRequestSchema.safeParse({ ...base, query: "x", limit: 21 }).success).toBe(
    false,
  );
});

test("the person-facts result parses and is rejected with extra fields", () => {
  const result = {
    type: "person-facts",
    limit: 40,
    facts: [{ id: "f", text: "Fact", enabled: true, revision: "r", source: "owner" }],
  };
  expect(BotKnowledgeResultSchema.safeParse(result).success).toBe(true);
  expect(
    BotKnowledgeResultSchema.safeParse({
      ...result,
      facts: [{ ...result.facts[0], ownerId: "x" }],
    }).success,
  ).toBe(false);
  expect(
    SessionOutboundMessageSchema.safeParse({
      type: "bot.knowledge.response",
      payload: { requestId: "r1", result, error: null },
    }).success,
  ).toBe(true);
});

test("standing intent list and cancel are strict, owner-session requests and a typed result", () => {
  for (const request of [{ action: "intent_list" }, { action: "intent_cancel", intentId: "i1" }]) {
    expect(BotKnowledgeAnyRequestSchema.safeParse(request).success).toBe(true);
    expect(SessionInboundMessageSchema.safeParse(envelope(request)).success).toBe(true);
    // Not a Bot-scoped request: an agent's knowledge tools can never name them.
    expect(BotKnowledgeRequestSchema.safeParse(request).success).toBe(false);
  }
  expect(
    BotKnowledgeAnyRequestSchema.safeParse({ action: "intent_list", agentId: "extra-authority" })
      .success,
  ).toBe(false);
  expect(BotKnowledgeAnyRequestSchema.safeParse({ action: "intent_cancel" }).success).toBe(false);
  const intent = {
    id: "i1",
    description: "Confirm the rollback owner",
    triggerKeywords: ["launch checklist"],
    scope: "channel",
    senderScope: "sender",
    status: "armed",
    expiresAt: 2_000_000_000_000,
    maxFires: 3,
    fireCount: 0,
    cooldownSeconds: 86_400,
    lastFiredAt: null,
    createdAt: 1_700_000_000_000,
    botId: "b1",
  };
  expect(
    BotKnowledgeResultSchema.safeParse({ type: "standing-intents", intents: [intent] }).success,
  ).toBe(true);
  // The list never carries an owner key or a chat identity.
  expect(
    BotKnowledgeResultSchema.safeParse({
      type: "standing-intents",
      intents: [{ ...intent, creatorSender: "telegram:alice" }],
    }).success,
  ).toBe(false);
});
