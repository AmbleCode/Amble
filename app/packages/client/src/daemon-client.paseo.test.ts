// Base client cases (liveness, foreground recovery, chunking, admission) that the Amble
// daemon-client.test.ts does not contain. Shared cases live there.
import { readFileSync } from "node:fs";
import { afterEach, beforeAll, expect, expectTypeOf, test, vi } from "vitest";
import { warmOutboundValidator } from "./test-support/warm-validator.js";

import { z } from "zod";
import {
  DaemonClient,
  DaemonConnectionError,
  supportsUsageReports,
  type DaemonTransport,
  type Logger,
} from "./daemon-client";
import { CLIENT_CAPS } from "@getpaseo/protocol/client-capabilities";
import { ChunkedTransport } from "@getpaseo/protocol/chunked-transport";
import {
  decodeFileTransferFrame,
  FileTransferOpcode,
} from "@getpaseo/protocol/binary-frames/index";
import {
  encodeTerminalSnapshotPayload,
  encodeTerminalStreamFrame,
  TerminalStreamOpcode,
} from "@getpaseo/protocol/terminal-stream-protocol";

expectTypeOf<"getGitDiff" extends keyof DaemonClient ? true : false>().toEqualTypeOf<false>();
expectTypeOf<
  "getHighlightedDiff" extends keyof DaemonClient ? true : false
>().toEqualTypeOf<false>();
expectTypeOf<
  "exploreFileSystem" extends keyof DaemonClient ? true : false
>().toEqualTypeOf<false>();

// The validator chunk loads lazily; these cases drive synchronous mock sockets.
beforeAll(warmOutboundValidator, 60_000);

function createMockLogger() {
  return {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };
}

function createMockTransport() {
  const sent: Array<string | Uint8Array | ArrayBuffer> = [];

  let onMessage: (data: unknown) => void = () => {};
  let onOpen: () => void = () => {};
  let onClose: (_event?: unknown) => void = () => {};
  let onError: (_event?: unknown) => void = () => {};
  let serverInfoOrdinal = 1;

  const transport: DaemonTransport = {
    send: (data) => {
      sent.push(data);
      if (typeof data !== "string") {
        return;
      }
      const frame = JSON.parse(data) as { type?: string };
      if (frame.type === "ping") {
        onMessage(JSON.stringify({ type: "pong" }));
      }
    },
    close: () => {},
    onMessage: (handler) => {
      onMessage = (data) => handler(data, typeof data !== "string");
      return () => {};
    },
    onOpen: (handler) => {
      onOpen = handler;
      return () => {};
    },
    onClose: (handler) => {
      onClose = handler;
      return () => {};
    },
    onError: (handler) => {
      onError = handler;
      return () => {};
    },
  };

  return {
    transport,
    sent,
    triggerOpen: (options?: { preserveSent?: boolean; features?: Record<string, boolean> }) => {
      onOpen();
      if (!options?.preserveSent) {
        // Ignore HELLO handshake payloads in assertions.
        sent.length = 0;
      }
      onMessage(
        JSON.stringify({
          type: "session",
          message: {
            type: "status",
            payload: {
              status: "server_info",
              serverId: `srv_test_${serverInfoOrdinal++}`,
              hostname: null,
              version: null,
              features: options?.features ?? { ownedSubscriptions: true },
            },
          },
        }),
      );
    },
    triggerClose: (event?: unknown) => onClose(event),
    triggerError: (event?: unknown) => onError(event),
    triggerMessage: (data: unknown) => onMessage(data),
  };
}

function wrapSessionMessage(message: unknown): string {
  return JSON.stringify({
    type: "session",
    message,
  });
}

function assertStr(data: string | Uint8Array | ArrayBuffer | undefined): string {
  if (typeof data !== "string") throw new Error("Expected string frame");
  return data;
}

function assertUint8Array(data: string | Uint8Array | ArrayBuffer | undefined): Uint8Array {
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  throw new Error("Expected binary frame");
}

function parseSentFrame(
  data: string | Uint8Array | ArrayBuffer | undefined,
): Record<string, unknown> {
  return z
    .object({
      type: z.literal("session"),
      message: z.record(z.string(), z.unknown()),
    })
    .parse(JSON.parse(assertStr(data))).message;
}

const clients: DaemonClient[] = [];

