import { expect, test } from "vitest";
import {
  ServerInfoStatusPayloadSchema,
  SessionInboundMessageSchema,
  SessionOutboundMessageSchema,
} from "./messages.js";
import {
  SongChordsMemoryCallRequestSchema,
  SongChordsMemoryCallResponseSchema,
} from "./song-chords-memory.js";

// COMPAT(songChordsMemory): additive, optional and strict in both directions.
const decide = {
  type: "song.chords-memory.request",
  requestId: "r1",
  request: {
    action: "decide",
    botId: "bot-a",
    proposalId: "p1",
    expectedDigest: "a".repeat(64),
    decision: "approve",
  },
} as const;

test("the review request is part of the session unions and strict", () => {
  expect(SongChordsMemoryCallRequestSchema.safeParse(decide).success).toBe(true);
  expect(SessionInboundMessageSchema.safeParse(decide).success).toBe(true);
  // A decision must carry the digest the owner saw; extra authority fields are rejected.
  expect(
    SongChordsMemoryCallRequestSchema.safeParse({
      ...decide,
      request: { ...decide.request, expectedDigest: "short" },
    }).success,
  ).toBe(false);
  expect(
    SongChordsMemoryCallRequestSchema.safeParse({
      ...decide,
      request: { ...decide.request, projectId: "other" },
    }).success,
  ).toBe(false);
  expect(
    SongChordsMemoryCallRequestSchema.safeParse({
      ...decide,
      request: { action: "apply", botId: "bot-a" },
    }).success,
  ).toBe(false);
});

test("the response carries an explicit unknown outcome and requires a re-read", () => {
  const response = {
    type: "song.chords-memory.response",
    payload: {
      requestId: "r1",
      result: { proposals: [], outcome: "unknown", rereadRequired: true },
      error: null,
    },
  };
  expect(SongChordsMemoryCallResponseSchema.safeParse(response).success).toBe(true);
  expect(SessionOutboundMessageSchema.safeParse(response).success).toBe(true);
  expect(
    SongChordsMemoryCallResponseSchema.safeParse({
      ...response,
      payload: {
        ...response.payload,
        result: { proposals: [], outcome: "maybe", rereadRequired: true },
      },
    }).success,
  ).toBe(false);
});

test("hosts that predate the feature flag still parse, and the flag is optional", () => {
  const base = { status: "server_info", serverId: "host" };
  expect(ServerInfoStatusPayloadSchema.safeParse(base).success).toBe(true);
  const withFlag = ServerInfoStatusPayloadSchema.safeParse({
    ...base,
    features: { songChordsMemory: true },
  });
  expect(withFlag.success).toBe(true);
  expect(
    ServerInfoStatusPayloadSchema.safeParse({ ...base, features: { songChordsMemory: "yes" } })
      .success,
  ).toBe(false);
});
