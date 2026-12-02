import { describe, expect, test } from "vitest";
import { z } from "zod";
import {
  ServerInfoStatusPayloadSchema,
  SessionInboundMessageSchema,
  WSOutboundMessageSchema,
} from "./messages.js";
import { validateWSOutboundMessage } from "./validation/ws-outbound.js";

describe("saved site sign-in messages", () => {
  test.each([
    { type: "site_logins.list.request", requestId: "r" },
    { type: "site_logins.forget.request", requestId: "r", origin: "https://crm.acme.com" },
  ])("registers $type inbound and requires its fields", (request) => {
    expect(SessionInboundMessageSchema.parse(request)).toEqual(request);
    const { requestId: _omit, ...missing } = request;
    expect(SessionInboundMessageSchema.safeParse(missing).success).toBe(false);
  });

  test("forget needs a bounded, non-empty origin", () => {
    const base = { type: "site_logins.forget.request", requestId: "r" };
    expect(SessionInboundMessageSchema.safeParse({ ...base, origin: "" }).success).toBe(false);
    expect(
      SessionInboundMessageSchema.safeParse({ ...base, origin: "x".repeat(513) }).success,
    ).toBe(false);
  });

  test.each(["site_logins.list.response", "site_logins.forget.response"])(
    "%s passes the source and generated validators and carries no password field",
    (type) => {
      const login = {
        origin: "https://crm.acme.com",
        username: "a@b.co",
        savedAt: "2026-11-02T00:00:00.000Z",
      };
      const frame = {
        type: "session",
        message: { type, payload: { requestId: "r", logins: [login] } },
      };
      expect(WSOutboundMessageSchema.parse(frame)).toEqual(frame);
      expect(validateWSOutboundMessage(frame)).toEqual({ success: true, data: frame, skipped: [] });
      const bad = {
        type: "session",
        message: { type, payload: { requestId: "r", logins: [{ origin: "x" }] } },
      };
      expect(WSOutboundMessageSchema.safeParse(bad).success).toBe(false);
      expect(validateWSOutboundMessage(bad).success).toBe(false);
    },
  );

  test("older peers strip the optional capability and current peers accept its absence", () => {
    const legacy = z.object({
      status: z.literal("server_info"),
      serverId: z.string(),
      features: z.object({ serviceConnections: z.boolean().optional() }).optional(),
    });
    const current = {
      status: "server_info",
      serverId: "host",
      features: { serviceConnections: true, siteLogins: true },
    };
    expect(legacy.parse(current).features).toEqual({ serviceConnections: true });
    expect(ServerInfoStatusPayloadSchema.parse(current).features?.siteLogins).toBe(true);
    const without = {
      status: "server_info",
      serverId: "host",
      features: { serviceConnections: true },
    };
    expect(ServerInfoStatusPayloadSchema.parse(without).features?.siteLogins).toBeUndefined();
  });
});