afterEach(async () => {
  await Promise.all(clients.map((client) => client.close()));
  clients.length = 0;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const noopLogger: Logger = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
};

type PongMode = { kind: "answer"; delayMs: number } | { kind: "silent" };

class FakeDaemon {
  private onMessage: (data: unknown) => void = () => {};
  private onOpen: () => void = () => {};
  private onClose: (event?: unknown) => void = () => {};
  private onError: (event?: unknown) => void = () => {};
  private pongMode: PongMode = { kind: "answer", delayMs: 0 };
  private withheldPongs = 0;
  private pingsSentAt: number[] = [];
  private closeEvents: Array<{ code?: number; reason?: string }> = [];

  readonly transport: DaemonTransport = {
    send: (data) => {
      if (typeof data !== "string") {
        return;
      }
      const frame = JSON.parse(data) as {
        type?: string;
        message?: { type?: string; requestId: string; clientSentAt: number };
      };
      const sessionPing =
        frame.type === "session" && frame.message?.type === "ping" ? frame.message : null;
      if (frame.type !== "ping" && !sessionPing) {
        return;
      }
      this.pingsSentAt.push(performance.now());
      if (this.withheldPongs > 0) {
        this.withheldPongs -= 1;
        return;
      }
      if (this.pongMode.kind === "silent") {
        return;
      }
      const pong = sessionPing
        ? wrapSessionMessage({
            type: "pong",
            payload: { ...sessionPing, serverReceivedAt: Date.now(), serverSentAt: Date.now() },
          })
        : JSON.stringify({ type: "pong" });
      if (this.pongMode.delayMs === 0) {
        this.onMessage(pong);
        return;
      }
      setTimeout(() => {
        this.onMessage(pong);
      }, this.pongMode.delayMs);
    },
    close: (code?: number, reason?: string) => {
      this.closeEvents.push({ code, reason });
    },
    onMessage: (handler) => {
      this.onMessage = (data) => handler(data, typeof data !== "string");
      return () => {};
    },
    onOpen: (handler) => {
      this.onOpen = handler;
      return () => {};
    },
    onClose: (handler) => {
      this.onClose = handler;
      return () => {};
    },
    onError: (handler) => {
      this.onError = handler;
      return () => {};
    },
  };

  finishTransfer(): void {
    // Four MiB of JSON whitespace precedes this valid application message.
    const bytes = new TextEncoder().encode(
      JSON.stringify({
        type: "session",
        message: {
          type: "status",
          payload: {
            status: "server_info",
            serverId: "srv_heartbeat_test",
            hostname: null,
            version: null,
            features: { binaryChunkingV1: true },
          },
        },
      }),
    );
    const frame = new Uint8Array(bytes.length + 4);
    frame.set([0x31, 1, 0, 2]);
    frame.set(bytes, 4);
    this.onMessage(frame);
    this.onMessage(JSON.stringify({ type: "pong" }));
    this.daemonAnswersPingsAfter("fast");
  }

  receiveChunk(start: boolean): void {
    const frame = new Uint8Array(1024 * 1024 + 4);
    frame.set([0x31, 1, 0, start ? 1 : 0]);
    frame.fill(32, 4);
    this.onMessage(frame);
  }

  openConnection(): void {
    this.onOpen();
    this.onMessage(
      JSON.stringify({
        type: "session",
        message: {
          type: "status",
          payload: {
            status: "server_info",
            serverId: "srv_heartbeat_test",
            features: { binaryChunkingV1: true },
            hostname: null,
            version: null,
          },
        },
      }),
    );
  }

  daemonAnswersPingsAfter(delay: "fast" | `${number}s`): void {
    this.pongMode = {
      kind: "answer",
      delayMs: delay === "fast" ? 0 : Number.parseFloat(delay) * 1000,
    };
  }

  daemonGoesSilent(): void {
    this.pongMode = { kind: "silent" };
  }

  daemonWithholdsNextPongThenAnswersFast(): void {
    this.withheldPongs += 1;
    this.daemonAnswersPingsAfter("fast");
  }

  daemonClosesWith(reason: string): void {
    this.onClose({ reason });
  }

  daemonSendsPong(): void {
    this.onMessage(JSON.stringify({ type: "pong" }));
  }

  triggerError(event?: unknown): void {
    this.onError(event);
  }

  pingTimestamps(): string[] {
    return this.pingsSentAt.map((timestamp) => `${timestamp / 1000}s`);
  }

  teardownCount(): number {
    return this.closeEvents.filter((event) => event.reason === "Liveness check timed out").length;
  }

  closesFromClient(): Array<{ code?: number; reason?: string }> {
    return this.closeEvents;
  }
}

class DaemonClientSession {
  private readonly daemon = new FakeDaemon();
  private readonly client: DaemonClient;

  constructor() {
    this.client = new DaemonClient({
      url: "ws://test",
      clientId: "clsk_heartbeat_test",
      logger: noopLogger,
      reconnect: { enabled: false },
      transportFactory: () => this.daemon.transport,
    });
    clients.push(this.client);
  }

  async connect(): Promise<void> {
    const connection = this.client.connect();
    this.daemon.openConnection();
    await connection;
  }

  async advance(ms: number): Promise<void> {
    await vi.advanceTimersByTimeAsync(ms);
  }

  daemonAnswersPingsAfter(delay: "fast" | `${number}s`): void {
    this.daemon.daemonAnswersPingsAfter(delay);
  }

  daemonGoesSilent(): void {
    this.daemon.daemonGoesSilent();
  }

  daemonWithholdsNextPongThenAnswersFast(): void {
    this.daemon.daemonWithholdsNextPongThenAnswersFast();
  }

  daemonClosesWith(reason: string): void {
    this.daemon.daemonClosesWith(reason);
  }

  pingTimestamps(): string[] {
    return this.daemon.pingTimestamps();
  }

  state(): ReturnType<DaemonClient["getConnectionState"]> {
    return this.client.getConnectionState();
  }

  lastError(): string | null {
    return this.client.lastError;
  }

  teardownCount(): number {
    return this.daemon.teardownCount();
  }

  closesFromClient(): Array<{ code?: number; reason?: string }> {
    return this.daemon.closesFromClient();
  }

  lastLivenessRttMs(): number | null {
    return this.client.getLastLivenessRttMs();
  }

  measureLatency(input: { timeoutMs: number }): Promise<number> {
    return this.client.measureLatency(input);
  }
}

function useHeartbeatClock(): void {
  vi.useFakeTimers({
    toFake: ["Date", "setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance"],
  });
}

test("keeps relay upgrade credentials out of the socket request without E2EE", async () => {
  const mock = createMockTransport();
  const requests: Array<{ url: string; headers?: Record<string, string>; protocols?: string[] }> =
    [];
  const client = new DaemonClient({
    url: "ws://relay.test/ws?role=client&serverId=srv_test&v=2",
    clientId: "clsk_relay_header_test",
    authHeader: "Bearer synthetic-review-token",
    reconnect: { enabled: false },
    transportFactory: (request) => {
      requests.push(request);
      return mock.transport;
    },
  });
  clients.push(client);
  const connecting = client.connect();
  void connecting.catch(() => {});
  await vi.waitFor(() => expect(requests).toHaveLength(1));
  expect(requests[0]).toEqual({ url: "ws://relay.test/ws?role=client&serverId=srv_test&v=2" });
  await client.close();
  await expect(connecting).rejects.toThrow("Daemon client closed");
});

test.each([undefined, false, true])(
  "loads history with whole-turn support advertised as %s",
  async (wholeTurnTimeline) => {
    const transport = createMockTransport();
    const client = new DaemonClient({
      url: "ws://test",
      clientId: "history-compatibility",
      reconnect: { enabled: false },
      transportFactory: () => transport.transport,
    });
    clients.push(client);
    const connected = client.connect();
    transport.triggerOpen({
      features: wholeTurnTimeline === undefined ? {} : { wholeTurnTimeline },
    });
    await connected;

    const requests = [
      { direction: "tail" as const },
      { direction: "before" as const, cursor: { epoch: "epoch-1", seq: 50 } },
      { direction: "after" as const, cursor: { epoch: "epoch-1", seq: 50 } },
      { direction: "before" as const, cursor: { epoch: "epoch-1", seq: 80 }, mergeWindow: true },
    ];
    for (const [index, request] of requests.entries()) {
      const requestId = `history-${index}`;
      const result = client.fetchAgentTimeline("agent-1", {
        ...request,
        requestId,
        wholeTurns: true,
        limit: 40,
        projection: "projected",
      });
      // Attach immediately so the old rejection is captured by the regression.
      const completed = expect(result).resolves.toMatchObject({ requestId, entries: [] });
      expect(parseSentFrame(transport.sent.at(-1))).toEqual({
        type: "fetch_agent_timeline_request",
        agentId: "agent-1",
        requestId,
        ...request,
        limit: 40,
        projection: "projected",
        ...(wholeTurnTimeline === true ? { wholeTurns: true } : {}),
      });
      transport.triggerMessage(
        wrapSessionMessage({
          type: "fetch_agent_timeline_response",
          payload: {
            requestId,
            agentId: "agent-1",
            agent: null,
            direction: request.direction,
            projection: "projected",
            epoch: "epoch-1",
            reset: false,
            staleCursor: false,
            gap: false,
            window: { minSeq: 0, maxSeq: 0, nextSeq: 1 },
            startCursor: null,
            endCursor: null,
            hasOlder: false,
            hasNewer: false,
            entries: [],
            error: null,
          },
        }),
      );
      await completed;
    }
  },
);

test("foreground tears down a silently dead socket after two fresh five-second windows and reconnects at once", async () => {
  useHeartbeatClock();
  const first = new FakeDaemon();
  const second = new FakeDaemon();
  first.daemonGoesSilent();
  let attempts = 0;
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "foreground-recovery",
    logger: noopLogger,
    transportFactory: () => (++attempts === 1 ? first : second).transport,
  });
  clients.push(client);
  const connection = client.connect();
  first.openConnection();
  await connection;

  client.ensureConnected({ verify: true });
  expect(first.pingTimestamps()).toEqual(["0s"]);
  await vi.advanceTimersByTimeAsync(5_000);
  // The first silent window is followed by a second check at once, not ten seconds later.
  expect(first.closesFromClient()).toEqual([]);
  expect(first.pingTimestamps()).toEqual(["0s", "5s"]);
  await vi.advanceTimersByTimeAsync(4_999);
  expect(first.closesFromClient()).toEqual([]);
  await vi.advanceTimersByTimeAsync(1);
  expect(first.closesFromClient()).toEqual([{ code: 1001, reason: "Liveness check timed out" }]);
  // The reconnect is immediate: no 1.5s backoff after a foreground liveness teardown.
  expect(attempts).toBe(2);
  second.openConnection();
  expect(client.getConnectionState()).toEqual({ status: "connected" });
  // The replacement runs the normal heartbeat cadence.
  await vi.advanceTimersByTimeAsync(10_000);
  expect(second.pingTimestamps()).toEqual(["20s"]);
  expect(second.closesFromClient()).toEqual([]);
});

test("chunks prevent heartbeat misses until silence causes two misses", async () => {
  useHeartbeatClock();
  const daemon = new FakeDaemon();
  daemon.daemonGoesSilent();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "bulk-resume",
    logger: noopLogger,
    reconnect: { enabled: false },
    transportFactory: () => daemon.transport,
  });
  clients.push(client);
  const connection = client.connect();
  daemon.openConnection();
  await connection;
  client.ensureConnected({ verify: true });
  let measurementError: unknown;
  void client.measureLatency({ timeoutMs: 5_000 }).catch((error: unknown) => {
    measurementError = error;
  });
  // Chunks complete every four seconds for the first 36 seconds; no pong ever arrives.
  for (let index = 0; index < 9; index++) {
    await vi.advanceTimersByTimeAsync(4_000);
    daemon.receiveChunk(index === 0);
    expect(daemon.closesFromClient()).toEqual([]);
  }
  expect(measurementError).toEqual(
    expect.objectContaining({
      message: "Latency measurement timed out (5000ms)",
    }),
  );
  // Progress inside the foreground window returned the heartbeat to its normal cadence.
  expect(daemon.pingTimestamps()).toEqual(["0s", "15s"]);
  await vi.advanceTimersByTimeAsync(19_000);
  expect(daemon.closesFromClient()).toEqual([]);
  expect(daemon.pingTimestamps()).toEqual(["0s", "15s", "40s"]);
  await vi.advanceTimersByTimeAsync(24_999);
  expect(daemon.closesFromClient()).toEqual([]);
  await vi.advanceTimersByTimeAsync(1);
  expect(daemon.pingTimestamps()).toEqual(["0s", "15s", "40s", "65s"]);
  expect(daemon.closesFromClient()).toEqual([{ code: 1001, reason: "Liveness check timed out" }]);
});

test("foreground preserves a multi-MB transfer with its pong queued behind chunks", async () => {
  useHeartbeatClock();
  const daemon = new FakeDaemon();
  daemon.daemonGoesSilent();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "bulk-resume",
    logger: noopLogger,
    reconnect: { enabled: false },
    transportFactory: () => daemon.transport,
  });
  clients.push(client);
  const connection = client.connect();
  daemon.openConnection();
  await connection;
  client.ensureConnected({ verify: true });
  await vi.advanceTimersByTimeAsync(3_001);
  expect(daemon.closesFromClient()).toEqual([]);
  for (let index = 0; index < 5; index++) {
    await vi.advanceTimersByTimeAsync(4_000);
    daemon.receiveChunk(index === 0);
    expect(daemon.closesFromClient()).toEqual([]);
  }
  // The first chunk landed seven seconds after foreground: the first window was silent, the
  // second saw progress, so the cycle ended without a teardown and the cadence is normal again.
  expect(daemon.pingTimestamps()).toEqual(["0s", "5s", "20s"]);
  daemon.finishTransfer();
  await vi.advanceTimersByTimeAsync(30_000);
  expect(client.getConnectionState()).toEqual({ status: "connected" });
  expect(daemon.closesFromClient()).toEqual([]);
});

