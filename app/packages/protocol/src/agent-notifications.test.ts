import { expect, test } from "vitest";
import { AgentNotificationMutesSchema, isAgentNotificationMuted } from "./agent-notifications";
import {
  ClientHeartbeatMessageSchema,
  RegisterPushTokenMessageSchema,
  SessionInboundMessageSchema,
  SessionOutboundMessageSchema,
} from "./messages";

test.each([15, 60, 120, 480, 1440])(
  "%i minute agent mute expires at the exact deadline without a cleanup task",
  (minutes) => {
    const start = 1_000_000;
    const until = start + minutes * 60_000;
    const mutes = { agent: until };
    expect(isAgentNotificationMuted(mutes, "agent", start)).toBe(true);
    expect(isAgentNotificationMuted(mutes, "agent", until - 1)).toBe(true);
    expect(isAgentNotificationMuted(mutes, "agent", until)).toBe(false);
    expect(isAgentNotificationMuted(mutes, "other", start)).toBe(false);
  },
);

test("agent mute off is indefinite; absent IDs and legacy preferences remain enabled", () => {
  expect(isAgentNotificationMuted({ agent: null }, "agent", Number.MAX_SAFE_INTEGER)).toBe(true);
  expect(isAgentNotificationMuted(undefined, "agent")).toBe(false);
  expect(isAgentNotificationMuted({ agent: null }, undefined)).toBe(false);
  expect(isAgentNotificationMuted({}, "toString")).toBe(false);
});

test.each([-1, 1.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1, "off", {}])(
  "rejects invalid agent mute deadline %s",
  (value) => {
    expect(AgentNotificationMutesSchema.safeParse({ agent: value }).success).toBe(false);
  },
);

test("agent IDs and mute map size are bounded", () => {
  expect(AgentNotificationMutesSchema.safeParse({ "": null }).success).toBe(false);
  expect(AgentNotificationMutesSchema.safeParse({ ["x".repeat(513)]: null }).success).toBe(false);
  const entries = Object.fromEntries(Array.from({ length: 2000 }, (_, i) => [`a${i}`, null]));
  expect(AgentNotificationMutesSchema.safeParse(entries).success).toBe(true);
  expect(AgentNotificationMutesSchema.safeParse({ ...entries, extra: null }).success).toBe(false);
});

test("heartbeat and push registration carry optional agent mutes", () => {
  const heartbeat = {
    type: "client_heartbeat",
    deviceType: "mobile",
    focusedAgentId: null,
    lastActivityAt: "2026-12-17T00:00:00.000Z",
    appVisible: false,
  };
  const token = { type: "register_push_token", token: "ExponentPushToken[test]" };
  for (const [schema, message] of [
    [ClientHeartbeatMessageSchema, heartbeat],
    [RegisterPushTokenMessageSchema, token],
  ] as const) {
    expect(schema.parse(message).agentNotificationMutes).toBeUndefined();
    expect(
      schema.parse({ ...message, agentNotificationMutes: { agent: null } }).agentNotificationMutes,
    ).toEqual({ agent: null });
    expect(schema.safeParse({ ...message, agentNotificationMutes: { agent: -1 } }).success).toBe(
      false,
    );
  }
});

test("parses agent mark unread request and response", () => {
  expect(
    SessionInboundMessageSchema.parse({
      type: "agent.mark_unread.request",
      agentId: "agent-1",
      requestId: "req-mark-agent",
    }),
  ).toEqual({
    type: "agent.mark_unread.request",
    agentId: "agent-1",
    requestId: "req-mark-agent",
  });
  expect(
    SessionOutboundMessageSchema.parse({
      type: "agent.mark_unread.response",
      payload: {
        requestId: "req-mark-agent",
        agentId: "agent-1",
        success: true,
        error: null,
      },
    }),
  ).toEqual({
    type: "agent.mark_unread.response",
    payload: { requestId: "req-mark-agent", agentId: "agent-1", success: true, error: null },
  });
});
