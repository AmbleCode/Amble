import { describe, expect, it } from "vitest";
import type { Dot, DotChat } from "../model";
import type { HubItem } from "./hub-model";
import { waitingChats } from "./waiting-model";

const chat = (dotId: string, agentId: string | null, extra: Partial<DotChat> = {}): DotChat =>
  ({
    dotId,
    agentId,
    serverId: "host",
    title: `${dotId} chat`,
    ...extra,
  }) as DotChat;
const item = (id: string, reason: HubItem["reason"], shown: DotChat | null = null): HubItem => ({
  dot: { id, name: ` ${id} ` } as Dot,
  bucket: "needs",
  reason,
  draft: null,
  chat: shown,
});

describe("waiting Bot conversations", () => {
  it("lists the open conversations of a Bot waiting for an answer, once each", () => {
    expect(
      waitingChats(item("research", "approval"), [
        chat("research", "a-1"),
        chat("research", "a-1"),
        chat("research", "a-2", { title: "  Second  " }),
      ]),
    ).toEqual([
      { serverId: "host", agentId: "a-1", chatTitle: "research chat" },
      { serverId: "host", agentId: "a-2", chatTitle: "Second" },
    ]);
  });

  it("puts the row's own conversation first and leaves it unnamed", () => {
    const latest = chat("research", "a-2");
    expect(
      waitingChats(item("research", "approval", latest), [chat("research", "a-1"), latest]),
    ).toEqual([
      { serverId: "host", agentId: "a-2", chatTitle: null },
      { serverId: "host", agentId: "a-1", chatTitle: "research chat" },
    ]);
  });

  it("names a conversation that shares an agent id with the row's chat on another computer", () => {
    expect(
      waitingChats(item("research", "approval", chat("research", "a-1")), [
        chat("research", "a-1", { serverId: "other" }),
      ]),
    ).toEqual([{ serverId: "other", agentId: "a-1", chatTitle: "research chat" }]);
  });

  it("leaves out failed Bots, other Bots and archived or unstarted conversations", () => {
    expect(waitingChats(item("broken", "failed"), [chat("broken", "a-1")])).toEqual([]);
    expect(
      waitingChats(item("research", "approval"), [
        chat("other", "a-2"),
        chat("research", null),
        chat("research", "a-3", { serverId: null }),
        chat("research", "a-4", { archivedAt: 1 as unknown as DotChat["archivedAt"] }),
      ]),
    ).toEqual([]);
  });
});
