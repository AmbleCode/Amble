import { afterEach, beforeAll, expect, test } from "vitest";
import { DaemonClient, type DaemonTransport } from "./daemon-client.js";
import {
  encodeTerminalStreamFrame,
  TerminalStreamOpcode,
} from "@getpaseo/protocol/terminal-stream-protocol";
import { OwnedSubscriptions } from "./connection/index.js";

// RPC ordering fixtures prepare the real dependency outside case timing.
beforeAll(async () => {
  await import("@getpaseo/protocol/validation/ws-outbound");
}, 60_000);

const clients: DaemonClient[] = [];
afterEach(async () => {
  await Promise.all(clients.splice(0).map((client) => client.close()));
});

async function connection(owned = true) {
  let receive: (data: unknown, binary: boolean) => void = () => {};
  let opened = () => {};
  let acknowledgeOpen!: () => void;
  const openReady = new Promise<void>((resolve) => {
    acknowledgeOpen = resolve;
  });
  const senders: Array<(message: Record<string, unknown>) => void> = [];
  const sent: Record<string, unknown>[] = [];
  const emit = (message: unknown) => receive(JSON.stringify({ type: "session", message }), false);
  const transport: DaemonTransport = {
    send: (data) => {
      if (typeof data !== "string") return;
      const frame = JSON.parse(data);
      if (frame.type === "ping") {
        receive(JSON.stringify({ type: "pong" }), false);
        return;
      }
      if (frame.type !== "session") return;
      sent.push(frame.message);
      if (frame.message.type === "subscription.release.request") {
        emit({
          type: "subscription.release.response",
          payload: { ...frame.message, released: true },
        });
      }
      for (const sender of senders) sender(frame.message);
    },
    close: () => {},
    onMessage: (handler) => {
      receive = handler;
      return () => {};
    },
    onOpen: (handler) => {
      opened = handler;
      acknowledgeOpen();
      return () => {};
    },
    onClose: () => () => {},
    onError: () => () => {},
  };
  const client = new DaemonClient({
    url: "ws://ordering",
    clientId: "ordering",
    reconnect: { enabled: false },
    transportFactory: () => transport,
  });
  clients.push(client);
  const connecting = client.connect();
  await Promise.race([openReady, connecting]);
  opened();
  emit({
    type: "status",
    payload: {
      status: "server_info",
      serverId: "host",
      hostname: null,
      version: null,
      features: { ownedSubscriptions: owned },
    },
  });
  await connecting;
  return { client, senders, sent, emit, binary: (data: Uint8Array) => receive(data, true) };
}

test.each([true, false])(
  "terminal attaches before an immediate response and output (owned=%s)",
  async (owned) => {
    const c = await connection(owned);
    c.senders.push((request) => {
      if (request.type !== "subscribe_terminal_request") return;
      c.emit({
        type: "subscribe_terminal_response",
        payload: {
          requestId: request.requestId,
          ...(owned ? { subscriptionId: "terminal-observation" } : {}),
          terminalId: "terminal",
          slot: 11,
          error: null,
        },
      });
      c.binary(
        encodeTerminalStreamFrame({
          opcode: TerminalStreamOpcode.Output,
          slot: 11,
          payload: new TextEncoder().encode("first output"),
        }),
      );
    });
    const seen: string[] = [];
    const observation = c.client.observeTerminal("terminal", (event) => {
      if (event.type === "output") seen.push(new TextDecoder().decode(event.data));
    });
    await observation.ready;
    c.client.sendTerminalInput("terminal", { type: "input", data: "next" });
    expect(c.sent.map((message) => message.type).slice(0, 2)).toEqual([
      "subscribe_terminal_request",
      "terminal_input",
    ]);
    expect(seen).toEqual(["first output"]);
    await observation.release();
  },
);

test.each([true, false])(
  "a failed send retires the terminal observer and does not retain its slot (owned=%s)",
  async (owned) => {
    const c = await connection(owned);
    const seen: string[] = [];
    c.senders.push((request) => {
      if (request.type !== "subscribe_terminal_request") return;
      c.emit({
        type: "subscribe_terminal_response",
        payload: {
          requestId: request.requestId,
          ...(owned ? { subscriptionId: "failed-observation" } : {}),
          terminalId: "terminal",
          slot: 11,
          error: null,
        },
      });
      throw new Error("send failed");
    });
    const observation = c.client.observeTerminal("terminal", () => seen.push("output"));
    await expect(observation.ready).rejects.toThrow("send failed");
    await observation.release();
    c.binary(
      encodeTerminalStreamFrame({
        opcode: TerminalStreamOpcode.Output,
        slot: 11,
        payload: new Uint8Array([1]),
      }),
    );
    expect(seen).toEqual([]);
  },
);