test("chunk progress beyond the daemon lease keeps sending heartbeat pings", async () => {
  useHeartbeatClock();
  const daemon = new FakeDaemon();
  daemon.daemonGoesSilent();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "long-download",
    logger: noopLogger,
    reconnect: { enabled: false },
    transportFactory: () => daemon.transport,
  });
  clients.push(client);
  const connection = client.connect();
  daemon.openConnection();
  await connection;
  client.ensureConnected({ verify: true });
  for (let index = 0; index < 12; index++) {
    await vi.advanceTimersByTimeAsync(4_000);
    daemon.receiveChunk(index === 0);
    // Each completed window starts the next ping ten seconds later,
    // even though the response and all queued pongs are still in flight.
    const now = (index + 1) * 4;
    const expected = ["0s"];
    if (now >= 15) expected.push("15s");
    if (now >= 40) expected.push("40s");
    expect(daemon.pingTimestamps()).toEqual(expected);
    expect(daemon.closesFromClient()).toEqual([]);
  }
  daemon.finishTransfer();
  await vi.advanceTimersByTimeAsync(30_000);
  expect(client.getConnectionState()).toEqual({ status: "connected" });
  expect(daemon.closesFromClient()).toEqual([]);
});

function connectThroughReplacements(
  clientId: string,
  daemons: FakeDaemon[],
  options?: { reconnect?: { enabled: boolean } },
): { client: DaemonClient; attempts: () => number } {
  let attempts = 0;
  const client = new DaemonClient({
    url: "ws://test",
    clientId,
    logger: noopLogger,
    ...(options?.reconnect ? { reconnect: options.reconnect } : {}),
    transportFactory: () => {
      const daemon = daemons[Math.min(attempts, daemons.length - 1)]!;
      attempts += 1;
      return daemon.transport;
    },
  });
  clients.push(client);
  return { client, attempts: () => attempts };
}

test("foreground supersedes a heartbeat that straddled the suspension without counting a miss", async () => {
  useHeartbeatClock();
  const first = new FakeDaemon();
  const second = new FakeDaemon();
  const { client, attempts } = connectThroughReplacements("resume-before-expiry", [first, second]);
  const connection = client.connect();
  first.openConnection();
  await connection;
  first.daemonGoesSilent();
  await vi.advanceTimersByTimeAsync(10_000); // heartbeat ping outstanding when the OS suspends JS
  await vi.advanceTimersByTimeAsync(14_990); // resume: AppState lands before the stale timer
  client.ensureConnected({ verify: true });
  expect(first.pingTimestamps()).toEqual(["10s", "24.99s"]);
  await vi.advanceTimersByTimeAsync(10); // the stale deadline passes without a miss
  await vi.advanceTimersByTimeAsync(4_990);
  expect(first.closesFromClient()).toEqual([]);
  expect(first.pingTimestamps()).toEqual(["10s", "24.99s", "29.99s"]);
  await vi.advanceTimersByTimeAsync(5_000);
  expect(first.closesFromClient()).toEqual([{ code: 1001, reason: "Liveness check timed out" }]);
  expect(attempts()).toBe(2);
});

test("foreground does not inherit a miss recorded before the app was suspended", async () => {
  useHeartbeatClock();
  const first = new FakeDaemon();
  const second = new FakeDaemon();
  const { client, attempts } = connectThroughReplacements("resume-after-expiry", [first, second]);
  const connection = client.connect();
  first.openConnection();
  await connection;
  first.daemonGoesSilent();
  await vi.advanceTimersByTimeAsync(25_000); // ping at 10s missed at 25s, before or during suspension
  client.ensureConnected({ verify: true });
  expect(first.pingTimestamps()).toEqual(["10s", "25s"]);
  await vi.advanceTimersByTimeAsync(5_000);
  // Two fresh windows: the old miss would have torn down here.
  expect(first.closesFromClient()).toEqual([]);
  expect(first.pingTimestamps()).toEqual(["10s", "25s", "30s"]);
  await vi.advanceTimersByTimeAsync(5_000);
  expect(first.closesFromClient()).toEqual([{ code: 1001, reason: "Liveness check timed out" }]);
  expect(attempts()).toBe(2);
});

test("a slow but healthy socket survives foreground after a miss before the suspension", async () => {
  useHeartbeatClock();
  const daemon = new FakeDaemon();
  const { client, attempts } = connectThroughReplacements("resume-slow-pong", [daemon]);
  const connection = client.connect();
  daemon.openConnection();
  await connection;
  daemon.daemonGoesSilent();
  await vi.advanceTimersByTimeAsync(25_000); // one miss
  daemon.daemonAnswersPingsAfter("5.5s");
  client.ensureConnected({ verify: true });
  await vi.advanceTimersByTimeAsync(60_000);
  expect(daemon.closesFromClient()).toEqual([]);
  expect(client.getConnectionState()).toEqual({ status: "connected" });
  expect(attempts()).toBe(1);
});

test("a pong that arrives after the first foreground window keeps the connection and restores the cadence", async () => {
  useHeartbeatClock();
  const daemon = new FakeDaemon();
  daemon.daemonAnswersPingsAfter("5.5s");
  const { client, attempts } = connectThroughReplacements("slow-pong", [daemon]);
  const connection = client.connect();
  daemon.openConnection();
  await connection;
  client.ensureConnected({ verify: true });
  await vi.advanceTimersByTimeAsync(5_000);
  expect(daemon.pingTimestamps()).toEqual(["0s", "5s"]);
  await vi.advanceTimersByTimeAsync(55_000);
  expect(client.getConnectionState()).toEqual({ status: "connected" });
  expect(daemon.closesFromClient()).toEqual([]);
  expect(attempts()).toBe(1);
  // After the late pong the heartbeat runs ten seconds after each settled probe again.
  expect(daemon.pingTimestamps()).toEqual(["0s", "5s", "15.5s", "31s", "46.5s"]);
});

test("a latency measurement outstanding at foreground keeps its own deadline, then the cycle runs", async () => {
  useHeartbeatClock();
  const first = new FakeDaemon();
  const second = new FakeDaemon();
  first.daemonGoesSilent();
  const { client, attempts } = connectThroughReplacements("latency-then-foreground", [
    first,
    second,
  ]);
  const connection = client.connect();
  first.openConnection();
  await connection;
  const measurement = client.measureLatency({ timeoutMs: 1_000 });
  const measurementError = measurement.then(
    () => null,
    (error: unknown) => error,
  );
  client.ensureConnected({ verify: true });
  expect(first.pingTimestamps()).toEqual(["0s"]);
  await vi.advanceTimersByTimeAsync(1_000);
  await expect(measurementError).resolves.toEqual(
    expect.objectContaining({ message: "Latency measurement timed out (1000ms)" }),
  );
  expect(first.closesFromClient()).toEqual([]);
  await vi.advanceTimersByTimeAsync(5_000);
  expect(first.pingTimestamps()).toEqual(["0s", "1s", "6s"]);
  expect(first.closesFromClient()).toEqual([]);
  await vi.advanceTimersByTimeAsync(5_000);
  expect(first.closesFromClient()).toEqual([{ code: 1001, reason: "Liveness check timed out" }]);
  expect(attempts()).toBe(2);
});

test("a shared latency probe's activity from before foreground does not satisfy the fresh check", async () => {
  useHeartbeatClock();
  const first = new FakeDaemon();
  const second = new FakeDaemon();
  first.daemonGoesSilent();
  const { client, attempts } = connectThroughReplacements("stale-activity", [first, second]);
  const connection = client.connect();
  first.openConnection();
  await connection;
  void client.measureLatency({ timeoutMs: 5_000 }).catch(() => {});
  first.receiveChunk(true); // a frame arrived while the measurement was outstanding, then the socket died
  client.ensureConnected({ verify: true });
  expect(first.pingTimestamps()).toEqual(["0s"]);
  await vi.advanceTimersByTimeAsync(5_000);
  // The measurement's own deadline passed; the foreground cycle starts its first fresh window now.
  expect(first.closesFromClient()).toEqual([]);
  expect(first.pingTimestamps()).toEqual(["0s", "5s"]);
  await vi.advanceTimersByTimeAsync(5_000);
  expect(first.pingTimestamps()).toEqual(["0s", "5s", "10s"]);
  await vi.advanceTimersByTimeAsync(5_000);
  expect(first.closesFromClient()).toEqual([{ code: 1001, reason: "Liveness check timed out" }]);
  expect(attempts()).toBe(2);
});

test("a latency measurement that joined a heartbeat probe survives the foreground check", async () => {
  useHeartbeatClock();
  const daemon = new FakeDaemon();
  daemon.daemonAnswersPingsAfter("2s");
  const { client, attempts } = connectThroughReplacements("latency-joins-heartbeat", [daemon]);
  const connection = client.connect();
  daemon.openConnection();
  await connection;
  await vi.advanceTimersByTimeAsync(10_000); // the first heartbeat ping is outstanding
  const measurement = client.measureLatency({ timeoutMs: 5_000 });
  await vi.advanceTimersByTimeAsync(1_000);
  client.ensureConnected({ verify: true });
  expect(daemon.pingTimestamps()).toEqual(["10s", "11s"]);
  // The heartbeat's pong lands at 12s and answers the measurement that joined it.
  await vi.advanceTimersByTimeAsync(1_000);
  await expect(measurement).resolves.toBe(2000);
  await vi.advanceTimersByTimeAsync(19_000);
  expect(client.getConnectionState()).toEqual({ status: "connected" });
  expect(daemon.closesFromClient()).toEqual([]);
  expect(attempts()).toBe(1);
  expect(daemon.pingTimestamps()).toEqual(["10s", "11s", "22s"]);
});

