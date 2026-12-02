import { describe, expect, it } from "vitest";
import { SessionInboundMessageSchema, SessionOutboundMessageSchema } from "./messages.js";
import {
  SlackAgentConnectionConfigSchema,
  SlackAgentConnectionStatusSchema,
} from "./slack-agent.js";

const connection = {
  connectionId: "connection-a",
  connectionToken: "a".repeat(48),
  installationId: "installation-a",
  teamId: "T123ABC",
  userId: "U123ABC",
  accountId: "12345678-1234-4234-8234-123456789abc",
  endpoint: "https://abcdefghijklmnopqrst.supabase.co/functions/v1/amble-slack",
  provider: "claude",
  model: "configured-model",
  chatEnabled: true,
  channels: [{ channelId: "C123ABC", projectId: "project-a" }],
  enabled: true,
};

describe("additive Slack connection contracts", () => {
  it("accepts a bounded owner-approved configuration in the ordinary session", () => {
    expect(
      SessionInboundMessageSchema.parse({
        type: "slack.agent.connections.configure.request",
        requestId: "request-a",
        connection,
      }),
    ).toMatchObject({ connection });
  });

  it.each([
    { endpoint: "http://127.0.0.1/functions/v1/amble-slack" },
    { endpoint: "https://user:password@abcdefghijklmnopqrst.supabase.co/functions/v1/amble-slack" },
    { endpoint: "https://abcdefghijklmnopqrst.supabase.co/functions/v1/amble-slack?token=secret" },
    { connectionToken: "bad token" },
    { channels: [...connection.channels, ...connection.channels] },
    { fullHostAccess: true },
  ])("denies malformed or wider configuration %j", (invalid) => {
    expect(SlackAgentConnectionConfigSchema.safeParse({ ...connection, ...invalid }).success).toBe(
      false,
    );
  });

  it("refuses credentials in a status response", () => {
    expect(SlackAgentConnectionStatusSchema.safeParse(connection).success).toBe(false);
    const { connectionToken: _, ...status } = connection;
    const result = SessionOutboundMessageSchema.parse({
      type: "slack.agent.connections.list.response",
      payload: { requestId: "request-a", connections: [status] },
    });
    expect(JSON.stringify(result)).not.toContain(connection.connectionToken);
  });

  it("keeps old server-info without a Slack feature valid", () => {
    const legacy = SessionOutboundMessageSchema.parse({
      type: "status",
      payload: {
        status: "server_info",
        serverId: "old-host",
        hostname: null,
        version: null,
        features: {},
      },
    });
    expect(legacy).toMatchObject({ payload: { features: {} } });
  });
});
