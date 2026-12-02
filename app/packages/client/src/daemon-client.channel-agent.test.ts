import { expect, test, vi } from "vitest";
import type { ChannelAgentConnectionConfig } from "@getpaseo/protocol/channel-agent";
import { DaemonClient } from "./daemon-client.js";
const config: ChannelAgentConnectionConfig = {
  connectionId: "bot-1",
  platform: "telegram",
  credentials: { platform: "telegram", botToken: "123:synthetic" },
  enabled: true,
  mode: "chat",
  projectId: null,
  provider: "claude",
  allowedUserIds: ["person"],
  allowedChannelIds: ["channel"],
};
function fixture(features?: { channelAgents?: boolean }) {
  const socket = vi.fn();
  const client = new DaemonClient({
    url: "ws://127.0.0.1:1/ws",
    clientId: "channel-test",
    webSocketFactory: socket,
  });
  const send = vi.fn(async () => ({ connections: [] }));
  Object.assign(client, {
    lastServerInfoMessage: features ? { features } : null,
    sendNamespacedCorrelatedSessionRequest: send,
  });
  return { client, socket, send };
}
test.each([undefined, {}, { channelAgents: false }])(
  "older peers get no new bot calls %j",
  async (features) => {
    const { client, socket, send } = fixture(features);
    // A computer that has not answered yet reads as a lost connection, never as one needing an update.
    const refusal =
      features === undefined ? "Not connected to this computer." : "CHANNEL_HOST_UPDATE_REQUIRED";
    await expect(client.listChannelAgentConnections()).rejects.toThrow(refusal);
    await expect(client.configureChannelAgentConnection(config)).rejects.toThrow(refusal);
    await expect(client.removeChannelAgentConnection("bot-1")).rejects.toThrow(refusal);
    expect(send).not.toHaveBeenCalled();
    expect(socket).not.toHaveBeenCalled();
  },
);
test("new bot calls use the existing correlated namespace and exact configuration", async () => {
  const { client, send, socket } = fixture({ channelAgents: true });
  await client.listChannelAgentConnections();
  expect(send).toHaveBeenLastCalledWith({
    message: { type: "channel.agent.connections.list.request" },
  });
  await client.configureChannelAgentConnection(config);
  expect(send).toHaveBeenLastCalledWith({
    message: { type: "channel.agent.connections.configure.request", connection: config },
  });
  await client.removeChannelAgentConnection("bot-1");
  expect(send).toHaveBeenLastCalledWith({
    message: { type: "channel.agent.connections.remove.request", connectionId: "bot-1" },
  });
  expect(socket).not.toHaveBeenCalled();
});
test("real correlation rejects a different response namespace or request ID", async () => {
  const client = new DaemonClient({
    url: "ws://127.0.0.1:1/ws",
    clientId: "correlation",
    webSocketFactory: vi.fn(),
  });
  const send = vi.fn(async ({ requestId, select, message }) => {
    expect(message).toMatchObject({ type: "channel.agent.connections.list.request", requestId });
    expect(
      select({
        type: "channel.agent.connections.list.response",
        payload: { requestId: "other", connections: [] },
      }),
    ).toBeNull();
    expect(
      select({
        type: "channel.agent.connections.remove.response",
        payload: { requestId, connectionId: "bot-1" },
      }),
    ).toBeNull();
    return select({
      type: "channel.agent.connections.list.response",
      payload: { requestId, connections: [] },
    });
  });
  Object.assign(client, {
    lastServerInfoMessage: { features: { channelAgents: true } },
    sendRequest: send,
  });
  expect(await client.listChannelAgentConnections()).toMatchObject({ connections: [] });
  expect(send).toHaveBeenCalledOnce();
  await client.close();
});