test("a joined latency measurement outlives a silent foreground window until its own deadline", async () => {
  useHeartbeatClock();
  const daemon = new FakeDaemon();
  daemon.daemonAnswersPingsAfter("7s");
  const { client, attempts } = connectThroughReplacements("latency-outlives-window", [daemon]);
  const connection = client.connect();
  daemon.openConnection();
  await connection;
  await vi.advanceTimersByTimeAsync(10_000); // the first heartbeat ping is outstanding
  const measurement = client.measureLatency({ timeoutMs: 10_000 });
  await vi.advanceTimersByTimeAsync(1_000);
  client.ensureConnected({ verify: true });
  await vi.advanceTimersByTimeAsync(5_000); // the first window closes silent at 16s
  expect(daemon.pingTimestamps()).toEqual(["10s", "11s", "16s"]);
  // The heartbeat's pong lands at 17s, inside the second window and before the 20s deadline.
  await vi.advanceTimersByTimeAsync(1_000);
  await expect(measurement).resolves.toBe(7000);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(client.getConnectionState()).toEqual({ status: "connected" });
  expect(daemon.closesFromClient()).toEqual([]);
  expect(attempts()).toBe(1);
  expect(daemon.pingTimestamps()).toEqual(["10s", "11s", "16s", "27s"]);
});

// Fake timers cannot suspend: a suspension is modelled as the wall clock jumping forward while
// the pending window timer stays queued, then firing late on resume.
async function suspendFor(ms: number): Promise<void> {
  vi.setSystemTime(Date.now() + ms);
}

test("a foreground window that spanned a second suspension is discarded when the timer fires first", async () => {
  useHeartbeatClock();
  const daemon = new FakeDaemon();
  daemon.daemonGoesSilent();
  const { client, attempts } = connectThroughReplacements("suspended-mid-cycle-timer", [daemon]);
  const connection = client.connect();
  daemon.openConnection();
  await connection;
  client.ensureConnected({ verify: true });
  await vi.advanceTimersByTimeAsync(5_000); // window 1 silent, window 2 outstanding
  expect(daemon.pingTimestamps()).toEqual(["0s", "5s"]);
  await suspendFor(60_000);
  daemon.daemonAnswersPingsAfter("fast"); // the socket is healthy on resume
  await vi.advanceTimersByTimeAsync(5_000); // window 2's timer fires late
  client.ensureConnected({ verify: true }); // then AppState lands
  await vi.advanceTimersByTimeAsync(1_000);
  expect(daemon.closesFromClient()).toEqual([]);
  expect(client.getConnectionState()).toEqual({ status: "connected" });
  expect(attempts()).toBe(1);
});

test("a foreground window that spanned a second suspension is discarded when AppState fires first", async () => {
  useHeartbeatClock();
  const daemon = new FakeDaemon();
  daemon.daemonGoesSilent();
  const { client, attempts } = connectThroughReplacements("suspended-mid-cycle-appstate", [daemon]);
  const connection = client.connect();
  daemon.openConnection();
  await connection;
  client.ensureConnected({ verify: true });
  await vi.advanceTimersByTimeAsync(5_000);
  expect(daemon.pingTimestamps()).toEqual(["0s", "5s"]);
  await suspendFor(60_000);
  daemon.daemonAnswersPingsAfter("fast");
  client.ensureConnected({ verify: true }); // AppState lands before the queued timer
  await vi.advanceTimersByTimeAsync(5_000); // window 2's timer fires late
  await vi.advanceTimersByTimeAsync(1_000);
  expect(daemon.closesFromClient()).toEqual([]);
  expect(client.getConnectionState()).toEqual({ status: "connected" });
  expect(attempts()).toBe(1);
});

test("a dead socket after a second suspension mid-cycle still gets two fresh windows", async () => {
  useHeartbeatClock();
  const first = new FakeDaemon();
  const second = new FakeDaemon();
  first.daemonGoesSilent();
  const { client, attempts } = connectThroughReplacements("suspended-mid-cycle-dead", [
    first,
    second,
  ]);
  const connection = client.connect();
  first.openConnection();
  await connection;
  client.ensureConnected({ verify: true });
  await vi.advanceTimersByTimeAsync(5_000);
  first.receiveChunk(true); // a frame before the second suspension is not evidence after it
  await suspendFor(60_000);
  client.ensureConnected({ verify: true });
  await vi.advanceTimersByTimeAsync(5_000); // the late timer discards window 2 and starts over
  expect(first.pingTimestamps()).toEqual(["0s", "5s", "10s"]);
  await vi.advanceTimersByTimeAsync(5_000);
  expect(first.closesFromClient()).toEqual([]);
  expect(first.pingTimestamps()).toEqual(["0s", "5s", "10s", "15s"]);
  await vi.advanceTimersByTimeAsync(5_000);
  expect(first.closesFromClient()).toEqual([{ code: 1001, reason: "Liveness check timed out" }]);
  expect(attempts()).toBe(2);
});

test("repeated foreground events share one cycle and do not restart its windows", async () => {
  useHeartbeatClock();
  const first = new FakeDaemon();
  const second = new FakeDaemon();
  first.daemonGoesSilent();
  const { client, attempts } = connectThroughReplacements("repeated-foreground", [first, second]);
  const connection = client.connect();
  first.openConnection();
  await connection;
  client.ensureConnected({ verify: true });
  for (let elapsedSeconds = 1; elapsedSeconds <= 9; elapsedSeconds++) {
    await vi.advanceTimersByTimeAsync(1_000);
    client.ensureConnected({ verify: true });
    expect(first.closesFromClient()).toEqual([]);
  }
  expect(first.pingTimestamps()).toEqual(["0s", "5s"]);
  await vi.advanceTimersByTimeAsync(1_000);
  expect(first.closesFromClient()).toEqual([{ code: 1001, reason: "Liveness check timed out" }]);
  expect(attempts()).toBe(2);
  second.openConnection();
  expect(client.getConnectionState()).toEqual({ status: "connected" });
});

test("a late pong from the replaced socket does not count for the replacement", async () => {
  useHeartbeatClock();
  const first = new FakeDaemon();
  const second = new FakeDaemon();
  first.daemonGoesSilent();
  second.daemonGoesSilent();
  const { client, attempts } = connectThroughReplacements("late-pong", [first, second]);
  const connection = client.connect();
  first.openConnection();
  await connection;
  client.ensureConnected({ verify: true });
  await vi.advanceTimersByTimeAsync(10_000);
  expect(attempts()).toBe(2);
  second.openConnection();
  client.ensureConnected({ verify: true });
  expect(second.pingTimestamps()).toEqual(["10s"]);
  await vi.advanceTimersByTimeAsync(2_000);
  first.daemonSendsPong();
  await vi.advanceTimersByTimeAsync(8_000);
  expect(second.pingTimestamps()).toEqual(["10s", "15s"]);
  expect(second.closesFromClient()).toEqual([{ code: 1001, reason: "Liveness check timed out" }]);
  expect(first.closesFromClient()).toEqual([{ code: 1001, reason: "Liveness check timed out" }]);
});

test("closing the client in the middle of a foreground cycle stops it", async () => {
  useHeartbeatClock();
  const first = new FakeDaemon();
  const second = new FakeDaemon();
  first.daemonGoesSilent();
  const { client, attempts } = connectThroughReplacements("close-mid-cycle", [first, second]);
  const connection = client.connect();
  first.openConnection();
  await connection;
  client.ensureConnected({ verify: true });
  await vi.advanceTimersByTimeAsync(5_000);
  expect(first.pingTimestamps()).toEqual(["0s", "5s"]);
  await client.close();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(first.pingTimestamps()).toEqual(["0s", "5s"]);
  expect(first.closesFromClient()).toEqual([{ code: 1000, reason: "Client closed" }]);
  expect(attempts()).toBe(1);
  expect(client.getConnectionState()).toEqual({ status: "disposed" });
});

test("a foreground teardown with reconnect disabled reports the timeout and stays down", async () => {
  useHeartbeatClock();
  const daemon = new FakeDaemon();
  daemon.daemonGoesSilent();
  const { client, attempts } = connectThroughReplacements("no-reconnect", [daemon], {
    reconnect: { enabled: false },
  });
  const connection = client.connect();
  daemon.openConnection();
  await connection;
  client.ensureConnected({ verify: true });
  await vi.advanceTimersByTimeAsync(10_000);
  expect(client.getConnectionState()).toEqual({
    status: "disconnected",
    reason: "Liveness check timed out (5000ms)",
  });
  await vi.advanceTimersByTimeAsync(10_000);
  expect(attempts()).toBe(1);
});

test("the immediate reconnect after a foreground teardown backs off normally if it fails", async () => {
  useHeartbeatClock();
  const first = new FakeDaemon();
  const second = new FakeDaemon();
  const third = new FakeDaemon();
  first.daemonGoesSilent();
  const { client, attempts } = connectThroughReplacements("no-storm", [first, second, third]);
  const connection = client.connect();
  first.openConnection();
  await connection;
  client.ensureConnected({ verify: true });
  await vi.advanceTimersByTimeAsync(10_000);
  expect(attempts()).toBe(2);
  second.daemonClosesWith("connection refused");
  await vi.advanceTimersByTimeAsync(1_499);
  expect(attempts()).toBe(2);
  await vi.advanceTimersByTimeAsync(1);
  expect(attempts()).toBe(3);
  third.openConnection();
  expect(client.getConnectionState()).toEqual({ status: "connected" });
});

