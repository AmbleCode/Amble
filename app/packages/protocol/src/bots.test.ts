import { expect, test } from "vitest";
import {
  BOT_LOOK_MAX_LENGTH,
  BotDocumentSchema,
  BotsSessionRequestSchema,
  BotsSessionResponseSchema,
} from "./bots.js";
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

test("Bot metadata wire is additive and exact in both session unions", () => {
  const request = {
    type: "bot.bots.request",
    requestId: "one",
    request: { action: "save", expectedGeneration: 0, document },
  };
  const response = {
    type: "bot.bots.response",
    payload: {
      requestId: "one",
      result: { type: "document", generation: 1, document },
      error: null,
    },
  };
  expect(BotsSessionRequestSchema.parse(request)).toEqual(request);
  expect(SessionInboundMessageSchema.parse(request)).toEqual(request);
  expect(BotsSessionResponseSchema.parse(response)).toEqual(response);
  expect(SessionOutboundMessageSchema.parse(response)).toEqual(response);
  expect(
    BotsSessionResponseSchema.parse({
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
    type: "bot.bots.request",
    requestId: "look-read",
    request: { action: "look" },
  };
  const written = {
    type: "bot.bots.request",
    requestId: "look-write",
    request: { action: "set_look", look: "orb" },
  };
  expect(SessionInboundMessageSchema.parse(read)).toEqual(read);
  expect(SessionInboundMessageSchema.parse(written)).toEqual(written);
  const answer = {
    type: "bot.bots.response",
    payload: { requestId: "look-read", result: { type: "look", look: null }, error: null },
  };
  expect(SessionOutboundMessageSchema.parse(answer)).toEqual(answer);
  // The existing document actions keep their exact shape and do not carry the look.
  expect(
    BotsSessionRequestSchema.safeParse({
      type: "bot.bots.request",
      requestId: "save",
      request: { action: "save", expectedGeneration: 0, document },
    }).success,
  ).toBe(true);
  expect(
    BotsSessionRequestSchema.safeParse({
      type: "bot.bots.request",
      requestId: "look-read",
      request: { action: "look", document },
    }).success,
  ).toBe(false);
  for (const look of ["", "pet".repeat(30), 7]) {
    expect(
      BotsSessionRequestSchema.safeParse({
        type: "bot.bots.request",
        requestId: "look-write",
        request: { action: "set_look", look },
      }).success,
      JSON.stringify(look),
    ).toBe(false);
  }
  const atLimit = "x".repeat(BOT_LOOK_MAX_LENGTH);
  expect(
    BotsSessionRequestSchema.safeParse({
      type: "bot.bots.request",
      requestId: "look-write",
      request: { action: "set_look", look: atLimit },
    }).success,
  ).toBe(true);
  expect(
    BotsSessionRequestSchema.safeParse({
      type: "bot.bots.request",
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
    features: { botSync: true },
  });
  expect(next.success && next.data.features?.botSync).toBe(true);
});

test("wire rejects private extras, excessive definitions and dangling assignments", () => {
  expect(BotDocumentSchema.safeParse({ ...document, apiKey: "private" }).success).toBe(false);
  expect(
    BotDocumentSchema.safeParse({ ...document, bots: Array(65).fill(document.bots[0]) }).success,
  ).toBe(false);
  expect(
    BotDocumentSchema.safeParse({
      ...document,
      projects: [{ id: "project", name: "Project", spaceId: null, dotIds: ["missing"] }],
    }).success,
  ).toBe(false);
  expect(
    BotsSessionRequestSchema.safeParse({
      type: "bot.bots.request",
      requestId: "request",
      request: {
        action: "save",
        expectedGeneration: Number.MAX_SAFE_INTEGER + 1,
        document,
      },
    }).success,
  ).toBe(false);
});

test("a project carries optional Coordinator settings from a fixed set of choices", () => {
  const project = { id: "p", name: "Project", spaceId: null, dotIds: [] };
  const parse = (projects: unknown[]) => BotDocumentSchema.safeParse({ ...document, projects });
  expect(parse([project]).success).toBe(true);
  expect(
    parse([{ ...project, coordinatorSettings: { checkIn: "milestones", detail: "brief" } }])
      .success,
  ).toBe(true);
  expect(parse([{ ...project, coordinatorSettings: { detail: "loud" } }]).success).toBe(false);
  expect(parse([{ ...project, coordinatorSettings: { extra: true } }]).success).toBe(false);
});
