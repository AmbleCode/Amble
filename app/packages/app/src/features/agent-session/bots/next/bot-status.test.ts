import { describe, expect, it } from "vitest";
import type { DotChat } from "../model";
import { botIsOffline, botStatusOf } from "./bot-status";

function chat(
  draftId: string,
  dotId: string,
  title: string,
  patch: Partial<DotChat> = {},
): DotChat {
  return {
    draftId,
    dotId,
    pageId: null,
    title,
    createdAt: 1_000,
    serverId: "desk",
    workspaceId: null,
    agentId: `agent-${draftId}`,
    ...patch,
  };
}

const chats = [chat("c1", "writer", "Weekly report"), chat("c2", "scout", "Prices")];
const none = () => false;
const c1Runs = (row: DotChat) => row.draftId === "c1";

describe("a Bot's status line and dot", () => {
  it("is ready, with no dot, when nothing runs and nothing waits", () => {
    expect(
      botStatusOf({ botId: "writer", name: "Writer", waiting: undefined, chats, running: none }),
    ).toEqual({
      line: "Ready when you are",
      bucket: null,
    });
  });

  it("names the chat it is working on, with the running dot", () => {
    expect(
      botStatusOf({ botId: "writer", name: "Writer", waiting: undefined, chats, running: c1Runs }),
    ).toEqual({ line: "Working on Weekly report…", bucket: "running" });
    // Another Bot's running chat is not this Bot's work.
    expect(
      botStatusOf({ botId: "scout", name: "Scout", waiting: undefined, chats, running: c1Runs }),
    ).toEqual({ line: "Ready when you are", bucket: null });
  });

  it("puts what waits on the person first, with the waiting dot", () => {
    expect(
      botStatusOf({
        botId: "writer",
        name: "Writer",
        waiting: { approvals: 2, questions: 1 },
        chats,
        running: c1Runs,
      }),
    ).toEqual({ line: "Ready to review · 2 approvals", bucket: "needs_input" });
    expect(
      botStatusOf({
        botId: "writer",
        name: "Writer",
        waiting: { approvals: 0, questions: 1 },
        chats,
        running: none,
      }),
    ).toEqual({ line: "Needs your input · 1 question", bucket: "needs_input" });
  });

  it("leaves archived chats out of what it is working on", () => {
    const archived = [chat("c1", "writer", "Old", { archivedAt: 2_000 })];
    expect(
      botStatusOf({
        botId: "writer",
        name: "Writer",
        waiting: undefined,
        chats: archived,
        running: c1Runs,
      }),
    ).toEqual({ line: "Ready when you are", bucket: null });
  });
});

describe("a switched-off computer", () => {
  const dot = (id: string, serverId: string) => ({
    id,
    name: id,
    instructions: "",
    spaceId: null,
    computerBinding: { serverId, workspaceId: null, source: null },
  });
  const statuses = new Map([
    ["desk", "online"],
    ["laptop", "offline"],
  ]);
  const data = { chats: [], runsOn: undefined };

  it("marks only its own Bots offline", () => {
    expect(botIsOffline(data, dot("writer", "desk"), statuses)).toBe(false);
    expect(botIsOffline(data, dot("scout", "laptop"), statuses)).toBe(true);
    expect(
      botStatusOf({
        botId: "scout",
        name: "Scout",
        waiting: undefined,
        chats,
        running: none,
        offline: true,
      }),
    ).toEqual({ line: "Offline", bucket: null });
  });
});