test("an obsolete heartbeat cannot close a replacement connection", async () => {
  useHeartbeatClock();
  const first = new FakeDaemon();
  const second = new FakeDaemon();
  first.daemonGoesSilent();
  let attempts = 0;
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "resume-race",
    logger: noopLogger,
    transportFactory: () => (++attempts === 1 ? first : second).transport,
  });
  clients.push(client);
  const connection = client.connect();
  first.openConnection();
  await connection;
  client.ensureConnected({ verify: true });
  first.daemonClosesWith("network changed");
  client.ensureConnected();
  second.openConnection();
  await vi.advanceTimersByTimeAsync(3_000);
  expect(attempts).toBe(2);
  expect(client.getConnectionState()).toEqual({ status: "connected" });
  expect(second.closesFromClient()).toEqual([]);
});

test("a heartbeat sharing a latency measurement still saves the RTT", async () => {
  useHeartbeatClock();
  const session = new DaemonClientSession();
  session.daemonAnswersPingsAfter("2s");
  await session.connect();
  await session.advance(9_000);
  const measurement = session.measureLatency({ timeoutMs: 5_000 });
  await session.advance(2_000);
  await expect(measurement).resolves.toBe(2000);
  expect(session.lastLivenessRttMs()).toBe(2000);
});

test("a measurement that joins an in-flight ping reports that ping's round trip", async () => {
  useHeartbeatClock();
  const session = new DaemonClientSession();
  session.daemonAnswersPingsAfter("2s");
  await session.connect();
  await session.advance(11_000); // the heartbeat ping sent at 10s is still outstanding
  const measurement = session.measureLatency({ timeoutMs: 5_000 });
  await session.advance(1_000);
  await expect(measurement).resolves.toBe(2000);
  expect(session.lastLivenessRttMs()).toBe(2000);
});

test("stops reconnecting after the transport closes for an endpoint security failure", async () => {
  const close = { code: 4002, reason: "legacy security below required minimum" };
  const error = "Endpoint security handshake failed: legacy security below required minimum";
  useHeartbeatClock();
  try {
    let attempts = 0;
    const mock = createMockTransport();
    const client = new DaemonClient({
      url: "ws://relay.test/ws?role=client&serverId=srv_test&v=2",
      clientId: "clsk_security_close_test",
      e2ee: { enabled: true, daemonPublicKeyB64: "daemon-public-key" },
      reconnect: { enabled: true, baseDelayMs: 1, maxDelayMs: 1 },
      transportFactory: () => {
        attempts += 1;
        return mock.transport;
      },
    });
    clients.push(client);

    const connecting = client.connect();
    void connecting.catch(() => {});
    await vi.waitFor(() => expect(attempts).toBe(1));
    mock.triggerClose(close);

    await expect(connecting).rejects.toThrow(error);
    await vi.advanceTimersByTimeAsync(50);
    expect(attempts).toBe(1);
    expect(client.getConnectionState().status).toBe("disconnected");
    expect(client.lastError).toContain(error);
  } finally {
    vi.useRealTimers();
  }
});

test.each([5, 500, 10000])(
  "preserves explicit %s history demand on an old ANSI host and normalizes restore",
  async (history) => {
    const logger = createMockLogger();
    const mock = createMockTransport();

    const client = new DaemonClient({
      url: "ws://test",
      clientId: "clsk_unit_test",
      logger,
      reconnect: { enabled: false },
      transportFactory: () => mock.transport,
    });
    clients.push(client);

    const connectPromise = client.connect();
    mock.triggerOpen();
    await connectPromise;

    const events: unknown[] = [];
    const replayEvents: unknown[] = [];
    client.onTerminalStreamEvent((event) => {
      if (event.type === "replay") replayEvents.push(event.replay);
      events.push(event);
    });

    const subscribePromise = client.subscribeTerminal("term-1", {
      requestId: "sub-2",
      restore: { mode: "visible-snapshot", scrollbackLines: history },
    });
    await vi.waitFor(() =>
      expect(parseSentFrame(mock.sent.at(-1)).type).toBe("subscribe_terminal_request"),
    );
    expect(parseSentFrame(mock.sent.at(-1)).restore).toEqual({
      mode: "visible-snapshot",
      scrollbackLines: history,
    });
    mock.triggerMessage(
      wrapSessionMessage({
        type: "subscribe_terminal_response",
        payload: {
          subscriptionId: "server-" + String(parseSentFrame(mock.sent.at(-1)).requestId),
          terminalId: "term-1",
          slot: 12,
          error: null,
          requestId: "sub-2",
        },
      }),
    );
    await subscribePromise;

    const state = {
      rows: 1,
      cols: 5,
      grid: [[{ char: "h" }, { char: "e" }, { char: "l" }, { char: "l" }, { char: "o" }]],
      scrollback: [],
      cursor: { row: 0, col: 5 },
    };
    mock.triggerMessage(
      encodeTerminalStreamFrame({
        opcode: TerminalStreamOpcode.Snapshot,
        slot: 12,
        payload: encodeTerminalSnapshotPayload(state),
      }),
    );

    expect(events).toEqual([]);
    const data = new TextEncoder().encode("\x1b[31mold ANSI host界🙂");
    mock.triggerMessage(
      encodeTerminalStreamFrame({ opcode: TerminalStreamOpcode.Restore, slot: 12, payload: data }),
    );
    expect(replayEvents).toEqual([{ type: "begin" }, { type: "data", data }, { type: "end" }]);
  },
);

test.each([false, true])(
  "parses canonical timeline responses with chunking=%s",
  async (chunked) => {
    const logger = createMockLogger();
    const mock = createMockTransport();

    const client = new DaemonClient({
      url: "ws://test",
      clientId: "clsk_unit_test",
      logger,
      reconnect: { enabled: false },
      transportFactory: () => mock.transport,
    });
    clients.push(client);

    const connectPromise = client.connect();
    mock.triggerOpen({ features: { ownedSubscriptions: true, binaryChunkingV1: chunked } });
    await connectPromise;

    const received: unknown[] = [];
    const unsubscribe = client.on("fetch_agent_timeline_response", (msg) => {
      received.push(msg);
    });

    const command = chunked ? "x".repeat(50 * 1024 * 1024) : "pwd";
    const sender = new ChunkedTransport({
      frameBytes: 24 * 1024 * 1024,
      send: (frame) => mock.triggerMessage(frame),
      deliver: () => {},
    });
    sender.enabled = chunked;
    await sender.send(
      wrapSessionMessage({
        type: "fetch_agent_timeline_response",
        payload: {
          requestId: "req-1",
          agentId: "agent_cli",
          agent: null,
          direction: "tail",
          projection: "projected",
          epoch: "epoch-1",
          reset: false,
          staleCursor: false,
          gap: false,
          window: { minSeq: 1, maxSeq: 1, nextSeq: 2 },
          startCursor: { epoch: "epoch-1", seq: 1 },
          endCursor: { epoch: "epoch-1", seq: 1 },
          hasOlder: false,
          hasNewer: false,
          entries: [
            {
              timestamp: "2026-02-08T20:20:00.000Z",
              provider: "codex",
              seqStart: 1,
              seqEnd: 1,
              sourceSeqRanges: [{ startSeq: 1, endSeq: 1 }],
              collapsed: [],
              item: {
                type: "tool_call",
                callId: "call_cli_snapshot",
                name: "shell",
                status: "running",
                detail: {
                  type: "shell",
                  command,
                },
                error: null,
              },
            },
          ],
          error: null,
        },
      }),
    );

    unsubscribe();

    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({
      payload: {
        entries: [
          {
            item: {
              type: "tool_call",
              status: "running",
              error: null,
              detail: { type: "shell", command },
            },
          },
        ],
      },
    });
    expect(logger.warn).not.toHaveBeenCalled();
  },
);

test.each([
  {
    status: "available",
    report: {
      status: "available",
      windows: [],
      balances: undefined,
      details: undefined,
      planLabel: undefined,
    },
  },
  { status: "error", report: { status: "error", error: "" } },
  {
    status: "unavailable",
    report: { status: "unavailable", problem: { kind: "no_quota", detail: "" } },
  },
] as const)(
  "maps released-host $status usage and filters report IDs",
  async ({ status, report }) => {
    const mock = createMockTransport();
    const client = new DaemonClient({
      url: "ws://test",
      clientId: "clsk_unit_test",
      logger: createMockLogger(),
      reconnect: { enabled: false },
      transportFactory: () => mock.transport,
    });
    clients.push(client);
    const connected = client.connect();
    mock.triggerOpen({ features: { providerUsageList: true } });
    await connected;
    const result = client.listUsageReports({
      requestId: "legacy-usage",
      reportIds: ["claude"],
      forceRefresh: true,
    });
    expect(parseSentFrame(mock.sent[0])).toEqual({
      type: "provider.usage.list.request",
      requestId: "legacy-usage",
    });
    const provider = {
      providerId: "claude",
      displayName: "Claude",
      status,
      windows: [],
      planLabel: null,
      fetchedAt: null,
      error: null,
    };
    mock.triggerMessage(
      wrapSessionMessage({
        type: "provider.usage.list.response",
        payload: {
          requestId: "legacy-usage",
          fetchedAt: "2026-09-30T00:00:00.000Z",
          providers: [provider, { ...provider, providerId: "codex" }],
        },
      }),
    );
    expect(await result).toStrictEqual({
      requestId: "legacy-usage",
      reports: [
        {
          id: "claude",
          sourceId: "claude",
          sourceLabel: "Claude",
          icon: readFileSync(
            new URL("../../../plugins/claude-usage-source/icon.svg", import.meta.url),
            "utf8",
          ),
          account: {},
          fetchedAt: "2026-09-30T00:00:00.000Z",
          report,
        },
      ],
    });
  },
);

