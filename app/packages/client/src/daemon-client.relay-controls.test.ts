import { describe, expect, test } from "vitest";
import { DaemonClient, type DaemonTransport } from "./daemon-client.js";

const RELAY = {
  enabled: false,
  endpoint: "relay.example.test:443",
  publicEndpoint: "relay.example.test:443",
  useTls: true,
  publicUseTls: true,
};

function createFakeHost(features: Record<string, boolean>) {
  const requests: Array<Record<string, unknown>> = [];
  const messageHandlers = new Set<(data: unknown, isBinary: boolean) => void | Promise<void>>();
  const emit = (message: unknown) => {
    queueMicrotask(() => {
      for (const handler of messageHandlers) {
        void handler(JSON.stringify({ type: "session", message }), false);
      }
    });
  };
  const transport: DaemonTransport = {
    onOpen(handler) {
      queueMicrotask(() => handler());
      return () => undefined;
    },
    onMessage(handler) {
      messageHandlers.add(handler);
      return () => messageHandlers.delete(handler);
    },
    onClose: () => () => undefined,
    onError: () => () => undefined,
    send(data) {
      if (typeof data !== "string") return;
      const parsed = JSON.parse(data) as { type: string; message?: Record<string, unknown> };
      if (parsed.type === "hello") {
        emit({
          type: "status",
          payload: { status: "server_info", serverId: "srv_test", version: "0.2.10", features },
        });
        return;
      }
      if (parsed.message?.type !== "daemon.relay.set.request") return;
      requests.push(parsed.message);
      emit({
        type: "daemon.relay.set.response",
        payload: {
          requestId: parsed.message.requestId,
          confirmationRequired: false,
          disconnectedSessionCount: 1,
          relay: RELAY,
        },
      });
    },
    close: () => undefined,
  };
  return { transport, requests };
}

async function connect(features: Record<string, boolean>) {
  const host = createFakeHost(features);
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "clsk_unit_test",
    logger: { debug() {}, info() {}, warn() {}, error() {} },
    reconnect: { enabled: false },
    transportFactory: () => host.transport,
  });
  await client.connect();
  return { client, requests: host.requests };
}

describe("setRelayConfig", () => {
  test("sends the change and returns the host's answer", async () => {
    const { client, requests } = await connect({ relayControls: true });

    const result = await client.setRelayConfig({ enabled: false, confirmed: true });

    expect(requests).toMatchObject([{ enabled: false, confirmed: true }]);
    expect(result).toMatchObject({ disconnectedSessionCount: 1, relay: RELAY });
    await client.close();
  });

  test("asks to update a host without relay controls", async () => {
    const { client, requests } = await connect({});

    await expect(client.setRelayConfig({ endpoint: null })).rejects.toThrow(
      "Update the host to change its relay.",
    );
    expect(requests).toEqual([]);
    await client.close();
  });
});
