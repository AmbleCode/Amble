import { describe, expect, it } from "vitest";
import type { RoomTranscriptEntry } from "@getpaseo/protocol/song-room-transcript";
import { emptyDotsData, type DotsData } from "../model";
import {
  appendOlder,
  chronological,
  classifyTranscriptError,
  roomServerId,
  unreadableNames,
} from "./transcript-model";

const project = { id: "p", name: "Room", spaceId: null, dotIds: ["a"] };
const chat = (dotId: string, serverId: string | null, createdAt: number) => ({
  draftId: `${dotId}-${createdAt}`,
  dotId,
  pageId: null,
  title: "t",
  createdAt,
  serverId,
  workspaceId: "w",
  agentId: "x",
});
const entry = (id: string): RoomTranscriptEntry => ({
  id,
  kind: "reply",
  botId: "a",
  botName: "A",
  toBotId: null,
  toBotName: null,
  text: id,
  truncated: false,
  at: "2026-11-23T12:00:00.000Z",
});

describe("room transcript model", () => {
  it("maps the host's codes to what the Owner can do", () => {
    expect(classifyTranscriptError(new Error("SONG_ROOM_TRANSCRIPT_UNAVAILABLE"))).toBe(
      "unavailable",
    );
    expect(classifyTranscriptError(new Error("SONG_ROOM_TRANSCRIPT_DENIED"))).toBe("denied");
    expect(classifyTranscriptError(new Error("SONG_ROOM_TRANSCRIPT_NOT_FOUND"))).toBe("notFound");
    expect(classifyTranscriptError(new Error("timeout"))).toBe("error");
    expect(classifyTranscriptError("x")).toBe("error");
  });

  it("picks the computer of the Coordinator's newest chat, then any room Bot's, never another room's", () => {
    const data = (chats: DotsData["chats"]): DotsData => ({ ...emptyDotsData(), chats });
    expect(
      roomServerId(
        data([chat("a", "one", 9), chat("coordinator-p", "two", 1), chat("zzz", "three", 99)]),
        project,
      ),
    ).toBe("two");
    expect(roomServerId(data([chat("a", "one", 9), chat("zzz", "three", 99)]), project)).toBe(
      "one",
    );
    expect(roomServerId(data([chat("zzz", "three", 99), chat("a", null, 5)]), project)).toBeNull();
  });

  it("reads newest-first pages oldest first and never repeats an entry", () => {
    expect(chronological([entry("3"), entry("2"), entry("1")]).map((e) => e.id)).toEqual([
      "1",
      "2",
      "3",
    ]);
    expect(
      appendOlder([entry("3"), entry("2")], [entry("2"), entry("1")]).map((e) => e.id),
    ).toEqual(["3", "2", "1"]);
  });

  it("names the Bots that have no conversation to read", () => {
    expect(
      unreadableNames([
        { botId: "a", name: "A", role: "member", readable: true },
        { botId: "b", name: "B", role: "member", readable: false },
      ]),
    ).toEqual(["B"]);
  });
});