test("aborting during immediate output cancels readiness and stops subsequent chunks", async () => {
  const c = await connection();
  const abort = new AbortController();
  c.senders.push((request) => {
    if (request.type !== "subscribe_terminal_request") return;
    c.emit({
      type: "subscribe_terminal_response",
      payload: {
        requestId: request.requestId,
        subscriptionId: "aborted-observation",
        terminalId: "terminal",
        slot: 11,
        error: null,
      },
    });
    for (let index = 0; index < 2; index++)
      c.binary(
        encodeTerminalStreamFrame({
          opcode: TerminalStreamOpcode.Output,
          slot: 11,
          payload: new Uint8Array([index]),
        }),
      );
  });
  const seen: number[] = [];
  const observation = c.client.observeTerminal(
    "terminal",
    (event) => {
      if (event.type === "output") {
        seen.push(event.data[0]!);
        abort.abort();
      }
    },
    { signal: abort.signal },
  );
  // The synchronous inbound pipeline accepts the snapshot before the first frame, so the
  // handle keeps `ready` resolved (owned.ts); the abort still releases the host subscription.
  await observation.ready.catch(() => {});
  await observation.release();
  expect(seen).toEqual([0]);
  expect(c.sent.some((message) => message.type === "subscription.release.request")).toBe(true);
});

test("deferred bootstrap installs its route before immediate updates and ignores retired generations", async () => {
  const requests: Array<{
    accept: (value: { subscriptionId: string }) => void;
    resolve: (value: { subscriptionId: string }) => void;
  }> = [];
  const released: string[] = [];
  const subscriptions = new OwnedSubscriptions({
    release: async (id) => {
      released.push(id);
    },
    failed: () => {},
  });
  subscriptions.restore();
  const observation = subscriptions.observe(
    (accept) =>
      new Promise<{ subscriptionId: string }>((resolve) => requests.push({ accept, resolve })),
  );
  const seen: string[] = [];
  observation.subscribe({
    snapshot: (value) => seen.push(value.subscriptionId),
    update: () => seen.push("update"),
  });
  subscriptions.disconnected();
  subscriptions.restore();
  requests[0]!.accept({ subscriptionId: "retired" });
  requests[0]!.resolve({ subscriptionId: "retired" });
  await expect.poll(() => requests.length).toBe(2);
  requests[1]!.accept({ subscriptionId: "replacement" });
  subscriptions.receive({
    type: "agent_update",
    payload: { kind: "remove", agentId: "old", subscriptionId: "retired" },
  });
  subscriptions.receive({
    type: "agent_update",
    payload: { kind: "remove", agentId: "new", subscriptionId: "replacement" },
  });
  requests[1]!.resolve({ subscriptionId: "replacement" });
  await observation.ready;
  expect(seen).toEqual(["replacement", "update"]);
  await observation.release();
  expect(released).toEqual(["replacement"]);
});

test("release rejects a pending bootstrap immediately and late membership is only cleaned up", async () => {
  let accept!: (value: { subscriptionId: string }) => void;
  let resolve!: (value: { subscriptionId: string }) => void;
  const released: string[] = [];
  const subscriptions = new OwnedSubscriptions({
    release: async (id) => {
      released.push(id);
    },
    failed: () => {},
  });
  subscriptions.restore();
  const observation = subscriptions.observe((snapshot) => {
    accept = snapshot;
    return new Promise<{ subscriptionId: string }>((done) => {
      resolve = done;
    });
  });
  const seen: string[] = [];
  observation.subscribe({
    snapshot: () => seen.push("snapshot"),
    update: () => seen.push("update"),
  });
  const releasing = observation.release();
  await expect(observation.ready).rejects.toThrow("released");
  accept({ subscriptionId: "late" });
  subscriptions.receive({
    type: "agent_update",
    payload: { kind: "remove", agentId: "late", subscriptionId: "late" },
  });
  resolve({ subscriptionId: "late" });
  await releasing;
  expect(seen).toEqual([]);
  expect(released).toEqual(["late"]);
});