test.each([
  [undefined, false],
  [{}, false],
  [{ usageSources: false, providerUsageList: false }, false],
  [{ usageSources: true }, true],
  [{ providerUsageList: true }, true],
  [{ usageSources: true, providerUsageList: true }, true],
] as const)("usage support for features %j is %s", (features, expected) => {
  expect(supportsUsageReports(features)).toBe(expected);
});

test("ordinary lifecycle queues new calls, distinguishes submitted outcomes, and never resends lost requests", async () => {
  const transports = [createMockTransport(), createMockTransport(), createMockTransport()];
  let attempt = 0;
  const client = new DaemonClient({
    url: "ws://transport",
    clientId: "ordinary-lifecycle",
    reconnect: { enabled: false },
    transportFactory: () => transports[attempt++]!.transport,
  });
  clients.push(client);
  const first = transports[0]!;
  const connecting = client.connect();
  const initial = client.getDaemonConfig("initial").catch((error: unknown) => error);
  expect(first.sent).toEqual([]);
  first.triggerOpen();
  await connecting;
  expect(parseSentFrame(first.sent[0]).requestId).toBe("initial");
  first.triggerMessage(
    wrapSessionMessage({
      type: "rpc_error",
      payload: { requestId: "initial", error: "Denied", code: "access_denied" },
    }),
  );
  expect(await initial).toMatchObject({ code: "access_denied", serverId: "srv_test_1" });
  const submitted = client
    .patchDaemonConfig({ pluginsEnabled: false }, "submitted")
    .catch((error: unknown) => error);
  first.triggerClose({ code: 1001, reason: "physical loss" });
  const unknown = await submitted;
  expect(unknown).toBeInstanceOf(DaemonConnectionError);
  expect(unknown).toMatchObject({
    code: "DAEMON_CONNECTION_LOST",
    outcome: "unknown",
    serverId: "srv_test_1",
  });

  expect(() => client.ensureConnected()).not.toThrow();
  const second = transports[1]!;
  const neverSent = client
    .patchDaemonConfig({ pluginsEnabled: true }, "never-sent")
    .catch((error: unknown) => error);
  expect(second.sent).toEqual([]);
  second.triggerClose({ code: 1001, reason: "handshake lost" });
  const unavailable = await neverSent;
  expect(unavailable).toBeInstanceOf(DaemonConnectionError);
  expect(unavailable).toMatchObject({ code: "DAEMON_CONNECTION_LOST", serverId: "srv_test_1" });
  expect((unavailable as DaemonConnectionError).outcome).toBeUndefined();

  client.ensureConnected();
  const third = transports[2]!;
  const recovery = client.getDaemonConfig("recovery").catch((error: unknown) => error);
  expect(third.sent).toEqual([]);
  third.triggerOpen();
  expect(third.sent.map(parseSentFrame).map((frame) => frame.requestId)).toEqual(["recovery"]);
  third.triggerMessage(
    wrapSessionMessage({
      type: "rpc_error",
      payload: { requestId: "recovery", error: "Denied", code: "access_denied" },
    }),
  );
  expect(await recovery).toMatchObject({ code: "access_denied" });
});

test.each([false, true])(
  "synchronous send rejection leaves no unknown outcome after close (close during handoff: %s)",
  async (closeDuringSend) => {
    const first = createMockTransport();
    const second = createMockTransport();
    const rejected = Object.assign(new Error("Transport rejected this send"), {
      code: "resource_limit",
    });
    const originalSend = first.transport.send;
    first.transport.send = (data) => {
      if (typeof data === "string" && data.includes("set_daemon_config_request")) {
        if (closeDuringSend) first.triggerClose({ code: 1001, reason: "closed during send" });
        throw rejected;
      }
      originalSend(data);
    };
    let attempt = 0;
    const client = new DaemonClient({
      url: "ws://transport",
      clientId: "rejected-send",
      reconnect: { enabled: false },
      transportFactory: () => [first, second][attempt++]!.transport,
    });
    clients.push(client);
    const connected = client.connect();
    first.triggerOpen();
    await connected;
    await expect(client.patchDaemonConfig({ pluginsEnabled: false }, "rejected")).rejects.toBe(
      rejected,
    );
    first.triggerClose({ code: 1001, reason: "lost connection" });
    client.ensureConnected();
    const queued = client.getDaemonConfig("not-submitted").catch((error: unknown) => error);
    second.triggerClose({ code: 1001, reason: "lost handshake" });
    const failure = (await queued) as DaemonConnectionError;
    expect(failure).toBeInstanceOf(DaemonConnectionError);
    expect(failure.outcome).toBeUndefined();
    expect((rejected as Error & { outcome?: string }).outcome).toBeUndefined();
  },
);

test("initial acquisition preserves structured transport failures and ordinary offline errors retain their cause", async () => {
  const transport = createMockTransport();
  const failure = Object.assign(new Error("Destination identity changed"), {
    code: "server_id_mismatch",
    serverId: "srv_expected",
  });
  const client = new DaemonClient({
    url: "ws://transport",
    clientId: "structured-acquisition",
    reconnect: { enabled: false },
    transportFactory: () => transport.transport,
  });
  clients.push(client);
  const connecting = client.connect();
  const rejected = expect(connecting).rejects.toBe(failure);
  transport.triggerError(failure);
  await rejected;
  await expect(client.getDaemonConfig()).rejects.toMatchObject({
    code: "DAEMON_CONNECTION_LOST",
    cause: failure,
  });
});

// ---------------------------------------------------------------------------
// Relay endpoint security through the real secure channel
// ---------------------------------------------------------------------------

import {
  createDaemonChannel,
  exportPublicKey,
  generateKeyPair,
  openDaemonSecureChannel,
  type SecureChannel,
  type Transport as RelayWire,
} from "@getpaseo/relay/e2ee";

/**
 * An in-memory socket pair: the client side is a DaemonTransport, the daemon
 * side is the relay Transport the daemon's secure channel runs over. Frames
 * are delivered asynchronously like a real socket, and a close from either
 * side reaches the other with its code, as the browser WebSocket does.
 */
function createRelayLink(options?: { toDaemon?: (text: string) => string }) {
  const clientOpen = new Set<() => void>();
  const clientClose = new Set<(event?: unknown) => void>();
  const clientError = new Set<(event?: unknown) => void>();
  const clientMessage = new Set<(data: unknown, isBinary: boolean) => void>();
  let closed = false;
  const wire: RelayWire = {
    send: (data) => {
      if (closed) throw new Error("socket closed");
      const isBinary = typeof data !== "string";
      setTimeout(() => {
        for (const handler of clientMessage) handler(data, isBinary);
      }, 0);
    },
    close: (code = 1005, reason = "") => shutdown(code, reason),
    onmessage: null,
    onclose: null,
    onerror: null,
  };
  const shutdown = (code: number, reason: string) => {
    if (closed) return;
    closed = true;
    setTimeout(() => {
      wire.onclose?.(code, reason);
      for (const handler of clientClose) handler({ code, reason });
    }, 0);
  };
  const transport: DaemonTransport = {
    send: (data) => {
      if (closed) throw new Error("socket closed");
      if (typeof data === "string") {
        const text = options?.toDaemon ? options.toDaemon(data) : data;
        setTimeout(() => wire.onmessage?.({ data: text, isBinary: false }), 0);
        return;
      }
      const bytes = data instanceof ArrayBuffer ? new Uint8Array(data) : data;
      const copy = bytes.slice().buffer as ArrayBuffer;
      setTimeout(() => wire.onmessage?.({ data: copy, isBinary: true }), 0);
    },
    close: (code = 1005, reason = "") => shutdown(code, reason),
    onOpen: (handler) => {
      clientOpen.add(handler);
      return () => clientOpen.delete(handler);
    },
    onClose: (handler) => {
      clientClose.add(handler);
      return () => clientClose.delete(handler);
    },
    onError: (handler) => {
      clientError.add(handler);
      return () => clientError.delete(handler);
    },
    onMessage: (handler) => {
      clientMessage.add(handler);
      return () => clientMessage.delete(handler);
    },
  };
  return {
    transport,
    wire,
    open: () => {
      for (const handler of clientOpen) handler();
    },
    isClosed: () => closed,
  };
}

function serverInfoFrame(features: Record<string, boolean>): string {
  return wrapSessionMessage({
    type: "status",
    payload: {
      status: "server_info",
      serverId: "srv_test",
      hostname: null,
      version: null,
      features,
    },
  });
}

/** Opens the daemon side of a link and answers the application hello with the daemon's feature flags. */
function serveProtectedDaemon(
  link: ReturnType<typeof createRelayLink>,
  keys: ReturnType<typeof generateKeyPair>,
  features: Record<string, boolean>,
  received: unknown[] = [],
): void {
  let channel: SecureChannel | null = null;
  const pendingAnswers: string[] = [];
  const opened = openDaemonSecureChannel(link.wire, {
    daemonKeyPair: keys,
    events: {
      onmessage: (data) => {
        received.push(data);
        if (typeof data !== "string") return;
        const frame = JSON.parse(data) as { type?: string };
        if (frame.type !== "hello") return;
        const answer = serverInfoFrame(features);
        if (channel) void channel.send(answer);
        else pendingAnswers.push(answer);
      },
    },
  });
  void (async () => {
    try {
      channel = await opened;
      for (const answer of pendingAnswers.splice(0)) void channel.send(answer);
    } catch {
      // the test asserts on the client side
    }
  })();
}

