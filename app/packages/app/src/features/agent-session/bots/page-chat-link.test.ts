import { describe, expect, it } from "vitest";
import type { DotsData, Page } from "./model";
import {
  classifyBotsChatProbe,
  isLatestEditor,
  resolveBotsChatPageLink,
  resolveBotsPageChatLink,
} from "./page-chat-link";

const page = (agentId?: string): Pick<Page, "provenance"> => ({
  provenance: agentId ? { serverId: "host", agentId } : null,
});

describe("page to chat", () => {
  it("hides the action for a page with no recorded chat", () => {
    expect(resolveBotsPageChatLink(page(), { hostOnline: true, probe: "present" })).toEqual({
      kind: "hidden",
    });
  });
  it("explains an offline host before anything else", () => {
    const link = resolveBotsPageChatLink(page("a"), { hostOnline: false, probe: "present" });
    expect(link).toMatchObject({ kind: "disabled", reason: "host-offline" });
  });
  it("is checking until the computer answers, then ready", () => {
    expect(resolveBotsPageChatLink(page("a"), { hostOnline: true, probe: "unknown" }).kind).toBe(
      "checking",
    );
    expect(resolveBotsPageChatLink(page("a"), { hostOnline: true, probe: "present" })).toEqual({
      kind: "ready",
    });
  });
  it("disables a deleted, archived or unreadable chat with a reason", () => {
    for (const [probe, reason] of [
      ["missing", "chat-removed"],
      ["archived", "chat-archived"],
      ["unreadable", "check-failed"],
    ] as const) {
      const link = resolveBotsPageChatLink(page("a"), { hostOnline: true, probe });
      expect(link).toMatchObject({ kind: "disabled", reason });
      expect((link as { message: string }).message.length).toBeGreaterThan(10);
    }
  });
  it("classifies host answers; a missing agent is not an archived one", () => {
    expect(classifyBotsChatProbe(null)).toBe("missing");
    expect(classifyBotsChatProbe({ agent: { archivedAt: "2026-11-18" } })).toBe("archived");
    expect(classifyBotsChatProbe({ agent: { archivedAt: null } })).toBe("present");
  });
  it("latest editor: a page edited by another chat links to that chat", () => {
    expect(isLatestEditor(page("later"), { serverId: "host", agentId: "first" })).toBe(false);
    expect(isLatestEditor(page("later"), { serverId: "host", agentId: "later" })).toBe(true);
    expect(isLatestEditor(page(), { serverId: "host", agentId: "later" })).toBe(false);
  });
  it("an orphan chat from a conversation deleted mid-creation resolves to a disabled state", () => {
    // The agent finished creating the page after its Bots chat link was removed, then was removed.
    expect(
      resolveBotsPageChatLink(page("orphan"), { hostOnline: true, probe: "missing" }),
    ).toMatchObject({ kind: "disabled", reason: "chat-removed" });
  });
});

const data = (overrides: Partial<DotsData> = {}): Pick<DotsData, "spaces" | "chats" | "pages"> => ({
  spaces: [
    { id: "space", name: "S", description: "", hostBinding: { serverId: "host", spaceId: "hs" } },
  ],
  chats: [
    {
      draftId: "d",
      dotId: "dot",
      pageId: null,
      title: "t",
      createdAt: 1,
      serverId: "host",
      workspaceId: "w",
      agentId: "agent",
    },
  ],
  pages: [],
  ...overrides,
});
const chat = { serverId: "host", agentId: "agent" };
const result = { pageId: "p", spaceId: "hs", deleted: false };

describe("chat to page", () => {
  it("opens a saved page", () => {
    expect(resolveBotsChatPageLink(data(), chat, result, { hostOnline: true })).toEqual({
      kind: "ready",
    });
  });
  it("disables a deleted page", () => {
    expect(
      resolveBotsChatPageLink(data(), chat, { ...result, deleted: true }, { hostOnline: true }),
    ).toMatchObject({ kind: "disabled", reason: "page-deleted" });
  });
  it("disables when the chat link was deleted, and never matches a chat still being created", () => {
    expect(
      resolveBotsChatPageLink(data({ chats: [] }), chat, result, { hostOnline: true }),
    ).toMatchObject({ kind: "disabled", reason: "chat-removed" });
    const pending = [{ ...data().chats[0]!, agentId: null }];
    expect(
      resolveBotsChatPageLink(data({ chats: pending }), chat, result, { hostOnline: true }),
    ).toMatchObject({ reason: "chat-removed" });
  });
  it("disables when the host is offline or the Space is unlinked", () => {
    expect(resolveBotsChatPageLink(data(), chat, result, { hostOnline: false })).toMatchObject({
      reason: "host-offline",
    });
    expect(
      resolveBotsChatPageLink(data({ spaces: [] }), chat, result, { hostOnline: true }),
    ).toMatchObject({ reason: "space-unlinked" });
  });
  it("still opens a page a different chat edited later, and says so", () => {
    const edited = data({
      pages: [
        {
          id: "p",
          spaceId: "space",
          parentId: null,
          title: "P",
          content: "",
          revision: 2,
          updatedAt: 1,
          provenance: { serverId: "host", agentId: "later" },
        },
      ],
    });
    expect(resolveBotsChatPageLink(edited, chat, result, { hostOnline: true })).toEqual({
      kind: "ready",
      editedByAnotherChat: true,
    });
  });
});
