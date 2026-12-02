import { expect, test } from "vitest";
import { emptyDotsData, type DotChat } from "./model";
import { searchBotsChats, currentSavedBotsChat } from "./chat-search";
import { botsChatTargetKey, type BotsChatMetadata } from "./chat-sync/controller";

const chat = (draftId: string, dotId = "writer", title = draftId): DotChat => ({
  draftId,
  dotId,
  title,
  pageId: null,
  createdAt: 1,
  serverId: "host",
  workspaceId: "workspace",
  agentId: draftId,
});
function data() {
  return {
    ...emptyDotsData(),
    selectedDotId: "writer",
    dots: [
      { id: "writer", name: "Writer", instructions: "", spaceId: null },
      { id: "researcher", name: "Researcher", instructions: "", spaceId: null },
    ],
    chats: [chat("first"), chat("budget", "researcher", "Q3 budget sources"), chat("last")],
  };
}
test("empty search preserves the selected specialist's saved order and depth", () => {
  const source = data();
  const before = structuredClone(source);
  expect(searchBotsChats(source, "  ", {}, 1).rows.map((row) => row.chat.draftId)).toEqual([
    "last",
  ]);
  expect(searchBotsChats(source, "", {}, 12).rows.map((row) => row.chat.draftId)).toEqual([
    "last",
    "first",
  ]);
  expect(source).toEqual(before);
});
test("global title and specialist matching uses only exact cached bindings", () => {
  const source = data();
  const cached: Record<string, BotsChatMetadata> = {
    first: {
      targetKey: botsChatTargetKey(source.chats[0]),
      title: "Budget summary",
      updatedAt: 4,
      state: "offline",
    },
    last: { targetKey: "replaced-agent", title: "Budget secret", updatedAt: 9, state: "ready" },
  };
  const result = searchBotsChats(source, " BUDGET ", cached, 50);
  expect(result.rows.map((row) => [row.title, row.specialist])).toEqual([
    ["Q3 budget sources", "Researcher"],
    ["Budget summary", "Writer"],
  ]);
  expect(result.rows[1].metadata?.state).toBe("offline");
  expect(
    searchBotsChats(source, "researcher", cached, 50).rows.map((row) => row.chat.draftId),
  ).toEqual(["budget"]);
  expect(searchBotsChats(source, "secret", cached, 50).total).toBe(0);
});
test("search excludes deleted specialists without deleting their historical links", () => {
  const source = data();
  source.dots = source.dots.filter((dot) => dot.id !== "researcher");
  expect(searchBotsChats(source, "budget", {}, 50).total).toBe(0);
  expect(source.chats).toHaveLength(3);
});
test("result depth grows locally while preserving the full matching count", () => {
  const source = data();
  source.chats = Array.from({ length: 112 }, (_, index) => chat(`budget${index}`));
  expect(searchBotsChats(source, "budget", {}, 50)).toMatchObject({ total: 112 });
  expect(searchBotsChats(source, "budget", {}, 50).rows).toHaveLength(50);
  expect(searchBotsChats(source, "budget", {}, 100).rows).toHaveLength(100);
});
test("opening fences exact saved binding and current specialist", () => {
  const source = data();
  const expected = source.chats[0];
  expect(currentSavedBotsChat(source, expected)).toBe(expected);
  source.chats[0] = { ...expected, agentId: "other" };
  expect(currentSavedBotsChat(source, expected)).toBeNull();
  source.chats[0] = expected;
  source.dots = [];
  expect(currentSavedBotsChat(source, expected)).toBeNull();
});
