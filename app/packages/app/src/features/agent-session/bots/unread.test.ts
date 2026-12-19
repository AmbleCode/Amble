// Based on hermes-conduit (MIT): Hermes Conduit desktop test/botsUnread.test.ts,
// github.com/kaishi00/hermes-conduit-desktop at 9670763, Copyright (c) 2026 Hermes Conduit.
// Rewritten for Amble's device-local Bot and project room ids.
import { beforeEach, describe, expect, test } from "vitest";
import {
  botUnread,
  clearBotsSeen,
  loadBotsSeen,
  markBotSeen,
  markRoomSeen,
  mergeBotsSeen,
  roomUnread,
  saveBotsSeen,
  seeBot,
  seeRoom,
  seedRooms,
  type BotsSeen,
} from "./unread";

const seen = (): BotsSeen => ({ baseline: 1000, bots: {}, rooms: {} });

describe("the Bots Home unread dots", () => {
  beforeEach(() => clearBotsSeen());

  test("reads a Bot chat from before the first look as read, and a newer reply as unread until seen", () => {
    let state = seen();
    expect(botUnread(state, "atlas", 900)).toBe(false);
    expect(botUnread(state, "atlas", 2000)).toBe(true);
    expect(botUnread(state, "atlas", 2000, true)).toBe(false);
    state = seeBot(state, "atlas", 2000);
    expect(botUnread(state, "atlas", 2000)).toBe(false);
    expect(botUnread(state, "atlas", 3000)).toBe(true);
    expect(seeBot(state, "atlas", 1500)).toBe(state);
    expect(botUnread(state, "quiet", undefined)).toBe(false);
  });

  test("starts a room read at what it held when first listed, and dots it for later activity until seen", () => {
    let state = seedRooms(seen(), [
      { projectId: "room-1", activityAt: 10 },
      { projectId: "room-2" },
    ]);
    expect(roomUnread(state, "room-1", 10)).toBe(false);
    expect(roomUnread(state, "room-2", 4)).toBe(false);
    expect(seedRooms(state, [{ projectId: "room-1", activityAt: 12 }])).toBe(state);
    expect(roomUnread(state, "room-1", 12)).toBe(true);
    expect(roomUnread(state, "room-1", 12, true)).toBe(false);
    state = seeRoom(state, "room-1", 12);
    expect(roomUnread(state, "room-1", 12)).toBe(false);
    expect(seeRoom(state, "room-1", 3)).toBe(state);
  });

  test("keeps its baseline and marks across a relaunch", () => {
    const first = loadBotsSeen(5000);
    expect(first.baseline).toBe(5000);
    saveBotsSeen(seeRoom(seeBot(first, "atlas", 6000), "room-1", 2));
    const again = loadBotsSeen(9000);
    expect(again.baseline).toBe(5000);
    expect(botUnread(again, "atlas", 6000)).toBe(false);
    expect(roomUnread(again, "room-1", 3)).toBe(true);
  });

  test("keeps another window's marks when two write", () => {
    const mine = seeBot(seen(), "atlas", 2000);
    const theirs = seeRoom(seeBot(seen(), "atlas", 1500), "room-1", 7);
    const both = mergeBotsSeen(theirs, mine);
    expect(both.bots.atlas).toBe(2000);
    expect(both.rooms["room-1"]).toBe(7);
  });

  test("marking a Bot or room read saves at once", () => {
    saveBotsSeen(seen());
    markBotSeen("atlas", 3000);
    expect(botUnread(loadBotsSeen(), "atlas", 3000)).toBe(false);
    markRoomSeen("room-1", 42);
    expect(roomUnread(loadBotsSeen(), "room-1", 43)).toBe(true);
    markRoomSeen("room-1", 43);
    expect(roomUnread(loadBotsSeen(), "room-1", 43)).toBe(false);
  });
});
