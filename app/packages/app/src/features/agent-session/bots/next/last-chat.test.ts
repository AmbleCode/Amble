import { describe, expect, it } from "vitest";
import {
  type DotChat,
  type DotsData,
  emptyDotsData,
  readDotsData,
  recoverDotsData,
} from "../model";
import { lastChatOf, withLastChat } from "./last-chat";

const chat = (draftId: string, createdAt: number, linked = true): DotChat => ({
  dotId: "writer",
  draftId,
  pageId: null,
  title: draftId,
  createdAt,
  serverId: linked ? "host" : null,
  workspaceId: linked ? "workspace" : null,
  agentId: linked ? `agent-${draftId}` : null,
});

const data = (patch: Partial<DotsData>): DotsData => ({
  ...emptyDotsData(),
  chats: [chat("old", 1), chat("new", 2)],
  dots: [{ id: "writer" } as DotsData["dots"][number]],
  ...patch,
});

describe("the chat a Bot opens", () => {
  it("is the one the person was last in, not the newest", () => {
    expect(lastChatOf(data({ lastChatByDot: { writer: "old" } }), "writer")?.draftId).toBe("old");
  });

  it("is the newest when nothing is remembered", () => {
    expect(lastChatOf(data({}), "writer")?.draftId).toBe("new");
  });

  it("is no chat when they left the Bot on an empty new chat", () => {
    expect(lastChatOf(data({ lastChatByDot: { writer: null } }), "writer")).toBeNull();
  });

  it("falls back to the newest when the remembered chat is gone or cannot open yet", () => {
    expect(lastChatOf(data({ lastChatByDot: { writer: "gone" } }), "writer")?.draftId).toBe("new");
    const unlinked = data({
      chats: [chat("old", 1), chat("waiting", 2, false)],
      lastChatByDot: { writer: "waiting" },
    });
    expect(lastChatOf(unlinked, "writer")?.draftId).toBe("old");
  });

  it("saves the shown chat and forgets Bots that are gone", () => {
    const before = data({ lastChatByDot: { removed: "x" } });
    const after = withLastChat(before, "writer", "old");
    expect(after.lastChatByDot).toEqual({ writer: "old" });
    expect(withLastChat(after, "writer", "old")).toBe(after);
  });

  it("survives a reload, including the repair of a damaged copy", () => {
    const saved = { ...emptyDotsData(), lastChatByDot: { writer: "old" } };
    expect(readDotsData(saved).lastChatByDot).toEqual({ writer: "old" });
    expect(recoverDotsData({ ...saved, unknown: true })?.lastChatByDot).toEqual({ writer: "old" });
  });
});
