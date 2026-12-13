import { describe, expect, test } from "vitest";
import {
  ServerInfoStatusPayloadSchema,
  SessionInboundMessageSchema,
  WSOutboundMessageSchema,
} from "./messages.js";
import { validateWSOutboundMessage } from "./validation/ws-outbound.js";

describe("password manager messages", () => {
  test("registers the request, bounds the master password and rejects unknown managers", () => {
    const base = {
      type: "password_managers.manage.request",
      requestId: "r",
      action: "unlock",
      manager: "bitwarden",
    };
    expect(SessionInboundMessageSchema.parse({ ...base, masterPassword: "x" })).toMatchObject(base);
    expect(
      SessionInboundMessageSchema.safeParse({ ...base, masterPassword: "x".repeat(1025) }).success,
    ).toBe(false);
    expect(SessionInboundMessageSchema.safeParse({ ...base, manager: "lastpass" }).success).toBe(
      false,
    );
    expect(SessionInboundMessageSchema.safeParse({ ...base, action: "read" }).success).toBe(false);
    const { requestId: _omit, ...missing } = base;
    expect(SessionInboundMessageSchema.safeParse(missing).success).toBe(false);
  });

  test("the response passes both validators and has no field that could hold a login", () => {
    const frame = {
      type: "session",
      message: {
        type: "password_managers.manage.response",
        payload: {
          requestId: "r",
          managers: [
            {
              id: "bitwarden",
              detected: true,
              enabled: true,
              unlocked: false,
              version: "2024.1.0",
            },
          ],
        },
      },
    };
    expect(WSOutboundMessageSchema.parse(frame)).toEqual(frame);
    expect(validateWSOutboundMessage(frame)).toEqual({ success: true, data: frame, skipped: [] });
    const bad = {
      type: "session",
      message: {
        type: "password_managers.manage.response",
        payload: { requestId: "r", managers: [{ id: "bitwarden" }] },
      },
    };
    expect(WSOutboundMessageSchema.safeParse(bad).success).toBe(false);
    expect(validateWSOutboundMessage(bad).success).toBe(false);
  });

  test("an installed tool that is not answering survives both validators", () => {
    const frame = {
      type: "session",
      message: {
        type: "password_managers.manage.response",
        payload: {
          requestId: "r",
          managers: [
            {
              id: "bitwarden",
              detected: true,
              enabled: true,
              unlocked: false,
              notAnswering: true,
            },
          ],
        },
      },
    };
    expect(WSOutboundMessageSchema.parse(frame)).toEqual(frame);
    expect(validateWSOutboundMessage(frame)).toEqual({ success: true, data: frame, skipped: [] });
  });

  test("the capability is optional so hosts without it still parse", () => {
    const base = { status: "server_info", serverId: "host", features: { siteLogins: true } };
    expect(ServerInfoStatusPayloadSchema.parse(base).features?.passwordManagers).toBeUndefined();
    expect(
      ServerInfoStatusPayloadSchema.parse({ ...base, features: { passwordManagers: true } })
        .features?.passwordManagers,
    ).toBe(true);
  });
});
