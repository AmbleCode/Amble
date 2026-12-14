import { describe, expect, it } from "vitest";
import {
  EventTriggersRequestSchema,
  EventTriggersResultSchema,
  EventTriggersSessionRequestSchema,
  EventTriggersSessionResponseSchema,
} from "./event-triggers.js";
import {
  ServerInfoStatusPayloadSchema,
  SessionInboundMessageSchema,
  SessionOutboundMessageSchema,
} from "./messages.js";

const agentId = "00000000-0000-4000-8000-0000000000b1";
const create = {
  action: "create",
  agentId,
  name: "Deploy finished",
  instruction: "Check it.",
  mode: "ask",
  source: { kind: "webhook" },
  expiresInDays: 7,
};

describe("event trigger management messages (ADR-0184)", () => {
  it("accepts each action", () => {
    for (const request of [
      { action: "list" },
      create,
      {
        ...create,
        mode: "act",
        source: {
          kind: "vendor",
          provider: "github",
          secret: "12345678",
          events: ["pull_request.opened"],
          filters: { repo: "a/b" },
        },
      },
      { action: "update", id: "t" },
      { action: "update", id: "t", events: ["issues.opened"], filters: {}, expiresInDays: 3 },
      { action: "set_enabled", id: "t", enabled: false },
      { action: "rotate", id: "t" },
      { action: "set_secret", id: "t", secret: "12345678" },
      { action: "delete", id: "t" },
    ])
      expect(EventTriggersRequestSchema.safeParse(request).success, request.action).toBe(true);
  });

  it("has no default cadence, mode or expiry, and refuses unknown fields", () => {
    const { mode: _mode, ...noMode } = create;
    const { expiresInDays: _days, ...noDays } = create;
    const slack = {
      kind: "vendor",
      provider: "slack",
      secret: "12345678",
      events: ["a"],
      filters: {},
    };
    for (const request of [
      noMode,
      noDays,
      { ...create, expiresInDays: 32 },
      { ...create, expiresInDays: 0 },
      { ...create, cadence: { type: "every", everyMs: 1 } },
      { ...create, source: { kind: "vendor", provider: "github" } },
      { ...create, source: slack },
      { action: "list", extra: 1 },
      { action: "get_secret", id: "t" },
      { action: "update", id: "t", mode: "act" },
      { action: "set_secret", id: "t", secret: "short" },
    ])
      expect(EventTriggersRequestSchema.safeParse(request).success).toBe(false);
  });

  it("a view has no field for a secret or a delivery address; only `issued` does, once", () => {
    const view = {
      id: "t",
      agentId,
      name: "n",
      instruction: "i",
      mode: "ask",
      source: {
        kind: "vendor",
        provider: "github",
        events: ["issues.opened"],
        filters: {},
        hasSecret: true,
      },
      state: "on",
      expiresAt: "2026-12-01T00:00:00.000Z",
      deliveries: 2,
      last: { state: "settled", code: null },
    };
    const parsed = EventTriggersResultSchema.parse({
      type: "triggers",
      triggers: [{ ...view, secret: "leak", token: "leak", path: "leak" }],
    });
    expect(JSON.stringify(parsed)).not.toContain("leak");
    expect(EventTriggersResultSchema.safeParse({ type: "triggers", triggers: [] }).success).toBe(
      true,
    );
  });

  it("rides the session unions and the optional flag, and earlier messages are unchanged", () => {
    const request = {
      type: "event.triggers.manage.request",
      requestId: "r",
      request: { action: "list" },
    };
    expect(EventTriggersSessionRequestSchema.safeParse(request).success).toBe(true);
    expect(SessionInboundMessageSchema.safeParse(request).success).toBe(true);
    const response = {
      type: "event.triggers.manage.response",
      payload: { requestId: "r", result: { type: "triggers", triggers: [] }, error: null },
    };
    expect(EventTriggersSessionResponseSchema.safeParse(response).success).toBe(true);
    expect(SessionOutboundMessageSchema.safeParse(response).success).toBe(true);
    const old = ServerInfoStatusPayloadSchema.parse({
      status: "server_info",
      serverId: "earlier-host",
      features: { botTracking: true },
    });
    expect(old.features?.eventTriggers).toBeUndefined();
    expect(
      ServerInfoStatusPayloadSchema.parse({
        status: "server_info",
        serverId: "h",
        features: { eventTriggers: true },
      }).features?.eventTriggers,
    ).toBe(true);
    expect(
      SessionInboundMessageSchema.safeParse({
        type: "agui.providers.manage.request",
        requestId: "r",
        request: { action: "list" },
      }).success,
    ).toBe(true);
  });
});

describe("who may start a trigger", () => {
  const vendor = {
    kind: "vendor",
    provider: "github",
    secret: "12345678",
    events: ["issues.opened"],
    filters: {},
  };

  it("is optional on create and update, so an earlier app still parses", () => {
    for (const request of [
      { ...create, source: vendor },
      { ...create, source: { ...vendor, senders: { users: ["*"] } } },
      { action: "update", id: "t", senders: { associations: ["OWNER"] } },
    ])
      expect(EventTriggersRequestSchema.safeParse(request).success).toBe(true);
    for (const senders of [{ associations: [] }, { associations: ["ADMIN"] }, { teams: ["a"] }])
      expect(
        EventTriggersRequestSchema.safeParse({ action: "update", id: "t", senders }).success,
      ).toBe(false);
  });
});
