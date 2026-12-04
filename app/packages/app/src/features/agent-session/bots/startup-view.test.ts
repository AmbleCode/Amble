import { describe, expect, it } from "vitest";
import { emptyDotsData, type DotChat, type DotsData } from "./model";
import { resolveBotsStartup, botsRestoreKey } from "./startup-view";

const chat: DotChat = {
  draftId: "d1",
  dotId: "writer",
  pageId: null,
  title: "Saved",
  createdAt: 1,
  serverId: "host-a",
  workspaceId: "ws-1",
  agentId: "agent-1",
};
function data(chats: DotChat[], patch: Partial<DotsData> = {}): DotsData {
  return {
    ...emptyDotsData(),
    dots: [{ id: "writer", name: "Writer", instructions: "", spaceId: null }],
    selectedDotId: "writer",
    chats,
    ...patch,
  };
}
const online = () => "online" as const;
const base = {
  ready: true,
  conversation: undefined,
  settled: new Set<string>(),
  hostStatus: online,
};

describe("resolveSongStartup", () => {
  it("never shows the intro before a saved conversation has opened", () => {
    expect(resolveBotsStartup({ ...base, data: data([chat]) })).toBe("pending");
  });
  it("shows the conversation once selected", () => {
    expect(resolveBotsStartup({ ...base, data: data([chat]), conversation: { id: 1 } })).toBe(
      "conversation",
    );
  });
  it("shows the intro only for a specialist with no saved conversation", () => {
    expect(resolveBotsStartup({ ...base, data: data([]) })).toBe("intro");
    expect(resolveBotsStartup({ ...base, data: data([{ ...chat, dotId: "other" }]) })).toBe(
      "intro",
    );
  });
  it("falls back to the intro when the open settled without a conversation", () => {
    const settled = new Set([botsRestoreKey(chat)]);
    expect(resolveBotsStartup({ ...base, data: data([chat]), settled })).toBe("intro");
  });
  it("keeps a newer chat pending when only an older one settled", () => {
    const newer = { ...chat, draftId: "d2" };
    const settled = new Set([botsRestoreKey(chat)]);
    expect(resolveBotsStartup({ ...base, data: data([chat, newer]), settled })).toBe("pending");
  });
  it("keeps the intro while the Bot's own composer draft is being sent", () => {
    const sending = { ...chat, serverId: null, workspaceId: null, agentId: null };
    const dots = [
      { id: "writer", name: "Writer", instructions: "", spaceId: null, composerDraftId: "d1" },
    ];
    expect(resolveBotsStartup({ ...base, data: data([sending], { dots }) })).toBe("intro");
    // An unlinked chat that is not the composer's draft is still a saved chat to open.
    const other = { ...sending, draftId: "d2" };
    expect(resolveBotsStartup({ ...base, data: data([other], { dots }) })).toBe("pending");
    // Once linked, the composer's chat is a conversation to restore.
    expect(resolveBotsStartup({ ...base, data: data([chat], { dots }) })).toBe("pending");
  });
  it("honours a closed conversation and other tabs", () => {
    expect(resolveBotsStartup({ ...base, data: data([chat]), conversation: null })).toBe("intro");
    expect(resolveBotsStartup({ ...base, data: data([chat], { tab: "spaces" }) })).toBe("intro");
  });
  it("waits while the computer connects but not once it is unreachable", () => {
    expect(
      resolveBotsStartup({ ...base, data: data([chat]), hostStatus: () => "connecting" }),
    ).toBe("pending");
    expect(resolveBotsStartup({ ...base, data: data([chat]), hostStatus: () => "offline" })).toBe(
      "intro",
    );
    expect(resolveBotsStartup({ ...base, data: data([chat]), hostStatus: () => undefined })).toBe(
      "intro",
    );
  });
  it("never hides a selected page", () => {
    expect(resolveBotsStartup({ ...base, data: data([chat], { selectedPageId: "p1" }) })).toBe(
      "intro",
    );
  });
  it("is pending until saved data is ready", () => {
    expect(resolveBotsStartup({ ...base, ready: false, data: data([]) })).toBe("pending");
  });
});
