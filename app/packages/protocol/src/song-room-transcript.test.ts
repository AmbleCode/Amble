import { describe, expect, it } from "vitest";
import {
  ROOM_TRANSCRIPT_PAGE_MAX,
  SongRoomTranscriptRequestSchema,
  SongRoomTranscriptResultSchema,
  SongRoomTranscriptSessionRequestSchema,
  SongRoomTranscriptSessionResponseSchema,
} from "./song-room-transcript.js";
import {
  ServerInfoStatusPayloadSchema,
  SessionInboundMessageSchema,
  SessionOutboundMessageSchema,
} from "./messages.js";

describe("room transcript messages (ADR-0186)", () => {
  it("accepts a read of a project page and refuses anything that names Bots or conversations", () => {
    expect(
      SongRoomTranscriptRequestSchema.safeParse({ action: "read", projectId: "p" }).success,
    ).toBe(true);
    expect(
      SongRoomTranscriptRequestSchema.safeParse({
        action: "read",
        projectId: "p",
        limit: ROOM_TRANSCRIPT_PAGE_MAX,
        cursor: "1|2|a",
      }).success,
    ).toBe(true);
    for (const bad of [
      { action: "read" },
      { action: "read", projectId: "" },
      { action: "read", projectId: "p", limit: 0 },
      { action: "read", projectId: "p", limit: ROOM_TRANSCRIPT_PAGE_MAX + 1 },
      { action: "read", projectId: "p", cursor: "x".repeat(201) },
      { action: "read", projectId: "p", botIds: ["a"] },
      { action: "read", projectId: "p", agentId: "a" },
      { action: "write", projectId: "p" },
    ])
      expect(SongRoomTranscriptRequestSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(
        false,
      );
  });

  it("bounds the result: one page, bounded text, no field a later host cannot add to", () => {
    const entry = {
      id: "a:1",
      kind: "reply",
      botId: "research",
      botName: "Research Bot",
      toBotId: null,
      toBotName: null,
      text: "hello",
      truncated: false,
      at: "2026-11-23T12:00:00.000Z",
    };
    const base = {
      type: "room_transcript",
      projectId: "p",
      entries: [entry],
      nextCursor: null,
      members: [{ botId: "research", name: "Research Bot", role: "member", readable: true }],
      windowLimited: false,
      membersLimited: false,
    };
    expect(SongRoomTranscriptResultSchema.safeParse(base).success).toBe(true);
    // A later host may add a field; an earlier app ignores it.
    expect(SongRoomTranscriptResultSchema.safeParse({ ...base, later: 1 }).success).toBe(true);
    expect(
      SongRoomTranscriptResultSchema.safeParse({
        ...base,
        entries: Array.from({ length: ROOM_TRANSCRIPT_PAGE_MAX + 1 }, () => entry),
      }).success,
    ).toBe(false);
    expect(
      SongRoomTranscriptResultSchema.safeParse({
        ...base,
        entries: [{ ...entry, text: "x".repeat(5000) }],
      }).success,
    ).toBe(false);
  });

  it("rides the session unions as an optional pair", () => {
    const request = {
      type: "song.room-transcript.request",
      requestId: "r",
      request: { action: "read", projectId: "p" },
    };
    expect(SongRoomTranscriptSessionRequestSchema.safeParse(request).success).toBe(true);
    expect(SessionInboundMessageSchema.safeParse(request).success).toBe(true);
    const response = {
      type: "song.room-transcript.response",
      payload: { requestId: "r", result: null, error: "SONG_ROOM_TRANSCRIPT_DENIED" },
    };
    expect(SongRoomTranscriptSessionResponseSchema.safeParse(response).success).toBe(true);
    expect(SessionOutboundMessageSchema.safeParse(response).success).toBe(true);
  });

  it("an earlier host that sends no flag still parses, and the flag is read only when true", () => {
    const old = ServerInfoStatusPayloadSchema.parse({
      status: "server_info",
      serverId: "earlier-host",
      features: { agUiProviders: true },
    });
    expect(old.features?.songRoomTranscript).toBeUndefined();
    const capable = ServerInfoStatusPayloadSchema.parse({
      status: "server_info",
      serverId: "host",
      features: { songRoomTranscript: true },
    });
    expect(capable.features?.songRoomTranscript).toBe(true);
  });

  it("changes no earlier message: the song.tracking request still parses as before", () => {
    expect(
      SessionInboundMessageSchema.safeParse({
        type: "song.tracking.request",
        requestId: "r",
        request: { action: "list" },
      }).success,
    ).toBe(true);
  });
});
