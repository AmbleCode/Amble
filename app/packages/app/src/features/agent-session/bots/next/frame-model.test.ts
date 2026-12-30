import { describe, expect, it } from "vitest";
import type { SharedLocation } from "../kit/compat/expo-router/locations";
import {
  FRAME_TABS,
  frameRoute,
  frameWidth,
  newBotIsOpen,
  newChatIsOpen,
  ROUTINE_VIEWS,
  UPKEEP_VIEWS,
  upkeepIsOpen,
} from "./frame-model";

const at = (view: SharedLocation["view"], params: Record<string, string> = {}): SharedLocation => ({
  view,
  params,
});

describe("the new Bots layout", () => {
  it("lays out for three widths", () => {
    expect(frameWidth(390, true)).toBe("compact");
    expect(frameWidth(1440, true)).toBe("compact");
    expect(frameWidth(699, false)).toBe("compact");
    expect(frameWidth(700, false)).toBe("medium");
    expect(frameWidth(800, false)).toBe("medium");
    expect(frameWidth(1019, false)).toBe("medium");
    expect(frameWidth(1020, false)).toBe("wide");
  });

  it("has the tabs Bots and Chats, and no Needs you or Account tab", () => {
    expect(FRAME_TABS.map((tab) => [tab.label, tab.view])).toEqual([
      ["Bots", "bots"],
      ["Chats", "conversations"],
    ]);
  });

  it("keeps New Bot on the stack while it is the top, and not once a Bot is opened", () => {
    expect(newBotIsOpen([at("bots"), at("new-bot")])).toBe(true);
    expect(newBotIsOpen([at("bots")])).toBe(false);
    expect(newBotIsOpen([at("bots"), at("bot", { botId: "writer" })])).toBe(false);
  });

  it("opens what a shared screen asks for in its place", () => {
    expect(frameRoute([at("bots")])).toEqual({ kind: "stay" });
    expect(frameRoute([at("bots"), at("conversations")])).toEqual({
      kind: "tab",
      view: "conversations",
    });
    expect(frameRoute([at("bots"), at("bot", { botId: "writer" })])).toEqual({
      kind: "open-bot",
      botId: "writer",
    });
    // New chat with one Bot asks for an empty chat, not the Bot's newest.
    expect(frameRoute([at("bots"), at("bot", { botId: "writer", fresh: "1" })])).toEqual({
      kind: "open-bot",
      botId: "writer",
      fresh: true,
    });
    expect(frameRoute([at("bots"), at("new-bot")])).toEqual({ kind: "new-bot" });
    // A Bot's setup is its Bot panel; with no Bot named it is not a place.
    expect(frameRoute([at("bots"), at("bot-setup", { botId: "writer" })])).toEqual({
      kind: "bot-panel",
      botId: "writer",
    });
    expect(frameRoute([at("bots"), at("bot-setup")])).toEqual({
      kind: "not-here",
      view: "bot-setup",
    });
    // Routines are a place now: the list, one routine and the form over either stay on the stack.
    expect(frameRoute([at("bots"), at("routines")])).toEqual({ kind: "routines" });
    expect(frameRoute([at("bots"), at("routines"), at("routine", { routineId: "r1" })])).toEqual({
      kind: "routines",
    });
    expect(frameRoute([at("bots"), at("routines"), at("routine-form")])).toEqual({
      kind: "routines",
    });
    expect(ROUTINE_VIEWS).toEqual(new Set(["routines", "routine", "routine-form"]));
    // Memory and Skills are a place too: the lists, one skill and the note where a skill changes.
    expect(frameRoute([at("bots"), at("memory", { botId: "writer" })])).toEqual({ kind: "upkeep" });
    expect(frameRoute([at("bots"), at("skills")])).toEqual({ kind: "upkeep" });
    expect(frameRoute([at("bots"), at("skills"), at("skill", { slug: "recap" })])).toEqual({
      kind: "upkeep",
    });
    expect(frameRoute([at("bots"), at("skills"), at("skill-form")])).toEqual({ kind: "upkeep" });
    // Apps (what one Bot can use) and the computer's connections list are in the same place.
    expect(frameRoute([at("bots"), at("plugins", { botId: "writer" })])).toEqual({
      kind: "upkeep",
    });
    expect(frameRoute([at("bots"), at("plugins"), at("connections")])).toEqual({ kind: "upkeep" });
    expect(UPKEEP_VIEWS).toEqual(
      new Set([
        "memory",
        "skills",
        "skill",
        "skill-form",
        "connections",
        "plugins",
        "bot-activity",
      ]),
    );
    // There is no Vault screen here: saved sign-ins live in Settings, so an old link says so.
    expect(frameRoute([at("bots"), at("vault")])).toEqual({ kind: "not-here", view: "vault" });
    // A Bot's Activity is in the same place; a row of it opens one of that Bot's chats.
    expect(frameRoute([at("bots"), at("bot-activity", { botId: "writer" })])).toEqual({
      kind: "upkeep",
    });
    expect(
      frameRoute([
        at("bots"),
        at("bot-activity", { botId: "writer" }),
        at("conversation", { channelId: "agent-1", agentId: "writer" }),
      ]),
    ).toEqual({ kind: "open-chat", botId: "writer", channelId: "agent-1" });
    // A conversation of the Chats list names only its own id: the frame finds the Bot.
    expect(frameRoute([at("bots"), at("conversation", { channelId: "chat-1" })])).toEqual({
      kind: "open-conversation",
      channelId: "chat-1",
    });
    // A team chat is a project's room, never a Bot's chat.
    expect(frameRoute([at("bots"), at("conversation", { channelId: "room:p1" })])).toEqual({
      kind: "open-room",
      projectId: "p1",
    });
    expect(
      frameRoute([at("bots"), at("conversation", { channelId: "room:p1", agentId: "writer" })]),
    ).toEqual({ kind: "open-room", projectId: "p1" });
    // A conversation with no chat named has nowhere to open.
    expect(frameRoute([at("bots"), at("conversation")])).toEqual({
      kind: "not-here",
      view: "conversation",
    });
    expect(frameRoute([at("bots"), at("new-conversation")])).toEqual({ kind: "new-chat" });
    expect(newChatIsOpen([at("bots"), at("new-conversation")])).toBe(true);
    expect(newChatIsOpen([at("bots"), at("conversations")])).toBe(false);
    expect(upkeepIsOpen([at("bots"), at("skills"), at("skill")])).toBe(true);
    expect(upkeepIsOpen([at("bots"), at("routines")])).toBe(false);
    expect(upkeepIsOpen([at("bots")])).toBe(false);
    expect(frameRoute([at("bots"), at("bot")])).toEqual({ kind: "not-here", view: "bot" });
  });

  it("opens Needs you under each of its names, at the request a notification names", () => {
    expect(frameRoute([at("approvals", { requestId: "owner:a1" })])).toEqual({
      kind: "needs-you",
      requestId: "owner:a1",
    });
    expect(frameRoute([at("bots"), at("needs-you")])).toEqual({
      kind: "needs-you",
      requestId: null,
    });
    // The old Needs you tab's link opens it too, and Custom rules are not offered.
    expect(frameRoute([at("bots"), at("notifications")])).toEqual({
      kind: "needs-you",
      requestId: null,
    });
    expect(frameRoute([at("bots"), at("rules")])).toEqual({ kind: "not-here", view: "rules" });
  });
});
