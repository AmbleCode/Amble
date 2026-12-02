import { expect, test } from "vitest";
import {
  SONG_BOT_LOOK_MAX_LENGTH,
  SongBotDocumentSchema,
  SongBotsSessionRequestSchema,
  SongBotsSessionResponseSchema,
} from "./song-bots.js";
import {
  SessionInboundMessageSchema,
  SessionOutboundMessageSchema,
  ServerInfoStatusPayloadSchema,
} from "./messages.js";

const document = {
  version: 1,
  bots: [{ id: "bot", name: "Bot", instructions: "Specialist", spaceId: null }],
  spaces: [],
  projects: [],
  chats: [],
};

test("Music metadata wire is additive and exact in both session unions", () => {
  const request = {
    type: "song.bots.request",
    requestId: "one",
    request: { action: "save", expectedGeneration: 0, document },
  };
  const response = {
    type: "song.bots.response",
    payload: {
      requestId: "one",
      result: { type: "document", generation: 1, document },
      error: null,
    },
  };
  expect(SongBotsSessionRequestSchema.parse(request)).toEqual(request);
  expect(SessionInboundMessageSchema.parse(request)).toEqual(request);
  expect(SongBotsSessionResponseSchema.parse(response)).toEqual(response);
  expect(SessionOutboundMessageSchema.parse(response)).toEqual(response);
  expect(
    SongBotsSessionResponseSchema.parse({
      ...response,
      payload: {
        requestId: "one",
        result: { type: "conflict", generation: 3 },
        error: null,
      },
    }).payload.result,
  ).toEqual({ type: "conflict", generation: 3 });
});

test("the computer look is an optional action on the existing Bots pair", () => {
  const read = {
    type: "song.bots.request",
    requestId: "look-read",
    request: { action: "look" },
  };
  const written = {
    type: "song.bots.request",
    requestId: "look-write",
    request: { action: "set_look", look: "orb" },
  };
  expect(SessionInboundMessageSchema.parse(read)).toEqual(read);
  expect(SessionInboundMessageSchema.parse(written)).toEqual(written);
  const answer = {
    type: "song.bots.response",
    payload: { requestId: "look-read", result: { type: "look", look: null }, error: null },
  };
  expect(SessionOutboundMessageSchema.parse(answer)).toEqual(answer);
  // The existing document actions keep their exact shape and do not carry the look.
  expect(
    SongBotsSessionRequestSchema.safeParse({
      type: "song.bots.request",
      requestId: "save",
      request: { action: "save", expectedGeneration: 0, document },
    }).success,
  ).toBe(true);
  expect(
    SongBotsSessionRequestSchema.safeParse({
      type: "song.bots.request",
      requestId: "look-read",
      request: { action: "look", document },
    }).success,
  ).toBe(false);
  for (const look of ["", "pet".repeat(30), 7]) {
    expect(
      SongBotsSessionRequestSchema.safeParse({
        type: "song.bots.request",
        requestId: "look-write",
        request: { action: "set_look", look },
      }).success,
      JSON.stringify(look),
    ).toBe(false);
  }
  const atLimit = "x".repeat(SONG_BOT_LOOK_MAX_LENGTH);
  expect(
    SongBotsSessionRequestSchema.safeParse({
      type: "song.bots.request",
      requestId: "look-write",
      request: { action: "set_look", look: atLimit },
    }).success,
  ).toBe(true);
  expect(
    SongBotsSessionRequestSchema.safeParse({
      type: "song.bots.request",
      requestId: "look-write",
      request: { action: "set_look", look: `${atLimit}x` },
    }).success,
  ).toBe(false);
});

test("old host capability omission remains accepted", () => {
  const base = { status: "server_info", serverId: "host" };
  const old = ServerInfoStatusPayloadSchema.safeParse(base);
  expect(old.success).toBe(true);
  const next = ServerInfoStatusPayloadSchema.safeParse({
    ...base,
    features: { songBotSync: true },
  });
  expect(next.success && next.data.features?.songBotSync).toBe(true);
});

test("wire rejects private extras, excessive definitions and dangling assignments", () => {
  expect(SongBotDocumentSchema.safeParse({ ...document, apiKey: "private" }).success).toBe(false);
  expect(
    SongBotDocumentSchema.safeParse({ ...document, bots: Array(65).fill(document.bots[0]) })
      .success,
  ).toBe(false);
  expect(
    SongBotDocumentSchema.safeParse({
      ...document,
      projects: [{ id: "project", name: "Project", spaceId: null, dotIds: ["missing"] }],
    }).success,
  ).toBe(false);
  expect(
    SongBotsSessionRequestSchema.safeParse({
      type: "song.bots.request",
      requestId: "request",
      request: {
        action: "save",
        expectedGeneration: Number.MAX_SAFE_INTEGER + 1,
        document,
      },
    }).success,
  ).toBe(false);
});
