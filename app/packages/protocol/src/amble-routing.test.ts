import { expect, test } from "vitest";
import {
  ambleRoutingModelId,
  parseAmbleRoutingStrategy,
  parseRoutingBackupIds,
  AmbleRoutingListGetResponseSchema,
  AmbleRoutingListSaveRequestSchema,
  AmbleRoutingUsageGetResponseSchema,
  AMBLE_ROUTING_MAX_ENTRIES,
} from "./amble-routing.js";
import { SessionInboundMessageSchema, SessionOutboundMessageSchema } from "./messages.js";

test("routing models carry a mode, and an older plain id stays priority", () => {
  expect(ambleRoutingModelId("round-robin")).toBe("amble-routing:round-robin");
  expect(parseAmbleRoutingStrategy("amble-routing:round-robin")).toBe("round-robin");
  expect(parseAmbleRoutingStrategy("amble-routing/least-used")).toBe("least-used");
  expect(parseAmbleRoutingStrategy("amble-routing")).toBe("priority");
  expect(parseAmbleRoutingStrategy(undefined)).toBe("priority");
  expect(parseAmbleRoutingStrategy("unknown")).toBe("priority");
});

test("a request from a newer client keeps working: unknown optional fields are ignored", () => {
  const parsed = AmbleRoutingListSaveRequestSchema.parse({
    type: "amble.routing.list.save.request",
    requestId: "r",
    futureRequestField: 1,
    list: {
      entries: [{ id: "a", providerId: "p", futureEntryField: true }],
      futureListField: [],
    },
  });
  expect(JSON.stringify(parsed)).not.toContain("future");
});

test("a response from an older host that lacks the later optional fields still parses", () => {
  expect(
    AmbleRoutingListGetResponseSchema.parse({
      type: "amble.routing.list.get.response",
      payload: {
        requestId: "r",
        list: { entries: [{ id: "a", providerId: "p" }], revision: "abc" },
        error: null,
      },
    }).payload.list?.entries,
  ).toHaveLength(1);
  expect(
    AmbleRoutingUsageGetResponseSchema.parse({
      type: "amble.routing.usage.get.response",
      payload: { requestId: "r", entries: [], error: null },
    }).payload.entries,
  ).toEqual([]);
});

test("the session unions carry all three routing operations in both directions", () => {
  for (const type of [
    "amble.routing.list.get.request",
    "amble.routing.usage.get.request",
  ] as const) {
    expect(SessionInboundMessageSchema.parse({ type, requestId: "r" }).type).toBe(type);
  }
  expect(
    SessionInboundMessageSchema.parse({
      type: "amble.routing.list.save.request",
      requestId: "r",
      list: { entries: [] },
    }).type,
  ).toBe("amble.routing.list.save.request");
  for (const type of [
    "amble.routing.list.get.response",
    "amble.routing.list.save.response",
  ] as const) {
    expect(
      SessionOutboundMessageSchema.parse({
        type,
        payload: { requestId: "r", list: null, error: null },
      }).type,
    ).toBe(type);
  }
});

test("lists are bounded and entries need an id and a connection", () => {
  const tooMany = Array.from({ length: 51 }, (_, index) => ({ id: `e${index}`, providerId: "p" }));
  const parse = (entries: unknown) =>
    AmbleRoutingListSaveRequestSchema.safeParse({
      type: "amble.routing.list.save.request",
      requestId: "r",
      list: { entries },
    }).success;
  expect(parse(tooMany)).toBe(false);
  expect(parse([{ id: "", providerId: "p" }])).toBe(false);
  expect(parse([{ id: "a" }])).toBe(false);
});

test("activeEntryId on the usage response is optional in both directions", () => {
  const base = { requestId: "r", entries: [], error: null };
  const parse = (payload: object) =>
    AmbleRoutingUsageGetResponseSchema.parse({
      type: "amble.routing.usage.get.response",
      payload,
    }).payload;
  expect(parse(base).activeEntryId).toBeUndefined();
  expect(parse({ ...base, activeEntryId: "e1" }).activeEntryId).toBe("e1");
});

test("the usage response carries per-connection readings additively", () => {
  const parse = (payload: object) =>
    AmbleRoutingUsageGetResponseSchema.parse({
      type: "amble.routing.usage.get.response",
      payload: { requestId: "r", entries: [], error: null, ...payload },
    }).payload;
  expect(parse({}).connections).toBeUndefined();
  expect(
    parse({
      connections: [
        {
          providerId: "codex",
          usedPct: 87,
          backAt: null,
          runsOutAt: "2026-12-05T20:30:00.000Z",
          observedAt: "2026-12-05T20:00:00.000Z",
        },
        {
          providerId: "codex",
          modelId: "gpt-5",
          usedPct: 40,
          backAt: "2026-12-05T21:40:00.000Z",
        },
      ],
    }).connections,
  ).toEqual([
    {
      providerId: "codex",
      usedPct: 87,
      backAt: null,
      runsOutAt: "2026-12-05T20:30:00.000Z",
      observedAt: "2026-12-05T20:00:00.000Z",
    },
    {
      providerId: "codex",
      modelId: "gpt-5",
      usedPct: 40,
      backAt: "2026-12-05T21:40:00.000Z",
    },
  ]);
});

test("the list diagnostic is optional and has the shape the UI reads", () => {
  const parse = (list: object) =>
    AmbleRoutingListGetResponseSchema.parse({
      type: "amble.routing.list.get.response",
      payload: { requestId: "r", list, error: null },
    }).payload.list;
  const base = { entries: [], revision: "abc" };
  expect(parse(base)?.diagnostic).toBeUndefined();
  expect(
    parse({
      ...base,
      diagnostic: { code: "AMBLE_ROUTING_LIST_QUARANTINED", message: "A copy was kept." },
    })?.diagnostic,
  ).toEqual({ code: "AMBLE_ROUTING_LIST_QUARANTINED", message: "A copy was kept." });
});

test("a Bot backup list is an ordered, deduplicated array of entry ids", () => {
  expect(parseRoutingBackupIds(undefined)).toEqual([]);
  expect(parseRoutingBackupIds("")).toEqual([]);
  expect(parseRoutingBackupIds("not json")).toEqual([]);
  expect(parseRoutingBackupIds(JSON.stringify({ id: "e1" }))).toEqual([]);
  expect(
    parseRoutingBackupIds(JSON.stringify(["e2", " e1 ", "e2", 3, "", "x".repeat(201)])),
  ).toEqual(["e2", "e1"]);
  expect(
    parseRoutingBackupIds(
      JSON.stringify(
        Array.from({ length: AMBLE_ROUTING_MAX_ENTRIES + 5 }, (_, index) => `e${index}`),
      ),
    ),
  ).toHaveLength(AMBLE_ROUTING_MAX_ENTRIES);
});
