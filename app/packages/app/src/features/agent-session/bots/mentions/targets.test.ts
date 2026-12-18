import { describe, expect, it } from "vitest";
import { emptyDotsData, type DotsData } from "../model";
import { tagTargets } from "./targets";

const dot = (id: string, name: string, composerDraftId?: string, mascot?: string) => ({
  id,
  name,
  instructions: "",
  spaceId: null,
  ...(composerDraftId ? { composerDraftId } : {}),
  ...(mascot ? { mascot } : {}),
});
const chat = (dotId: string, agentId: string | null, createdAt: number, archivedAt?: number) => ({
  draftId: `draft-${agentId ?? createdAt}`,
  dotId,
  pageId: null,
  title: "",
  createdAt,
  serverId: "host",
  workspaceId: "w",
  agentId,
  ...(archivedAt ? { archivedAt } : {}),
});
const data: DotsData = {
  ...emptyDotsData(),
  dots: [
    dot("a", "Ada"),
    dot("n", "New", "draft-new"),
    dot("r", "RImuru", undefined, "mypet:rimuru"),
  ],
  chats: [
    chat("r", "old", 1),
    chat("r", "latest", 2),
    chat("r", "gone", 3, 4),
    chat("a", "ada", 1),
  ],
};
const workers = [
  { id: "w1", title: "Build worker", parentAgentId: "here" },
  { id: "w2", title: "Someone else's", parentAgentId: "other" },
  { id: "w3", title: "Archived", parentAgentId: "here", archivedAt: new Date() },
  { id: "w4", title: " ", parentAgentId: "here" },
];
const source = { serverId: "host", agentId: "here" };

describe("tagTargets", () => {
  it("lists Bots with their newest open chat, then this chat's own workers", () => {
    expect(tagTargets(data, workers, source)).toEqual([
      expect.objectContaining({ name: "Ada", agentId: "ada", kind: "bot" }),
      expect.objectContaining({ name: "New", agentId: null, serverId: null }),
      expect.objectContaining({
        name: "RImuru",
        agentId: "latest",
        botId: "r",
        mascot: "mypet:rimuru",
      }),
      expect.objectContaining({ name: "Build worker", agentId: "w1", kind: "worker" }),
    ]);
  });

  it("never lets a Bot tag itself, in its chat or its new chat", () => {
    const named = (agentId: string) =>
      tagTargets(data, [], { serverId: "host", agentId }).map((row) => row.name);
    expect(named("latest")).toEqual(["Ada", "New"]);
    expect(named("draft-new")).toEqual(["Ada", "RImuru"]);
  });

  it("leaves the mascot off a Bot that has no saved choice", () => {
    const ada = tagTargets(data, [], source).find((row) => row.botId === "a");
    expect(ada).toBeDefined();
    expect(ada?.mascot).toBeUndefined();
  });

  it("offers only workers before Bots have loaded", () => {
    expect(tagTargets(null, workers, source).map((row) => row.name)).toEqual(["Build worker"]);
  });
});