test("connects in legacy mode to a daemon that only speaks the legacy construction", async () => {
  const keys = generateKeyPair();
  const modes: string[] = [];
  const client = new DaemonClient({
    url: "ws://relay.test/ws?role=client&serverId=srv_test&v=2",
    clientId: "clsk_security_legacy_daemon",
    e2ee: {
      enabled: true,
      daemonPublicKeyB64: exportPublicKey(keys.publicKey),
      onSecurityMode: (mode) => modes.push(mode),
    },
    reconnect: { enabled: false },
    transportFactory: () => {
      const link = createRelayLink();
      const opened = createDaemonChannel(link.wire, keys, {
        onmessage: (data) => {
          if (typeof data !== "string") return;
          if ((JSON.parse(data) as { type?: string }).type !== "hello") return;
          void opened.then((ch) => ch.send(serverInfoFrame({ ownedSubscriptions: true })));
        },
      });
      void opened.catch(() => {});
      setTimeout(() => link.open(), 0);
      return link.transport;
    },
  });
  clients.push(client);

  await client.connect();
  expect(client.getConnectionState().status).toBe("connected");
  expect(modes).toEqual(["legacy"]);
});

test("refuses legacy endpoint security on reconnect once the daemon negotiated protected", async () => {
  const keys = generateKeyPair();
  const modes: string[] = [];
  const links: ReturnType<typeof createRelayLink>[] = [];
  const legacyReceived: unknown[] = [];
  const client = new DaemonClient({
    url: "ws://relay.test/ws?role=client&serverId=srv_test&v=2",
    clientId: "clsk_security_latch",
    e2ee: {
      enabled: true,
      daemonPublicKeyB64: exportPublicKey(keys.publicKey),
      onSecurityMode: (mode) => modes.push(mode),
    },
    reconnect: { enabled: true, baseDelayMs: 1, maxDelayMs: 1 },
    transportFactory: () => {
      const link = createRelayLink();
      links.push(link);
      if (links.length === 1) {
        serveProtectedDaemon(link, keys, { relayProtectedSecurity: true });
      } else {
        // A daemon that only speaks the legacy construction (older release).
        void createDaemonChannel(link.wire, keys, {
          onmessage: (data) => legacyReceived.push(data),
        }).catch(() => {});
      }
      setTimeout(() => link.open(), 0);
      return link.transport;
    },
  });
  clients.push(client);

  await client.connect();
  expect(client.getConnectionState().status).toBe("connected");
  expect(modes).toEqual(["protected"]);

  // The relay drops the session; the client reconnects to a legacy-only daemon.
  links[0].wire.close(1012, "Server disconnected");
  await vi.waitFor(() => expect(links).toHaveLength(2));
  await vi.waitFor(() => expect(links[1].isClosed()).toBe(true));
  await vi.waitFor(() => expect(client.getConnectionState().status).toBe("disconnected"));
  await new Promise((resolve) => setTimeout(resolve, 20));

  expect(links).toHaveLength(2);
  expect(modes).toEqual(["protected"]);
  expect(legacyReceived).toEqual([]);
  expect(client.lastError).toContain(
    "Endpoint security handshake failed: daemon offered only legacy endpoint security",
  );
});

test("closes before admission when a protected-capable daemon is reached in legacy mode", async () => {
  const keys = generateKeyPair();
  const daemonReceived: unknown[] = [];
  let attempts = 0;
  const client = new DaemonClient({
    url: "ws://relay.test/ws?role=client&serverId=srv_test&v=2",
    clientId: "clsk_security_downgrade",
    e2ee: { enabled: true, daemonPublicKeyB64: exportPublicKey(keys.publicKey) },
    reconnect: { enabled: true, baseDelayMs: 1, maxDelayMs: 1 },
    transportFactory: () => {
      attempts += 1;
      // A relay in the middle strips the protected offer from the client hello.
      const link = createRelayLink({
        toDaemon: (text) => {
          if (!text.startsWith("{")) return text;
          const parsed = JSON.parse(text) as Record<string, unknown>;
          if (parsed.type !== "e2ee_hello") return text;
          const { protected: _dropped, ...legacyHello } = parsed;
          return JSON.stringify(legacyHello);
        },
      });
      serveProtectedDaemon(link, keys, { relayProtectedSecurity: true }, daemonReceived);
      setTimeout(() => link.open(), 0);
      return link.transport;
    },
  });
  clients.push(client);

  const connecting = client.connect();
  void connecting.catch(() => {});
  const queued = client.ping({ timeoutMs: 10_000 });
  void queued.catch(() => {});

  await expect(connecting).rejects.toThrow(
    "Endpoint security handshake failed: daemon requires protected endpoint security",
  );
  await expect(queued).rejects.toThrow();
  await new Promise((resolve) => setTimeout(resolve, 20));

  expect(attempts).toBe(1);
  expect(client.getConnectionState().status).toBe("disconnected");
  // Only the application hello reached the daemon; the queued command never did.
  expect(daemonReceived).toHaveLength(1);
  expect(JSON.parse(daemonReceived[0] as string)).toMatchObject({ type: "hello" });
});

test.each([
  { chunked: false, transportChunked: false },
  { chunked: true, transportChunked: false },
  { chunked: false, transportChunked: true },
  { chunked: true, transportChunked: true },
])(
  "default terminal observation requests ANSI replay (replay=$chunked, transport=$transportChunked)",
  async ({ chunked, transportChunked }) => {
    const transport = createMockTransport();
    const client = new DaemonClient({
      url: "ws://test",
      clientId: "clsk_unit_test",
      logger: createMockLogger(),
      reconnect: { enabled: false },
      transportFactory: () => transport.transport,
    });
    clients.push(client);
    const connecting = client.connect();
    transport.triggerOpen({
      preserveSent: true,
      features: {
        ownedSubscriptions: true,
        "terminal-restore-modes": true,
        binaryChunkingV1: transportChunked,
      },
    });
    await connecting;
    const hello = JSON.parse(transport.sent[0] as string);
    expect(hello.capabilities[CLIENT_CAPS.terminalChunkedReplay]).toBe(true);
    expect(hello.capabilities[CLIENT_CAPS.binaryChunkingV1]).toBe(true);
    const wire: Uint8Array[] = [];
    const sender = new ChunkedTransport({
      frameBytes: 17,
      send: (frame) => {
        if (typeof frame === "string") throw new Error("Expected binary terminal frame");
        wire.push(frame);
        transport.triggerMessage(frame);
      },
      deliver: () => {},
    });
    sender.enabled = transportChunked;
    const events: import("./terminal-stream-router").TerminalStreamEvent[] = [];
    const observation = client.observeTerminal("default-terminal", (event) => events.push(event));
    await vi.waitFor(() =>
      expect(parseSentFrame(transport.sent.at(-1)).type).toBe("subscribe_terminal_request"),
    );
    const request = parseSentFrame(transport.sent.at(-1));
    expect(request.restore).toEqual({ mode: "full-snapshot" });
    transport.triggerMessage(
      wrapSessionMessage({
        type: "subscribe_terminal_response",
        payload: {
          terminalId: "default-terminal",
          requestId: request.requestId,
          subscriptionId: "default-subscription",
          slot: 2,
          error: null,
        },
      }),
    );
    await observation.ready;
    const data = new TextEncoder().encode("\x1b[31mretained 界🙂\x1b[0m");
    const metadata = { rows: 24, cols: 80, retainedHistoryLines: 1000 };
    if (chunked) {
      await sender.send(
        encodeTerminalStreamFrame({
          opcode: TerminalStreamOpcode.ReplayBegin,
          slot: 2,
          payload: JSON.stringify(metadata),
        }),
      );
      await sender.send(
        encodeTerminalStreamFrame({
          opcode: TerminalStreamOpcode.ReplayData,
          slot: 2,
          payload: data,
        }),
      );
      await sender.send(
        encodeTerminalStreamFrame({ opcode: TerminalStreamOpcode.ReplayEnd, slot: 2 }),
      );
    } else {
      // An ANSI-era host selects its existing Restore path for this explicit request.
      await sender.send(
        encodeTerminalStreamFrame({ opcode: TerminalStreamOpcode.Restore, slot: 2, payload: data }),
      );
    }
    if (transportChunked) {
      expect(wire.length).toBeGreaterThan(chunked ? 3 : 1);
      expect(wire.some((frame) => frame[0] === 0x31)).toBe(true);
      expect(wire.every((frame) => frame.length <= 17)).toBe(true);
    } else {
      expect(wire.map((frame) => frame[0])).toEqual(chunked ? [6, 7, 8] : [5]);
    }
    expect(events).toEqual([
      {
        terminalId: "default-terminal",
        subscriptionId: "default-subscription",
        type: "replay",
        replay: chunked ? { type: "begin", ...metadata } : { type: "begin" },
      },
      {
        terminalId: "default-terminal",
        subscriptionId: "default-subscription",
        type: "replay",
        replay: { type: "data", data },
      },
      {
        terminalId: "default-terminal",
        subscriptionId: "default-subscription",
        type: "replay",
        replay: { type: "end" },
      },
    ]);
    const live = new TextEncoder().encode("live after replay 界🙂");
    await sender.send(
      encodeTerminalStreamFrame({ opcode: TerminalStreamOpcode.Output, slot: 2, payload: live }),
    );
    expect(events.at(-1)).toEqual({
      terminalId: "default-terminal",
      subscriptionId: "default-subscription",
      type: "output",
      data: live,
    });
  },
);

