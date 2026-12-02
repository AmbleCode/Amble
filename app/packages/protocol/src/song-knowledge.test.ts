import { expect, test } from "vitest";
import { SessionInboundMessageSchema, SessionOutboundMessageSchema } from "./messages.js";
import {
  SongKnowledgeAnyRequestSchema,
  SongKnowledgeRequestSchema,
  SongKnowledgeResultSchema,
} from "./song-knowledge.js";

// Person-level facts and keyword recall are additive: nothing an older peer sends changes.
const envelope = (request: unknown) => ({
  type: "song.knowledge.request",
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
    SongKnowledgeAnyRequestSchema.safeParse({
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
    SongKnowledgeRequestSchema.safeParse({
      action: "recall_memories",
      agentId: "a",
      memoryIds: ["m"],
    }).success,
  ).toBe(true);
  expect(SongKnowledgeRequestSchema.safeParse({ action: "person_list" }).success).toBe(false);
  expect(
    SessionInboundMessageSchema.safeParse(envelope({ action: "snapshot", agentId: "agent" }))
      .success,
  ).toBe(true);
});

test("keyword recall is optional-field only and bounded", () => {
  const base = { action: "recall_memories", agentId: "a" };
  expect(
    SongKnowledgeRequestSchema.safeParse({ ...base, query: "sales sheet", limit: 5 }).success,
  ).toBe(true);
  expect(SongKnowledgeRequestSchema.safeParse({ ...base, query: "" }).success).toBe(false);
  expect(SongKnowledgeRequestSchema.safeParse({ ...base, query: "x", limit: 21 }).success).toBe(
    false,
  );
});

test("the person-facts result parses and is rejected with extra fields", () => {
  const result = {
    type: "person-facts",
    limit: 40,
    facts: [{ id: "f", text: "Fact", enabled: true, revision: "r", source: "owner" }],
  };
  expect(SongKnowledgeResultSchema.safeParse(result).success).toBe(true);
  expect(
    SongKnowledgeResultSchema.safeParse({
      ...result,
      facts: [{ ...result.facts[0], ownerId: "x" }],
    }).success,
  ).toBe(false);
  expect(
    SessionOutboundMessageSchema.safeParse({
      type: "song.knowledge.response",
      payload: { requestId: "r1", result, error: null },
    }).success,
  ).toBe(true);
});
