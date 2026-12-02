import { describe, expect, it } from "vitest";
import { SessionInboundMessageSchema, SessionOutboundMessageSchema } from "./messages.js";
import {
  SlackPromptAppSetRequestSchema,
  SlackPromptAppSetResponseSchema,
  SlackPromptAppStatusResponseSchema,
} from "./slack-agent.js";

const botToken = "xoxb-1111-2222-abcdef";
const appToken = "xapp-1-A1-2222-abcdef";
const set = {
  type: "slack.agent.prompt-app.set.request",
  requestId: "request-a",
  connectionId: "connection-a",
  app: { botToken, appToken },
};
const status = { connectionId: "connection-a", configured: true, connected: false };

describe("slack.agent.prompt-app.* contract (ADR-0197)", () => {
  it("accepts a write-only token pair and a removal in the ordinary session", () => {
    expect(SessionInboundMessageSchema.parse(set)).toMatchObject({ app: { botToken, appToken } });
    expect(SessionInboundMessageSchema.parse({ ...set, app: null })).toMatchObject({ app: null });
    expect(
      SessionInboundMessageSchema.parse({
        type: "slack.agent.prompt-app.status.request",
        requestId: "request-b",
      }),
    ).toMatchObject({ requestId: "request-b" });
  });

  it.each([
    ["a bot token with the wrong prefix", { botToken: "xoxp-1111-2222", appToken }],
    ["an app token with the wrong prefix", { botToken, appToken: "xoxb-1111-2222" }],
    ["tokens swapped", { botToken: appToken, appToken: botToken }],
    ["a token with whitespace", { botToken: `${botToken} x`, appToken }],
    ["a token with control characters", { botToken, appToken: `${appToken}\n` }],
    ["a missing app token", { botToken }],
    ["an unknown field", { botToken, appToken, extra: "x" }],
    ["an oversized bot token", { botToken: `xoxb-${"a".repeat(300)}`, appToken }],
  ])("refuses %s", (_name, app) => {
    expect(SlackPromptAppSetRequestSchema.safeParse({ ...set, app }).success).toBe(false);
    expect(SessionInboundMessageSchema.safeParse({ ...set, app }).success).toBe(false);
  });

  it("refuses a request without a correlation id or connection", () => {
    expect(SlackPromptAppSetRequestSchema.safeParse({ ...set, requestId: "" }).success).toBe(false);
    expect(SlackPromptAppSetRequestSchema.safeParse({ ...set, connectionId: "a b" }).success).toBe(
      false,
    );
  });

  it("returns status rows that cannot carry a token", () => {
    expect(
      SessionOutboundMessageSchema.parse({
        type: "slack.agent.prompt-app.set.response",
        payload: { requestId: "request-a", status },
      }),
    ).toMatchObject({ payload: { status } });
    expect(
      SlackPromptAppSetResponseSchema.safeParse({
        type: "slack.agent.prompt-app.set.response",
        payload: { requestId: "request-a", status: { ...status, appToken } },
      }).success,
    ).toBe(false);
    expect(
      SlackPromptAppStatusResponseSchema.safeParse({
        type: "slack.agent.prompt-app.status.response",
        payload: { requestId: "request-a", apps: [{ ...status, botToken }] },
      }).success,
    ).toBe(false);
    const parsed = SessionOutboundMessageSchema.parse({
      type: "slack.agent.prompt-app.status.response",
      payload: { requestId: "request-a", apps: [status] },
    });
    expect(JSON.stringify(parsed)).not.toMatch(/xox|xapp/);
  });

  it("keeps a host that does not advertise the capability valid", () => {
    const legacy = SessionOutboundMessageSchema.parse({
      type: "status",
      payload: {
        status: "server_info",
        serverId: "old-host",
        hostname: null,
        version: null,
        features: { slackAgent: true },
      },
    });
    expect(legacy).toMatchObject({ payload: { features: { slackAgent: true } } });
    const current = SessionOutboundMessageSchema.parse({
      type: "status",
      payload: {
        status: "server_info",
        serverId: "new-host",
        hostname: null,
        version: null,
        features: { slackAgent: true, slackPromptApp: true },
      },
    });
    expect(current).toMatchObject({ payload: { features: { slackPromptApp: true } } });
  });
});