test("uses the frame budget selected by an asynchronously opened transport", async () => {
  const mock = createMockTransport();
  mock.transport.maxFrameBytes = 1024;
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "dynamic-budget",
    transportFactory: () => mock.transport,
    reconnect: { enabled: false },
  });
  clients.push(client);
  const connecting = client.connect();
  mock.transport.maxFrameBytes = 16;
  mock.triggerOpen({ features: { binaryChunkingV1: true } });
  await connecting;
  client.sendHostFrame("route", new Uint8Array(100));
  await vi.waitFor(() => expect(mock.sent.length).toBeGreaterThan(1));
  expect(mock.sent.every((frame) => typeof frame !== "string" && frame.byteLength <= 16)).toBe(
    true,
  );
});

test.each([false, true])("routed sends wait for origin drain (binary=%s)", async (binary) => {
  const mock = createMockTransport();
  let drain!: () => void;
  let blocked = false;
  const send = mock.transport.send;
  mock.transport.send = (frame) => {
    send(frame);
    if (blocked)
      return new Promise<void>((resolve) => {
        drain = resolve;
      });
  };
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "routed-drain",
    transportFactory: () => mock.transport,
    reconnect: { enabled: false },
  });
  clients.push(client);
  const connecting = client.connect();
  mock.triggerOpen({ features: { binaryChunkingV1: true } });
  await connecting;
  blocked = true;
  let finished = false;
  const write = Promise.resolve(
    client.sendHostFrame("route", binary ? new Uint8Array([1]) : "hello"),
  ).then(() => {
    finished = true;
    return undefined;
  });
  await Promise.resolve();
  expect(finished).toBe(false);
  drain();
  await write;
  expect(finished).toBe(true);
});

test("a queued admission failure rejects its RPC without closing the client", async () => {
  const mock = createMockTransport();
  const send = mock.transport.send;
  let block = false;
  let drain!: () => void;
  mock.transport.send = (frame) => {
    if (!block) return send(frame);
    if (typeof frame !== "string")
      return new Promise<void>((resolve) => {
        drain = resolve;
      });
    throw new Error("capacity");
  };
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "queued-admission",
    transportFactory: () => mock.transport,
    reconnect: { enabled: false },
  });
  clients.push(client);
  const connecting = client.connect();
  mock.triggerOpen();
  await connecting;
  block = true;
  const first = client.sendHostFrame("route", new Uint8Array([1]));
  const ping = client.ping({ timeoutMs: 1000 });
  void ping.catch(() => {});
  drain();
  await first;
  await expect(ping).rejects.toThrow("capacity");
  expect(client.isConnected).toBe(true);
});

test("RPC deadlines remain active while a preceding frame waits for drain", async () => {
  const mock = createMockTransport();
  const send = mock.transport.send;
  let blocked = false;
  let drain!: () => void;
  mock.transport.send = (frame) => {
    if (!blocked) return send(frame);
    if (typeof frame !== "string")
      return new Promise<void>((resolve) => {
        drain = resolve;
      });
  };
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "drain-deadline",
    transportFactory: () => mock.transport,
    reconnect: { enabled: false },
  });
  clients.push(client);
  const connecting = client.connect();
  mock.triggerOpen();
  await connecting;
  blocked = true;
  const first = client.sendHostFrame("route", new Uint8Array([1]));
  try {
    await expect(client.ping({ timeoutMs: 20 })).rejects.toThrow("No response to ping after");
    expect(client.isConnected).toBe(true);
  } finally {
    drain();
    await first;
  }
});

test.each([false, true])(
  "event listener errors do not close the transport (chunked=%s)",
  async (chunked) => {
    const mock = createMockTransport();
    const closed = vi.fn();
    mock.transport.close = closed;
    const client = new DaemonClient({
      url: "ws://test",
      clientId: "listener-error",
      transportFactory: () => mock.transport,
      reconnect: { enabled: false },
    });
    clients.push(client);
    const connecting = client.connect();
    mock.triggerOpen({ features: { binaryChunkingV1: chunked } });
    await connecting;
    const unsubscribe = client.subscribe(() => {
      throw new Error("listener failed");
    });
    const text = wrapSessionMessage({
      type: "agent_deleted",
      payload: { agentId: "agent-test", requestId: "listener-test" },
    });
    const payload = new TextEncoder().encode(text);
    const frame = chunked ? new Uint8Array([0x31, 1, 0, 3, ...payload]) : text;
    expect(() => mock.triggerMessage(frame)).toThrow("listener failed");
    expect(closed).not.toHaveBeenCalled();
    unsubscribe();
    const events: string[] = [];
    client.subscribe((event) => {
      events.push(event.type);
    });
    mock.triggerMessage(frame);
    expect(events).toEqual(["agent_deleted"]);
    await client.sendHostFrame("route", "still connected");
    expect(client.isConnected).toBe(true);
  },
);

test("malformed chunk metadata still closes the client transport", async () => {
  const mock = createMockTransport();
  const closed = vi.fn();
  mock.transport.close = closed;
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "malformed-chunk",
    transportFactory: () => mock.transport,
    reconnect: { enabled: false },
  });
  clients.push(client);
  const connecting = client.connect();
  mock.triggerOpen({ features: { binaryChunkingV1: true } });
  await connecting;
  mock.triggerMessage(new Uint8Array([0x31, 2, 0, 3, 65]));
  expect(closed).toHaveBeenCalledWith(4003, "Invalid chunked transport");
});

// Amble's file-upload module owns uploadFile; its admission is covered by file-upload/transport.test.ts.
test.skip.each([
  FileTransferOpcode.FileBegin,
  FileTransferOpcode.FileChunk,
  FileTransferOpcode.FileEnd,
])("upload stops at a queued pre-write rejection (opcode=%s)", async (opcode) => {
  const mock = createMockTransport();
  const send = mock.transport.send;
  let drain!: () => void;
  let blocked = false;
  const attempts: number[] = [];
  mock.transport.send = (frame) => {
    if (typeof frame !== "string") {
      const decoded = decodeFileTransferFrame(assertUint8Array(frame));
      if (decoded) {
        attempts.push(decoded.opcode);
        if (decoded.opcode === opcode) throw new Error("upload capacity");
      } else if (blocked)
        return new Promise<void>((resolve) => {
          drain = resolve;
        });
    }
    return send(frame);
  };
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "upload-admission",
    transportFactory: () => mock.transport,
    reconnect: { enabled: false },
  });
  clients.push(client);
  const connecting = client.connect();
  mock.triggerOpen();
  await connecting;
  blocked = true;
  const first = client.sendHostFrame("route", new Uint8Array([1]));
  const upload = client.uploadFile({
    fileName: "file.bin",
    mimeType: "application/octet-stream",
    bytes: new Uint8Array([1, 2]),
    chunkSize: 1,
  });
  let rejected: unknown;
  void upload.catch((error) => {
    rejected = error;
  });
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  drain();
  await first;
  await vi.waitFor(() => expect(rejected).toMatchObject({ message: "upload capacity" }), {
    timeout: 500,
  });
  expect(attempts.at(-1)).toBe(opcode);
  expect(client.isConnected).toBe(true);
});

test.each(["latency", "dictation start", "dictation finish"])(
  "queued control send rejection reaches its caller (%s)",
  async (operation) => {
    const mock = createMockTransport();
    const send = mock.transport.send;
    let blocked = false;
    let drain!: () => void;
    mock.transport.send = (frame) => {
      if (!blocked) return send(frame);
      if (typeof frame !== "string")
        return new Promise<void>((resolve) => {
          drain = resolve;
        });
      throw new Error("control capacity");
    };
    const client = new DaemonClient({
      url: "ws://test",
      clientId: "control-admission",
      transportFactory: () => mock.transport,
      reconnect: { enabled: false },
    });
    clients.push(client);
    const connecting = client.connect();
    mock.triggerOpen();
    await connecting;
    blocked = true;
    const first = client.sendHostFrame("route", new Uint8Array([1]));
    let result: Promise<unknown>;
    if (operation === "latency") result = client.measureLatency({ timeoutMs: 1000 });
    else if (operation === "dictation start")
      result = client.startDictationStream("dictation", "pcm");
    else result = client.finishDictationStream("dictation", 0);
    const rejected = expect(result).rejects.toThrow("control capacity");
    drain();
    await first;
    await rejected;
    expect(client.isConnected).toBe(true);
  },
);

test("routed channels inherit an origin without drain support", async () => {
  const { createHostChannelTransport } = await import("./hosts/index.js");
  const mock = createMockTransport();
  mock.transport.supportsDrain = false;
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "unpaced-route",
    transportFactory: () => mock.transport,
    reconnect: { enabled: false },
  });
  clients.push(client);
  const connecting = client.connect();
  mock.triggerOpen();
  await connecting;
  const route = createHostChannelTransport(
    client,
    "srv_destination",
    "scope",
    "route",
  )({ url: "ws://route" });
  expect(route.supportsDrain).toBe(false);
  route.close();
});
