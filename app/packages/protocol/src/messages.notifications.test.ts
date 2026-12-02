import { expect, test } from "vitest";
import {
  ClientHeartbeatMessageSchema,
  RegisterPushTokenMessageSchema,
  AgentAttentionRequiredMessageSchema,
} from "./messages";

const heartbeat = {
  type: "client_heartbeat",
  deviceType: "mobile",
  focusedAgentId: null,
  lastActivityAt: "2026-09-14T00:00:00.000Z",
  appVisible: false,
};
const token = { type: "register_push_token", token: "ExponentPushToken[test]" };
test.each(["mine", "all", "off"])(
  "notification mode %s is additive to existing heartbeat and push messages",
  (notificationMode) => {
    expect(
      ClientHeartbeatMessageSchema.parse({ ...heartbeat, notificationMode }).notificationMode,
    ).toBe(notificationMode);
    expect(
      RegisterPushTokenMessageSchema.parse({ ...token, notificationMode }).notificationMode,
    ).toBe(notificationMode);
    expect(ClientHeartbeatMessageSchema.parse(heartbeat).notificationMode).toBeUndefined();
    expect(RegisterPushTokenMessageSchema.parse(token).notificationMode).toBeUndefined();
    // An older host ignores the added field through its existing structural parser.
    expect(
      ClientHeartbeatMessageSchema.omit({ notificationMode: true }).parse({
        ...heartbeat,
        notificationMode,
      }),
    ).toEqual({ ...heartbeat, focusedTerminalId: null });
  },
);
test("new clients accept old attention messages and validate recipient ownership when supplied", () => {
  const message = {
    type: "agent_attention_required",
    payload: {
      agentId: "agent",
      reason: "finished",
      timestamp: "2026-09-14T00:00:00.000Z",
      shouldNotify: true,
    },
  };
  expect(AgentAttentionRequiredMessageSchema.parse(message).payload.isOwnPrompt).toBeUndefined();
  expect(
    AgentAttentionRequiredMessageSchema.parse({
      ...message,
      payload: { ...message.payload, isOwnPrompt: true },
    }).payload.isOwnPrompt,
  ).toBe(true);
  expect(
    RegisterPushTokenMessageSchema.safeParse({ ...token, notificationMode: "invalid" }).success,
  ).toBe(false);
});
