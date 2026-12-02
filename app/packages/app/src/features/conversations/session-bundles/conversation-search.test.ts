import { expect, it } from "vitest";
import { filterConversations } from "./conversation-search";

const conversations = [
  { id: "agent-a1", title: "Fix the login redirect" },
  { id: "agent-b2", title: "Review handoff notes" },
];

it("keeps every conversation for a blank query", () => {
  expect(filterConversations(conversations, "")).toEqual(conversations);
  expect(filterConversations(conversations, "   ")).toEqual(conversations);
});

it("matches a conversation title without case sensitivity", () => {
  expect(filterConversations(conversations, "LOGIN")).toEqual([conversations[0]]);
  expect(filterConversations(conversations, "handoff")).toEqual([conversations[1]]);
});

it("matches an agent id", () => {
  expect(filterConversations(conversations, "b2")).toEqual([conversations[1]]);
});

it("returns no rows when nothing matches", () => {
  expect(filterConversations(conversations, "missing")).toEqual([]);
});
