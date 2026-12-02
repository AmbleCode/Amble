// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { createServer, type ServerResponse } from "node:http";
import { createOpencodeClient, type OpencodeClient } from "@opencode-ai/sdk/v2/client";
import type { Logger } from "pino";
import { afterEach, describe, expect, test, vi } from "vitest";

import {
  isConnectionRefused,
  OpenCodeEventConsumer,
  OpenCodeServerUnreachableError,
  UNREACHABLE_MIN_DURATION_MS,
  UNREACHABLE_MIN_REFUSALS,
  type OpenCodeEventConsumerTiming,
  type OpenCodeEventSourceInput,
} from "./event-consumer.js";

const EXPECTED_STREAM_WATCHDOG_MS = 30_000;

describe("OpenCodeEventConsumer", () => {
  const cleanups: Array<() => Promise<void>> = [];
  afterEach(async () => {
    await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()));
  });

  test("settles when close wins immediately before an injected backoff wait", async () => {
    const upstream = await createSseUpstream();
    upstream.failNext(1);
    let consumer!: OpenCodeEventConsumer;
    let closePromise: Promise<void> | null = null;
    let observedAlreadyAborted = false;
    const timing: OpenCodeEventConsumerTiming = {
      arm: () => () => undefined,
      get wait() {
        closePromise = consumer.close();
        return async (_delayMs, signal) => {
          observedAlreadyAborted = signal.aborted;
          if (signal.aborted) throw signal.reason;
        };
      },
    };
    consumer = new OpenCodeEventConsumer({
      serverUrl: upstream.url,
      processExit: new Promise<Error>(() => undefined),
      logger: createRecordingLogger(),
      timing,
    });
    cleanups.push(upstream.close);

    await eventually(() => expect(observedAlreadyAborted).toBe(true));
    await expect(closePromise).resolves.toBeUndefined();
  });

  test("waits for server.connected and reconnects once after EOF", async () => {
    const upstream = await createSseUpstream();
    const timing = new ControlledTiming();
    const processExit = deferred<Error>();
    const listening = deferred<void>();
    const consumer = new OpenCodeEventConsumer({
      serverUrl: upstream.url,
      processExit: processExit.promise,
      listening: listening.promise,
      logger: createRecordingLogger(),
      timing,
    });
    cleanups.push(async () => {
      await consumer.close();
      await upstream.close();
    });
    const inputs: OpenCodeEventSourceInput[] = [];
    consumer.subscribe((input) => inputs.push(input));

    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(upstream.requests).toHaveLength(0);
    expect(consumer.diagnostics().attempt).toBe(0);
    listening.resolve();
    await upstream.connected(1);
    expect(await promiseState(consumer.ready())).toBe("pending");
    upstream.send(0, arbitraryRecord("/one"));
    await eventually(() => expect(inputs).toEqual([arbitraryRecord("/one")]));
    expect(await promiseState(consumer.ready())).toBe("pending");
    upstream.send(0, connectedRecord("/one"));
    await consumer.ready();
    expect(inputs).toEqual([arbitraryRecord("/one")]);

    upstream.end(0);
    await timing.waiting();
    expect(timing.waitDelays).toEqual([100]);
    timing.advanceWait();
    await upstream.connected(2);
    upstream.send(1, connectedRecord("/two"));
    await eventually(() => expect(inputs).toHaveLength(2));
    expect(inputs).toEqual([arbitraryRecord("/one"), connectedRecord("/two")]);
    expect(upstream.requests).toHaveLength(2);
    expect(upstream.requests.map((request) => request.url)).toEqual([
      "/global/event",
      "/global/event",
    ]);
  });

  test("reconnects a stalled response without publishing a terminal", async () => {
    const upstream = await createSseUpstream();
    const timing = new ControlledTiming();
    const consumer = new OpenCodeEventConsumer({
      serverUrl: upstream.url,
      processExit: new Promise<Error>(() => undefined),
      logger: createRecordingLogger(),
      timing,
    });
    cleanups.push(async () => {
      await consumer.close();
      await upstream.close();
    });
    const inputs: OpenCodeEventSourceInput[] = [];
    consumer.subscribe((input) => inputs.push(input));
    await upstream.connected(1);
    upstream.send(0, connectedRecord("/one"));
    await consumer.ready();

    timing.expireWatchdog();
    expect(timing.watchdogDelays).toEqual([5_000, EXPECTED_STREAM_WATCHDOG_MS]);
    await timing.waiting();
    timing.advanceWait();
    await upstream.connected(2);
    upstream.send(1, connectedRecord("/two"));
    await eventually(() => expect(inputs).toHaveLength(1));
    expect(inputs[0]).toEqual(connectedRecord("/two"));
  });

  test("retries a first-record watchdog and exposes the recovery attempt", async () => {
    const upstream = await createSseUpstream();
    upstream.stallNext(1);
    const timing = new ControlledTiming();
    const logger = createRecordingLogger();
    const consumer = new OpenCodeEventConsumer({
      serverUrl: upstream.url,
      processExit: new Promise<Error>(() => undefined),
      logger,
      timing,
      createClient: (baseUrl) =>
        createOpencodeClient({
          baseUrl,
          // Keep the abandoned socket open to reproduce a fetch that does not unwind on abort.
          fetch: (request) => fetch(new Request(request, { signal: null })),
        }),
    });
    cleanups.push(async () => {
      await consumer.close();
      await upstream.close();
    });

    await upstream.connected(1);
    expect(timing.watchdogDelays).toEqual([5_000]);
    timing.expireWatchdog();
    await timing.waiting();
    expect(consumer.diagnostics()).toMatchObject({
      attempt: 1,
      phase: "first-record",
      lastOutcome: "watchdog",
      lastError: "OpenCode event stream first-record watchdog expired",
    });
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        attempt: 1,
        phase: "first-record",
        outcome: "watchdog",
        everReady: false,
      }),
      "OpenCode event stream connection failed; retrying",
    );

    timing.advanceWait();
    await upstream.connected(2);
    upstream.send(1, connectedRecord("/recovered"));
    await consumer.ready();
    expect(consumer.diagnostics()).toMatchObject({
      attempt: 2,
      phase: "stream",
    });
    expect(upstream.isOpen(0)).toBe(true);
    upstream.resume(0);
    upstream.send(0, connectedRecord("/abandoned"));
    upstream.send(0, arbitraryRecord("/abandoned"));
    const inputs: OpenCodeEventSourceInput[] = [];
    consumer.subscribe((input) => inputs.push(input));
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(inputs).toEqual([]);
  });

  test("publishes one terminal and stops reconnecting on process exit", async () => {
    const upstream = await createSseUpstream();
    const timing = new ControlledTiming();
    const processExit = deferred<Error>();
    const consumer = new OpenCodeEventConsumer({
      serverUrl: upstream.url,
      processExit: processExit.promise,
      logger: createRecordingLogger(),
      timing,
    });
    cleanups.push(async () => {
      await consumer.close();
      await upstream.close();
    });
    const inputs: OpenCodeEventSourceInput[] = [];
    consumer.subscribe((input) => inputs.push(input));
    await upstream.connected(1);
    upstream.send(0, connectedRecord("/one"));
    await consumer.ready();

    processExit.resolve(new Error("process exited"));
    await eventually(() => expect(inputs).toHaveLength(1));
    expect(inputs[0]).toMatchObject({ type: "server-exited" });
    expect(upstream.requests).toHaveLength(1);
  });

  test("backs off repeated zero-record EOFs exponentially up to the cap", async () => {
    const upstream = await createSseUpstream();
    const timing = new ControlledTiming();
    const logger = createRecordingLogger();
    const consumer = new OpenCodeEventConsumer({
      serverUrl: upstream.url,
      processExit: new Promise<Error>(() => undefined),
      logger,
      timing,
      random: () => 1,
    });
    cleanups.push(async () => {
      await consumer.close();
      await upstream.close();
    });

    for (let connection = 0; connection < 8; connection += 1) {
      await upstream.connected(connection + 1);
      upstream.end(connection);
      await timing.waiting();
      timing.advanceWait();
    }

    expect(timing.waitDelays).toEqual([1_000, 2_000, 4_000, 8_000, 16_000, 32_000, 60_000, 60_000]);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        phase: "first-record",
        outcome: "ended",
        attempt: 4,
        consecutiveFailures: 4,
        elapsedMs: expect.any(Number),
        retryDelayMs: 8_000,
        everReady: false,
      }),
      "OpenCode event stream connection failed; retrying",
    );
    // Failures 5-8 are suppressed; only the first four were logged.
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.debug).toHaveBeenCalledTimes(3);
  });

  test("applies equal jitter between half and the full backoff delay", async () => {
    const upstream = await createSseUpstream();
    const timing = new ControlledTiming();
    const consumer = new OpenCodeEventConsumer({
      serverUrl: upstream.url,
      processExit: new Promise<Error>(() => undefined),
      logger: createRecordingLogger(),
      timing,
      random: () => 0,
    });
    cleanups.push(async () => {
      await consumer.close();
      await upstream.close();
    });

    for (let connection = 0; connection < 2; connection += 1) {
      await upstream.connected(connection + 1);
      upstream.end(connection);
      await timing.waiting();
      timing.advanceWait();
    }

    expect(timing.waitDelays).toEqual([500, 1_000]);
  });

  test("stops retrying promptly when closed during a long backoff", async () => {
    const upstream = await createSseUpstream();
    const timing = new ControlledTiming();
    const consumer = new OpenCodeEventConsumer({
      serverUrl: upstream.url,
      processExit: new Promise<Error>(() => undefined),
      logger: createRecordingLogger(),
      timing,
      random: () => 1,
    });
    cleanups.push(upstream.close);
    await upstream.connected(1);
    upstream.end(0);
    await timing.waiting();

    await consumer.close();
    await new Promise<void>((resolve) => setImmediate(resolve));

    expect(upstream.requests).toHaveLength(1);
  });

  test("isolates a throwing subscriber from the shared transport", async () => {
    const upstream = await createSseUpstream();
    const timing = new ControlledTiming();
    const consumer = new OpenCodeEventConsumer({
      serverUrl: upstream.url,
      processExit: new Promise<Error>(() => undefined),
      logger: createRecordingLogger(),
      timing,
    });
    cleanups.push(async () => {
      await consumer.close();
      await upstream.close();
    });
    const inputs: OpenCodeEventSourceInput[] = [];
    consumer.subscribe(() => {
      throw new Error("listener failed");
    });
    consumer.subscribe((input) => inputs.push(input));

    await upstream.connected(1);
    upstream.send(0, connectedRecord("/one"));
    await consumer.ready();
    upstream.send(0, arbitraryRecord("/one"));
    await eventually(() => expect(inputs).toHaveLength(1));
    expect(inputs).toEqual([arbitraryRecord("/one")]);
  });

  test("logs OpenCode plugin load errors from the shared stream", async () => {
    const upstream = await createSseUpstream();
    const logger = createRecordingLogger();
    const consumer = new OpenCodeEventConsumer({
      serverUrl: upstream.url,
      processExit: new Promise<Error>(() => undefined),
      logger,
    });
    cleanups.push(async () => {
      await consumer.close();
      await upstream.close();
    });

    await upstream.connected(1);
    upstream.send(0, connectedRecord("/workspace"));
    await consumer.ready();
    upstream.send(0, pluginErrorRecord("/workspace"));

    await eventually(() =>
      expect(logger.warn).toHaveBeenCalledWith(
        expect.objectContaining({
          directory: "/workspace",
          error: expect.objectContaining({
            data: expect.objectContaining({ message: expect.stringContaining("plugin") }),
          }),
        }),
        "OpenCode plugin failed",
      ),
    );
  });

  test("reconnects after a socket error with a delivered-record backoff reset", async () => {
    const upstream = await createSseUpstream();
    const timing = new ControlledTiming();
    const consumer = new OpenCodeEventConsumer({
      serverUrl: upstream.url,
      processExit: new Promise<Error>(() => undefined),
      logger: createRecordingLogger(),
      timing,
    });
    cleanups.push(async () => {
      await consumer.close();
      await upstream.close();
    });
    await upstream.connected(1);
    upstream.send(0, connectedRecord("/one"));
    await consumer.ready();
    upstream.destroy(0);
    await timing.waiting();
    expect(timing.waitDelays).toEqual([100]);
  });

  test("routes initial HTTP failures through consumer backoff before readiness", async () => {
    const upstream = await createSseUpstream();
    upstream.failNext(2);
    const timing = new ControlledTiming();
    const consumer = new OpenCodeEventConsumer({
      serverUrl: upstream.url,
      processExit: new Promise<Error>(() => undefined),
      logger: createRecordingLogger(),
      timing,
      random: () => 1,
    });
    cleanups.push(async () => {
      await consumer.close();
      await upstream.close();
    });

    await timing.waiting();
    expect(upstream.requests).toHaveLength(1);
    expect(await promiseState(consumer.ready())).toBe("pending");
    timing.advanceWait();
    await timing.waiting();
    expect(upstream.requests).toHaveLength(2);
    timing.advanceWait();
    await upstream.connected(1);
    upstream.send(0, connectedRecord("/ready"));
    await consumer.ready();
    expect(timing.waitDelays).toEqual([1_000, 2_000]);
  });

  test("disables SDK SSE retries at the real request seam", async () => {
    const upstream = await createSseUpstream();
    const realClient = createOpencodeClient({ baseUrl: upstream.url });
    let requestOptions: unknown;
    const consumer = new OpenCodeEventConsumer({
      serverUrl: upstream.url,
      processExit: new Promise<Error>(() => undefined),
      logger: createRecordingLogger(),
      createClient: () =>
        ({
          ...realClient,
          global: {
            ...realClient.global,
            event: (options: unknown) => {
              requestOptions = options;
              return realClient.global.event(options as never);
            },
          },
        }) as OpencodeClient,
    });
    cleanups.push(async () => {
      await consumer.close();
      await upstream.close();
    });
    await upstream.connected(1);

    expect(requestOptions).toMatchObject({ sseMaxRetryAttempts: 0 });
  });

  test("retains the SDK error behind a zero-record stream", async () => {
    const upstream = await createSseUpstream();
    upstream.failNext(1);
    const timing = new ControlledTiming();
    const logger = createRecordingLogger();
    const consumer = new OpenCodeEventConsumer({
      serverUrl: upstream.url,
      processExit: new Promise<Error>(() => undefined),
      logger,
      timing,
    });
    cleanups.push(async () => {
      await consumer.close();
      await upstream.close();
    });

    await timing.waiting();
    expect(consumer.diagnostics()).toMatchObject({
      attempt: 1,
      phase: "first-record",
      lastOutcome: "error",
      lastError: "SSE failed: 503 Service Unavailable",
    });
  });

  test("rejects readiness and publishes terminal when the process exits before a record", async () => {
    const upstream = await createSseUpstream();
    const processExit = deferred<Error>();
    const consumer = new OpenCodeEventConsumer({
      serverUrl: upstream.url,
      processExit: processExit.promise,
      logger: createRecordingLogger(),
    });
    cleanups.push(async () => {
      await consumer.close();
      await upstream.close();
    });
    const inputs: OpenCodeEventSourceInput[] = [];
    consumer.subscribe((input) => inputs.push(input));
    await upstream.connected(1);

    processExit.resolve(new Error("process exited before ready"));

    await expect(consumer.ready()).rejects.toThrow("process exited before ready");
    expect(inputs).toEqual([expect.objectContaining({ type: "server-exited" })]);
  });

  test("retires a ready server whose port keeps refusing connections", async () => {
    const upstream = await createSseUpstream();
    const timing = new ControlledTiming();
    let now = 0;
    const onUnreachable = vi.fn();
    const consumer = new OpenCodeEventConsumer({
      serverUrl: upstream.url,
      processExit: new Promise<Error>(() => undefined),
      logger: createRecordingLogger(),
      timing,
      random: () => 1,
      now: () => now,
      onUnreachable,
    });
    cleanups.push(() => consumer.close());
    const inputs: OpenCodeEventSourceInput[] = [];
    consumer.subscribe((input) => inputs.push(input));
    await upstream.connected(1);
    upstream.send(0, connectedRecord("/one"));
    await consumer.ready();

    // The listener dies with no observed process exit; only real ECONNREFUSED remains.
    await upstream.close();
    // The first wait follows the delivered stream's EOF, then one per refusal.
    for (let wait = 0; wait < UNREACHABLE_MIN_REFUSALS; wait += 1) {
      await timing.waiting();
      expect(inputs).toEqual([]);
      now += UNREACHABLE_MIN_DURATION_MS / 2;
      timing.advanceWait();
    }

    await eventually(() => expect(inputs).toHaveLength(1));
    expect(inputs[0]).toMatchObject({ type: "server-exited" });
    const error = (inputs[0] as { error: Error }).error;
    expect(error).toBeInstanceOf(OpenCodeServerUnreachableError);
    expect(onUnreachable).toHaveBeenCalledTimes(1);
    expect(onUnreachable).toHaveBeenCalledWith(error);
    // Retired: no further reconnect is scheduled.
    const waits = timing.waitDelays.length;
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(timing.waitDelays).toHaveLength(waits);
  });

  test("a single transient refusal after readiness does not retire the server", async () => {
    const upstream = await createSseUpstream();
    const timing = new ControlledTiming();
    let now = 0;
    let refuseNext = 0;
    const onUnreachable = vi.fn();
    const consumer = new OpenCodeEventConsumer({
      serverUrl: upstream.url,
      processExit: new Promise<Error>(() => undefined),
      logger: createRecordingLogger(),
      timing,
      now: () => now,
      onUnreachable,
      createClient: (baseUrl) =>
        refusingClient(baseUrl, () => {
          if (refuseNext === 0) return false;
          refuseNext -= 1;
          return true;
        }),
    });
    cleanups.push(async () => {
      await consumer.close();
      await upstream.close();
    });
    const inputs: OpenCodeEventSourceInput[] = [];
    consumer.subscribe((input) => inputs.push(input));
    await upstream.connected(1);
    upstream.send(0, connectedRecord("/one"));
    await consumer.ready();

    // Refusals separated by a successful reconnect never accumulate, however much time passes.
    for (let cycle = 0; cycle <= UNREACHABLE_MIN_REFUSALS; cycle += 1) {
      refuseNext = 1;
      upstream.end(cycle);
      await timing.waiting();
      timing.advanceWait();
      await timing.waiting();
      now += UNREACHABLE_MIN_DURATION_MS;
      timing.advanceWait();
      await upstream.connected(cycle + 2);
      upstream.send(cycle + 1, arbitraryRecord("/again"));
      await eventually(() => expect(inputs).toHaveLength(cycle + 1));
    }

    expect(onUnreachable).not.toHaveBeenCalled();
    expect(inputs.every((input) => "payload" in input)).toBe(true);
  });

  test("rapid refusals shorter than the minimum duration do not retire the server", async () => {
    const upstream = await createSseUpstream();
    const timing = new ControlledTiming();
    let refusing = false;
    const onUnreachable = vi.fn();
    const consumer = new OpenCodeEventConsumer({
      serverUrl: upstream.url,
      processExit: new Promise<Error>(() => undefined),
      logger: createRecordingLogger(),
      timing,
      now: () => 0,
      onUnreachable,
      createClient: (baseUrl) => refusingClient(baseUrl, () => refusing),
    });
    cleanups.push(async () => {
      await consumer.close();
      await upstream.close();
    });
    await upstream.connected(1);
    upstream.send(0, connectedRecord("/one"));
    await consumer.ready();

    refusing = true;
    upstream.end(0);
    for (let refusal = 0; refusal < UNREACHABLE_MIN_REFUSALS * 3; refusal += 1) {
      await timing.waiting();
      timing.advanceWait();
    }
    await timing.waiting();

    expect(onUnreachable).not.toHaveBeenCalled();
  });

  test("refusals before the server was ever ready leave startup to its own timeout", async () => {
    const timing = new ControlledTiming();
    let now = 0;
    const onUnreachable = vi.fn();
    const consumer = new OpenCodeEventConsumer({
      serverUrl: "http://127.0.0.1:1",
      processExit: new Promise<Error>(() => undefined),
      logger: createRecordingLogger(),
      timing,
      now: () => now,
      onUnreachable,
      createClient: (baseUrl) => refusingClient(baseUrl, () => true),
    });
    cleanups.push(() => consumer.close());

    for (let refusal = 0; refusal < UNREACHABLE_MIN_REFUSALS * 2; refusal += 1) {
      await timing.waiting();
      now += UNREACHABLE_MIN_DURATION_MS;
      timing.advanceWait();
    }
    await timing.waiting();

    expect(onUnreachable).not.toHaveBeenCalled();
    expect(await promiseState(consumer.ready())).toBe("pending");
  });

  test("recognizes fetch's nested ECONNREFUSED shapes only", () => {
    const refused = Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" });
    expect(isConnectionRefused(new TypeError("fetch failed", { cause: refused }))).toBe(true);
    expect(
      isConnectionRefused(
        new TypeError("fetch failed", { cause: new AggregateError([refused], "all failed") }),
      ),
    ).toBe(true);
    expect(isConnectionRefused(new Error("SSE failed: 503 Service Unavailable"))).toBe(false);
    expect(isConnectionRefused(Object.assign(new Error("reset"), { code: "ECONNRESET" }))).toBe(
      false,
    );
    expect(isConnectionRefused(undefined)).toBe(false);
  });

  test("intentional close does not publish a false terminal", async () => {
    const upstream = await createSseUpstream();
    const consumer = new OpenCodeEventConsumer({
      serverUrl: upstream.url,
      processExit: new Promise<Error>(() => undefined),
      logger: createRecordingLogger(),
    });
    cleanups.push(upstream.close);
    const inputs: OpenCodeEventSourceInput[] = [];
    consumer.subscribe((input) => inputs.push(input));
    await upstream.connected(1);
    upstream.send(0, connectedRecord("/one"));
    await consumer.ready();

    await consumer.close();

    expect(inputs).toEqual([]);

    const waitingConsumer = new OpenCodeEventConsumer({
      serverUrl: upstream.url,
      processExit: new Promise<Error>(() => undefined),
      listening: new Promise<void>(() => undefined),
      logger: createRecordingLogger(),
    });
    await waitingConsumer.close();
    await expect(waitingConsumer.ready()).rejects.toThrow("OpenCode event source closed");
    expect(upstream.requests).toHaveLength(1);
  });
});

