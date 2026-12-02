import { describe, expect, it, vi } from "vitest";
import { SONG_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/song-creation";
import type { SongBotDocument } from "@getpaseo/protocol/song-bots";
import type { SessionInboundMessage } from "@getpaseo/protocol/messages";
import {
  SongRoomTranscriptRequestSchema,
  SongRoomTranscriptResultSchema,
} from "@getpaseo/protocol/song-room-transcript";
import { requiredPermissionForInbound } from "../../../../server/authorization/operation-permissions.js";
import {
  createBotsSessionHandler,
  botsSessionFeatureFlags,
  type BotsSessionServices,
} from "../session/index.js";
import { createRoomTranscript } from "./transcript.js";

const label = (dotId: string) => ({
  [SONG_AGENT_DESCRIPTOR_LABEL]: JSON.stringify({
    version: 1,
    dotId,
    name: dotId,
    instructions: "x",
    createdAt: 1,
  }),
});
const bot = (id: string, name: string) =>
  ({ id, name, instructions: "i", spaceId: null }) as unknown as SongBotDocument["bots"][number];

function service() {
  const readDocument = vi.fn(async () => ({
    bots: [bot("coordinator-p", "Coordinator"), bot("research", "Research Bot")],
    projects: [{ id: "p", name: "Room", spaceId: null, dotIds: ["research"] }],
    chats: [],
  }));
  const readTail = vi.fn(async () => ({
    rows: [
      {
        seq: 1,
        timestamp: "2026-11-23T12:00:00.000Z",
        item: { type: "assistant_message" as const, text: "Found it." },
      },
    ],
    hasOlder: false,
  }));
  return {
    readDocument,
    readTail,
    transcript: createRoomTranscript({
      readDocument,
      agents: async () => [{ agentId: "agent-research", labels: label("research") }],
      authorizeAgent: async () => true,
      readTail,
    }),
  };
}

const request = {
  type: "song.room-transcript.request",
  requestId: "r1",
  request: { action: "read", projectId: "p" },
} as SessionInboundMessage;

function handlerFor(owner: boolean, mounted = true) {
  const s = service();
  const emit = vi.fn();
  const handler = createBotsSessionHandler({
    services: (mounted ? { roomTranscript: s.transcript } : {}) as unknown as BotsSessionServices,
    ownerAllowed: () => owner,
    callerId: () => "device",
    authorizeAgent: async () => true,
    signal: () => new AbortController().signal,
    emit,
  });
  return { ...s, handler, emit };
}

// COMPAT(songRoomTranscript, ADR-0186)
describe("room transcript at the session", () => {
  it("serves the Owner an attributed transcript", async () => {
    const f = handlerFor(true);
    await f.handler.dispatch(request);
    const sent = f.emit.mock.calls[0]![0];
    expect(sent.type).toBe("song.room-transcript.response");
    expect(sent.payload.error).toBeNull();
    expect(SongRoomTranscriptResultSchema.parse(sent.payload.result).entries[0]).toMatchObject({
      kind: "reply",
      botName: "Research Bot",
      text: "Found it.",
    });
  });

  it("denies a Viewer before the host reads anything", async () => {
    const f = handlerFor(false);
    await expect(f.handler.dispatch(request)).rejects.toThrow("SONG_ROOM_TRANSCRIPT_DENIED");
    expect(f.readDocument).not.toHaveBeenCalled();
    expect(f.readTail).not.toHaveBeenCalled();
    expect(f.emit).not.toHaveBeenCalled();
  });

  it("denies when the host did not mount the feature", async () => {
    const f = handlerFor(true, false);
    await expect(f.handler.dispatch(request)).rejects.toThrow("SONG_ROOM_TRANSCRIPT_DENIED");
  });

  it("reports a host code and never message text", async () => {
    const f = handlerFor(true);
    await f.handler.dispatch({
      ...request,
      request: { action: "read", projectId: "missing" },
    } as SessionInboundMessage);
    const sent = f.emit.mock.calls[0]![0];
    expect(sent.payload).toEqual({
      requestId: "r1",
      result: null,
      error: "SONG_ROOM_TRANSCRIPT_NOT_FOUND",
    });
  });

  it("is advertised only to an Owner session that has the service", () => {
    const flag = (owner: boolean, mounted: boolean) =>
      botsSessionFeatureFlags({
        allowsSongPages: () => owner,
        allowsSongCapability: (feature) => owner && (feature !== "roomTranscript" || mounted),
      }).songRoomTranscript;
    expect(flag(true, true)).toBe(true);
    expect(flag(true, false)).toBe(false);
    expect(flag(false, true)).toBe(false);
  });

  it("needs the daemon.manage permission both ways, so a Viewer session is refused before any handler", () => {
    expect(requiredPermissionForInbound(request)).toBe("daemon.manage");
  });

  it("has a strict request: the client names a project and a page, never Bots or conversations", () => {
    expect(
      SongRoomTranscriptRequestSchema.safeParse({ action: "read", projectId: "p", botIds: ["x"] })
        .success,
    ).toBe(false);
    expect(
      SongRoomTranscriptRequestSchema.safeParse({ action: "read", projectId: "p", agentId: "x" })
        .success,
    ).toBe(false);
  });
});
