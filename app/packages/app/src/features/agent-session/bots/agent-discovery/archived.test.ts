import { expect, test } from "vitest";
import { restoreDot } from "../actions";
import { emptyDotsData, readDotsData } from "../model";
import { archivedBotCandidates, noteBotConversations, removeArchivedBot } from "./archived";

const bot = (id: string) => ({
  id,
  name: id,
  instructions: "",
  spaceId: null,
  modelBinding: { serverId: "computer", provider: "codex", model: "m" },
});
const chat = (dotId: string, serverId = "computer") => ({
  draftId: `host-song-${dotId}`,
  dotId,
  pageId: null,
  title: dotId,
  createdAt: 1,
  serverId,
  workspaceId: "workspace",
  agentId: `agent-${dotId}`,
});
const data = readDotsData({
  ...emptyDotsData(),
  dots: [bot("kept"), bot("leftover"), bot("drafting"), bot("elsewhere"), bot("empty")],
  chats: [chat("kept"), chat("leftover"), chat("drafting"), chat("elsewhere", "offline")],
  tasks: { drafting: "unsent" },
});
const listed = new Map([["computer", new Set(["kept"])]]);

test("only a bot no computer keeps, with nothing unsent and every computer read, is a candidate", () => {
  expect(archivedBotCandidates(data, listed)).toEqual([
    {
      dotId: "leftover",
      chats: [{ draftId: "host-song-leftover", serverId: "computer", agentId: "agent-leftover" }],
    },
    { dotId: "empty", chats: [] },
  ]);
  expect(archivedBotCandidates(data, new Map())).toEqual([]);
});

test("a chatless bot that was moved, or whose row an unread computer speaks for, is kept", () => {
  const ids = (...args: Parameters<typeof archivedBotCandidates>) =>
    archivedBotCandidates(...args).map((candidate) => candidate.dotId);
  const moved = { ...data, runsOn: { empty: { serverId: "computer", at: 2 } } };
  expect(ids(moved, listed)).toEqual(["leftover"]);
  const claimedBy = (owner: string) => (dotId: string) => (dotId === "empty" ? owner : null);
  expect(ids(data, listed, claimedBy("offline"))).toEqual(["leftover"]);
  expect(ids(data, listed, claimedBy("computer"))).toEqual(["leftover", "empty"]);
});

test("a bot is known archived only when every conversation naming it is archived", () => {
  const agent = (dotId: string, archivedAt: string | null) => ({
    archivedAt,
    labels: {
      "amble.song.agent.v1": JSON.stringify({
        version: 1,
        dotId,
        name: dotId,
        instructions: "x",
        createdAt: 1,
      }),
    },
  });
  const archived = new Map<string, boolean>();
  noteBotConversations(archived, [agent("old", "2026-01-01"), agent("used", "2026-01-01")]);
  noteBotConversations(archived, [agent("used", null), agent("old", "2026-01-02")]);
  noteBotConversations(archived, [agent("used", "2026-01-03"), { labels: {}, archivedAt: null }]);
  expect([...archived]).toEqual([
    ["old", true],
    ["used", false],
  ]);
});

test("a removed archived bot can be restored and is then left alone", () => {
  const [candidate] = archivedBotCandidates(data, listed);
  const removed = removeArchivedBot(data, candidate!, 5);
  expect(removed.dots.map((dot) => dot.id)).not.toContain("leftover");
  expect(removed.removedDots?.[0]?.dot.id).toBe("leftover");
  const restored = restoreDot(readDotsData(removed), "leftover");
  expect(restored.dots.map((dot) => dot.id)).toContain("leftover");
  expect(archivedBotCandidates(restored, listed).map((entry) => entry.dotId)).toEqual(["empty"]);
});

test("a restored bot with no chat is left alone after the device copy is reloaded", () => {
  const [, candidate] = archivedBotCandidates(data, listed);
  const removed = removeArchivedBot(data, candidate!, 5);
  expect(removed.dots.map((dot) => dot.id)).not.toContain("empty");
  const restored = readDotsData(JSON.parse(JSON.stringify(restoreDot(removed, "empty"))));
  expect(archivedBotCandidates(restored, listed).map((entry) => entry.dotId)).toEqual(["leftover"]);
});