class ControlledTiming implements OpenCodeEventConsumerTiming {
  private waits: Array<() => void> = [];
  private watchdog: (() => void) | null = null;
  readonly waitDelays: number[] = [];
  readonly watchdogDelays: number[] = [];
  arm(delayMs: number, callback: () => void): () => void {
    this.watchdogDelays.push(delayMs);
    this.watchdog = callback;
    return () => {
      if (this.watchdog === callback) this.watchdog = null;
    };
  }
  wait(delayMs: number, signal: AbortSignal): Promise<void> {
    this.waitDelays.push(delayMs);
    if (signal.aborted) return Promise.reject(signal.reason);
    return new Promise((resolve, reject) => {
      this.waits.push(resolve);
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
  }
  async waiting(): Promise<void> {
    await eventually(() => expect(this.waits).toHaveLength(1));
  }
  advanceWait(): void {
    this.waits.shift()?.();
  }
  expireWatchdog(): void {
    const watchdog = this.watchdog;
    this.watchdog = null;
    if (!watchdog) throw new Error("No watchdog is armed");
    watchdog();
  }
}

/** A real SDK client whose next requests fail the way fetch reports a refused socket. */
function refusingClient(baseUrl: string, refuse: () => boolean): OpencodeClient {
  const client = createOpencodeClient({ baseUrl });
  return {
    ...client,
    global: {
      ...client.global,
      event: (options: unknown) => {
        if (refuse()) {
          const cause = Object.assign(new Error(`connect ECONNREFUSED ${baseUrl}`), {
            code: "ECONNREFUSED",
          });
          return Promise.reject(new TypeError("fetch failed", { cause }));
        }
        return client.global.event(options as never);
      },
    },
  } as OpencodeClient;
}

function connectedRecord(directory: string) {
  return { directory, payload: { type: "server.connected", properties: {} } };
}

function createRecordingLogger(): Pick<Logger, "debug" | "warn"> {
  return {
    debug: vi.fn() as unknown as Logger["debug"],
    warn: vi.fn() as unknown as Logger["warn"],
  };
}

function arbitraryRecord(directory: string) {
  return {
    directory,
    payload: {
      type: "session.status",
      properties: { sessionID: "unrelated", status: { type: "idle" } },
    },
  };
}

function pluginErrorRecord(directory: string) {
  return {
    directory,
    payload: {
      type: "session.error",
      properties: {
        error: {
          name: "UnknownError",
          data: { message: "Failed to load plugin file:///paseo-plugin.mjs" },
        },
      },
    },
  };
}

async function createSseUpstream() {
  const responses: ServerResponse[] = [];
  const requests: Array<{ url: string | undefined }> = [];
  let failuresRemaining = 0;
  let stallsRemaining = 0;
  const server = createServer((request, response) => {
    requests.push({ url: request.url });
    if (stallsRemaining > 0) {
      stallsRemaining -= 1;
      responses.push(response);
      return;
    }
    if (failuresRemaining > 0) {
      failuresRemaining -= 1;
      response.writeHead(503).end();
      return;
    }
    response.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      connection: "keep-alive",
    });
    response.flushHeaders();
    responses.push(response);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing test server address");
  return {
    url: `http://127.0.0.1:${address.port}`,
    requests,
    connected: async (count: number) => eventually(() => expect(responses).toHaveLength(count)),
    send(index: number, value: unknown) {
      responses[index]?.write(`data: ${JSON.stringify(value)}\n\n`);
    },
    end(index: number) {
      responses[index]?.end();
    },
    destroy(index: number) {
      responses[index]?.destroy(new Error("socket failed"));
    },
    failNext(count: number) {
      failuresRemaining = count;
    },
    stallNext(count: number) {
      stallsRemaining = count;
    },
    isOpen(index: number) {
      return responses[index]?.socket?.destroyed === false;
    },
    resume(index: number) {
      responses[index]?.writeHead(200, { "content-type": "text/event-stream" });
      responses[index]?.flushHeaders();
    },
    close: async () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}

async function promiseState(promise: Promise<unknown>): Promise<"pending" | "settled"> {
  return await Promise.race([
    promise.then(() => "settled" as const),
    new Promise<"pending">((resolve) => setImmediate(() => resolve("pending"))),
  ]);
}

async function eventually(assertion: () => void): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      assertion();
      return;
    } catch {
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
  }
  assertion();
}
