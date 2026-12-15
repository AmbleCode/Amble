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

// COMPAT(botSuggestions): revising a pending suggestion is one additive owner action.
test("revise_proposal is strict, bounded, and leaves every existing shape unchanged", () => {
  const revise = {
    action: "revise_proposal",
    agentId: "a",
    proposalId: "p",
    expectedDigest: "a".repeat(64),
    title: "Title",
    content: "Text",
  };
  expect(BotKnowledgeRequestSchema.safeParse(revise).success).toBe(true);
  expect(SessionInboundMessageSchema.safeParse(envelope(revise)).success).toBe(true);
  for (const bad of [
    { ...revise, expectedDigest: "short" },
    { ...revise, title: "t".repeat(161) },
    { ...revise, content: "c".repeat(24001) },
    { ...revise, content: "   " },
    { ...revise, extra: true },
  ])
    expect(BotKnowledgeRequestSchema.safeParse(bad).success).toBe(false);
  // The answer is the existing proposal result; no new result type was added.
  const proposal = {
    id: "p",
    requestId: "r",
    digest: "b".repeat(64),
    kind: "memory",
    title: "Title",
    content: "Text",
    captureIds: ["c"],
    origin: {
      agentId: "a",
      dotId: "d",
      bindingRevision: 1,
      pageBindingRevision: 1,
      enrollmentId: "e",
      createdAt: 1,
      method: "agent-reported",
    },
    decision: "pending",
    decidedAt: null,
    memoryId: null,
    appliedSkill: null,
  };
  expect(BotKnowledgeResultSchema.safeParse({ type: "proposal", proposal }).success).toBe(true);
});
