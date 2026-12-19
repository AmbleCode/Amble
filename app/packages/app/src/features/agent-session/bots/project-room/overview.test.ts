import { describe, expect, test } from "vitest";
import type { DotChat, DotsData } from "../model";
import { chatToOpen } from "../bot-dock/data";
import { projectCoordinatorId } from "../project-board/model";
import { roomHasCoordinatorConversation, shownOverviewDestination } from "./overview";

const PROJECT_ID = "project-e6519658-6daf-4388-a979-f60ad03a7bb0";
const COORDINATOR_ID = projectCoordinatorId(PROJECT_ID);

function chat(partial: Partial<DotChat> & { draftId: string; createdAt: number }): DotChat {
  return {
    dotId: COORDINATOR_ID,
    pageId: null,
    title: "t",
    serverId: null,
    workspaceId: null,
    agentId: null,
    ...partial,
  } as DotChat;
}

const data = {
  tab: "dots",
  selectedDotId: COORDINATOR_ID,
  projects: [{ id: PROJECT_ID, name: "Marketing", spaceId: null, dotIds: [] }],
} as unknown as Pick<DotsData, "tab" | "selectedDotId" | "projects">;

const room = { destination: "room" as const, conversationKey: null, explicit: true };

describe("a project room does not hide an open Coordinator conversation", () => {
  test("the room shows its composer while no conversation is open", () => {
    expect(
      shownOverviewDestination({
        restoring: false,
        saved: room,
        conversationKey: null,
        tab: "dots",
        roomHasConversation: roomHasCoordinatorConversation(data, null),
      }),
    ).toBe("room");
  });

  test("an already-open Coordinator conversation shows instead of the empty composer", () => {
    // The room was chosen while this conversation was already open, so its key never changed.
    const key = "draft_msg_1795294482322_bjoisys6c";
    expect(roomHasCoordinatorConversation(data, key)).toBe(true);
    expect(
      shownOverviewDestination({
        restoring: false,
        saved: { ...room, conversationKey: key },
        conversationKey: key,
        tab: "dots",
        roomHasConversation: true,
      }),
    ).toBeNull();
  });

  test("a conversation of an ordinary bot, or no selection, leaves the room alone", () => {
    const bot = { ...data, selectedDotId: "song-bee4b60744fb8475d2ec7b98054da0c2dea54d29353968f9" };
    expect(roomHasCoordinatorConversation(bot, "key")).toBe(false);
    expect(roomHasCoordinatorConversation({ ...data, selectedDotId: null }, "key")).toBe(false);
    expect(roomHasCoordinatorConversation({ ...data, tab: "spaces" }, "key")).toBe(false);
  });

  test("the other overview destinations keep their existing rules", () => {
    const base = { restoring: false, conversationKey: "k", tab: "dots" as const };
    const bots = { destination: "bots" as const, conversationKey: "k", explicit: true };
    expect(shownOverviewDestination({ ...base, saved: bots, roomHasConversation: true })).toBe(
      "bots",
    );
    expect(
      shownOverviewDestination({
        ...base,
        saved: { destination: "bots", conversationKey: null, explicit: false },
        conversationKey: null,
        selectedBot: true,
        roomHasConversation: false,
      }),
    ).toBeNull();
    expect(
      shownOverviewDestination({
        ...base,
        saved: { destination: "bots", conversationKey: null, explicit: false },
        conversationKey: null,
        selectedBot: false,
        roomHasConversation: false,
      }),
    ).toBe("bots");
    expect(
      shownOverviewDestination({
        ...base,
        saved: { ...bots, conversationKey: "other" },
        roomHasConversation: false,
      }),
    ).toBeNull();
    expect(
      shownOverviewDestination({
        ...base,
        restoring: true,
        saved: bots,
        roomHasConversation: false,
      }),
    ).toBeNull();
  });
});

describe("opening the room restores the Coordinator's newest conversation", () => {
  test("picks the newest chat even when an older chat was never linked to an agent", () => {
    // Shape of the owner's real data: a stale chat with no agent and a newer, running one.
    const chats = [
      chat({ draftId: "old-unlinked", createdAt: 1795205292838 }),
      chat({
        draftId: "running",
        createdAt: 1795302546879,
        serverId: "srv_wVpt7ziF4RPw",
        workspaceId: "wks_fbb9dfa5b5da834d",
        agentId: "e0819a8f-4e1d-4024-ab9a-a4543cd461b5",
      }),
    ];
    expect(chatToOpen(chats, COORDINATOR_ID, undefined)?.draftId).toBe("running");
  });

  test("a Coordinator with no chat opens the composer, and a closed conversation stays closed", () => {
    expect(chatToOpen([], COORDINATOR_ID, undefined)).toBeUndefined();
  });
});
