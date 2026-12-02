import { afterEach, expect, test, vi } from "vitest";
import { validateWSOutboundMessage as validateOriginal } from "@getpaseo/protocol/validation/ws-outbound";
import type { DaemonClient, DaemonClientConfig, DaemonTransport } from "./daemon-client.js";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

const clients: DaemonClient[] = [];
const releaseLoads: Array<() => void> = [];

afterEach(async () => {
  await Promise.all(clients.splice(0).map((client) => client.close()));
  for (const release of releaseLoads.splice(0)) release();
  await vi.dynamicImportSettled();
  vi.doUnmock("@getpaseo/protocol/validation/ws-outbound");
  vi.useRealTimers();
});

function peer() {
  const opens = new Set<() => void>();
  const messages = new Set<(data: unknown, binary: boolean) => void>();
  const closes = new Set<(event?: unknown) => void>();
  const sent: string[] = [];
  const transport: DaemonTransport = {
    send: (data) => {
      if (typeof data === "string") sent.push(data);
    },
    close: vi.fn(),
    onOpen: (handler) => {
      opens.add(handler);
      return () => {
        opens.delete(handler);
      };
    },
    onMessage: (handler) => {
      messages.add(handler);
      return () => {
        messages.delete(handler);
      };
    },
    onClose: (handler) => {
      closes.add(handler);
      return () => {
        closes.delete(handler);
      };
    },
    onError: () => () => {},
  };
  const message = (data: unknown) => {
    for (const handler of messages) handler(JSON.stringify(data), false);
  };
  return {
    transport,
    sent,
    opens,
    messages,
    open: () => {
      for (const handler of opens) handler();
    },
    serverInfo: () =>
      message({
        type: "session",
        message: {
          type: "status",
          payload: {
            status: "server_info",
            serverId: "srv_validator_load",
            hostname: null,
            version: null,
          },
        },
      }),
    message,
    closeFromServer: () => {
      for (const handler of closes) handler({ code: 1006 });
    },
  };
}

async function coldClient() {
  vi.resetModules();
  const pendingModule = deferred<{ validateWSOutboundMessage: typeof validateOriginal }>();
  const importStarted = deferred<void>();
  const validate = vi.fn(validateOriginal);
  const validatorModule = { validateWSOutboundMessage: validate };
  const release = () => pendingModule.resolve(validatorModule);
  releaseLoads.push(release);
  const load = vi.fn(() => {
    importStarted.resolve(undefined);
    return pendingModule.promise;
  });
  vi.doMock("@getpaseo/protocol/validation/ws-outbound", load);
  const importing = import("./daemon-client.js");
  const first = await Promise.race([
    importing.then((sdk) => ({ kind: "sdk" as const, sdk })),
    importStarted.promise.then(() => ({ kind: "eager" as const })),
  ]);
  if (first.kind === "eager") {
    // Immutable eager code must fail an assertion, not hang behind our mock gate.
    release();
    await importing;
    expect(load, "SDK import eagerly requested the validator chunk").not.toHaveBeenCalled();
    throw new Error("Unreachable eager-import assertion");
  }
  expect(load).not.toHaveBeenCalled();
  const remote = peer();
  const factory = vi.fn(() => remote.transport);
  const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  return {
    remote,
    factory,
    logger,
    load,
    validate,
    validatorModule,
    release,
    reject: pendingModule.reject,
    create: (options: Partial<DaemonClientConfig> = {}) => {
      const client = new first.sdk.DaemonClient({
        url: "ws://validator-fixture",
        clientId: "validator-fixture",
        logger,
        reconnect: { enabled: false },
        transportFactory: factory,
        ...options,
      });
      clients.push(client);
      return client;
    },
  };
}

function outcome(client: DaemonClient) {
  return client.connect().then(
    () => ({ ok: true as const }),
    (error: unknown) => ({ ok: false as const, error }),
  );
}

test("cold SDK import is lazy; concurrent connects share loading before transport, callbacks or hello", async () => {
  const f = await coldClient();
  const client = f.create();
  const first = outcome(client);
  const second = outcome(client);
  expect(client.getConnectionState().status).toBe("connecting");
  expect(f.factory).not.toHaveBeenCalled();
  expect(f.remote.opens.size).toBe(0);
  expect(f.remote.messages.size).toBe(0);
  expect(f.remote.sent).toEqual([]);
  await vi.waitFor(() => expect(f.load).toHaveBeenCalledTimes(1));
  f.release();
  await vi.dynamicImportSettled();
  expect(f.factory).toHaveBeenCalledTimes(1);
  f.remote.open();
  expect(JSON.parse(f.remote.sent[0]!).type).toBe("hello");
  // An old host without additive feature metadata still completes its handshake.
  f.remote.serverInfo();
  expect(await first).toEqual({ ok: true });
  expect(await second).toEqual({ ok: true });
  expect(f.validate).toHaveBeenCalledTimes(1);
});

test("validator loading and handshake consume the same connect timeout without restarting it", async () => {
  const f = await coldClient();
  vi.useFakeTimers();
  const client = f.create({ connectTimeoutMs: 100 });
  const connected = outcome(client);
  await vi.advanceTimersByTimeAsync(80);
  expect(f.factory).not.toHaveBeenCalled();
  f.release();
  await vi.dynamicImportSettled();
  expect(f.factory).toHaveBeenCalledTimes(1);
  f.remote.open();
  await vi.advanceTimersByTimeAsync(19);
  expect(client.getConnectionState().status).toBe("connecting");
  await vi.advanceTimersByTimeAsync(1);
  const result = await connected;
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error).toEqual(new Error("Connection timed out"));
  expect(f.remote.transport.close).toHaveBeenCalledWith(1001, "Connection timed out");
});

test("closing one client does not cancel the shared module load owned by another client", async () => {
  const f = await coldClient();
  const closedClient = f.create();
  const liveClient = f.create();
  const closed = outcome(closedClient);
  const connected = outcome(liveClient);
  await closedClient.close();
  expect((await closed).ok).toBe(false);
  expect(f.factory).not.toHaveBeenCalled();
  f.release();
  await vi.dynamicImportSettled();
  expect(f.load).toHaveBeenCalledTimes(1);
  expect(f.factory).toHaveBeenCalledTimes(1);
  f.remote.open();
  f.remote.serverInfo();
  expect(await connected).toEqual({ ok: true });
  expect(closedClient.getConnectionState().status).toBe("disposed");
});

test("a timed-out cold load cannot later create a transport or accept messages", async () => {
  const f = await coldClient();
  vi.useFakeTimers();
  const client = f.create({ connectTimeoutMs: 100 });
  const connected = outcome(client);
  await vi.advanceTimersByTimeAsync(100);
  const result = await connected;
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error).toEqual(new Error("Connection timed out"));
  f.release();
  await vi.dynamicImportSettled();
  expect(f.factory).not.toHaveBeenCalled();
  expect(f.remote.sent).toEqual([]);
  expect(client.getConnectionState().status).toBe("disconnected");
});

test("close settles a pending cold connect and makes late load completion inert", async () => {
  const f = await coldClient();
  const client = f.create();
  const connected = outcome(client);
  await client.close();
  const result = await connected;
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error).toEqual(new Error("Daemon client closed"));
  f.release();
  await vi.dynamicImportSettled();
  client.ensureConnected();
  expect(f.factory).not.toHaveBeenCalled();
  expect(f.remote.messages.size).toBe(0);
  expect(client.getConnectionState().status).toBe("disposed");
});

test("foreground expiry supersedes an in-flight load without reviving the old attempt", async () => {
  const f = await coldClient();
  vi.useFakeTimers();
  const client = f.create({
    connectTimeoutMs: 100,
    reconnect: { enabled: true, baseDelayMs: 1_000 },
  });
  const connected = outcome(client);
  vi.setSystemTime(Date.now() + 150);
  client.ensureConnected({ verify: true });
  expect(f.factory).not.toHaveBeenCalled();
  f.release();
  await vi.dynamicImportSettled();
  expect(f.factory).toHaveBeenCalledTimes(1);
  expect(f.load).toHaveBeenCalledTimes(1);
  f.remote.open();
  f.remote.serverInfo();
  expect(await connected).toEqual({ ok: true });
  await vi.advanceTimersByTimeAsync(2_000);
  expect(f.factory).toHaveBeenCalledTimes(1);
  expect(client.getConnectionState()).toEqual({ status: "connected" });
});

test("a failed validator import fails closed and explicit retry can load the same validation entry", async () => {
  const f = await coldClient();
  const client = f.create();
  const connected = outcome(client);
  await vi.waitFor(() => expect(f.load).toHaveBeenCalledTimes(1));
  const chunkError = new Error("fixture validator chunk unavailable");
  expect(f.load.mock.results).toHaveLength(1);
  const loadResult = f.load.mock.results[0];
  expect(loadResult?.type).toBe("return");
  if (!loadResult || loadResult.type !== "return") {
    throw new Error("The validator factory did not return its gated import promise");
  }
  expect(loadResult.value).toBeInstanceOf(Promise);
  // Observe the actual factory promise before rejection, not Vitest's transported error.
  const originalChunkRejected = expect(loadResult.value).rejects.toBe(chunkError);
  f.reject(chunkError);
  await originalChunkRejected;
  await vi.dynamicImportSettled();
  const result = await connected;
  expect(result.ok).toBe(false);
  if (!result.ok) {
    expect(result.error).toBeInstanceOf(Error);
    if (result.error instanceof Error) {
      expect(result.error.message).toBe(
        "[vitest] There was an error when mocking a module. " +
          'If you are using "vi.mock" factory, make sure there are no top level variables inside, since this call is hoisted to top of the file. ' +
          "Read more: https://vitest.dev/api/vi.html#vi-mock",
      );
    }
  }
  expect(chunkError.message).toBe("fixture validator chunk unavailable");
  expect(client.getConnectionState().status).toBe("disconnected");
  expect(f.factory).not.toHaveBeenCalled();
  expect(f.remote.opens.size).toBe(0);
  expect(f.remote.messages.size).toBe(0);
  expect(f.remote.sent).toEqual([]);
  const retryLoad = vi.fn(() => f.validatorModule);
  vi.doMock("@getpaseo/protocol/validation/ws-outbound", retryLoad);
  const retried = outcome(client);
  await vi.dynamicImportSettled();
  expect(retryLoad).toHaveBeenCalledTimes(1);
  expect(f.factory).toHaveBeenCalledTimes(1);
  f.remote.open();
  f.remote.serverInfo();
  expect(await retried).toEqual({ ok: true });
  expect(f.validate).toHaveBeenCalledTimes(1);
});

test("warm reconnect remains synchronous at the transport boundary and reuses the ready validator", async () => {
  const f = await coldClient();
  const client = f.create();
  const connected = outcome(client);
  f.release();
  await vi.dynamicImportSettled();
  f.remote.open();
  f.remote.serverInfo();
  expect(await connected).toEqual({ ok: true });
  f.remote.closeFromServer();
  const reconnected = outcome(client);
  expect(f.factory).toHaveBeenCalledTimes(2);
  expect(f.load).toHaveBeenCalledTimes(1);
  f.remote.open();
  f.remote.serverInfo();
  expect(await reconnected).toEqual({ ok: true });
  expect(f.validate).toHaveBeenCalledTimes(2);
});

test("the first frame is synchronously checked by the original validator before connection acceptance", async () => {
  const f = await coldClient();
  const client = f.create();
  const connected = outcome(client);
  f.release();
  await vi.dynamicImportSettled();
  f.remote.open();
  const malformed = { type: "not-a-protocol-envelope" };
  f.remote.message(malformed);
  expect(f.validate).toHaveBeenLastCalledWith(malformed);
  expect(f.logger.warn).toHaveBeenCalledWith(
    expect.objectContaining({ msgType: "not-a-protocol-envelope" }),
    "Message validation failed",
  );
  expect(client.getConnectionState().status).toBe("connecting");
  f.remote.serverInfo();
  expect(await connected).toEqual({ ok: true });
});

test("a superseded asynchronous credential result cannot overwrite the current attempt after chunk loading", async () => {
  const f = await coldClient();
  const oldCredential = deferred<string>();
  const localCredential = vi
    .fn()
    .mockImplementationOnce(() => oldCredential.promise)
    .mockReturnValue("new-fixture-credential");
  const client = f.create({ localCredential });
  const connected = outcome(client);
  client.ensureConnected();
  expect(localCredential).toHaveBeenCalledTimes(2);
  f.release();
  await vi.dynamicImportSettled();
  expect(f.factory).toHaveBeenCalledTimes(1);
  oldCredential.resolve("obsolete-fixture-credential");
  await oldCredential.promise;
  await Promise.resolve();
  expect(f.factory).toHaveBeenCalledTimes(1);
  f.remote.open();
  expect(JSON.parse(f.remote.sent[0]!).auth).toEqual({
    kind: "localCredential",
    token: "new-fixture-credential",
  });
  f.remote.serverInfo();
  expect(await connected).toEqual({ ok: true });
});

test("idle close refuses ensureConnected and explicit connect while subscription cleanup is pending", async () => {
  const f = await coldClient();
  const { ConnectionSubscriptions } = await import("./connection/index.js");
  const originalClose = ConnectionSubscriptions.prototype.close;
  const cleanupEntered = deferred<void>();
  const cleanupReleased = deferred<void>();
  const cleanup = vi
    .spyOn(ConnectionSubscriptions.prototype, "close")
    .mockImplementationOnce(async function (this: InstanceType<typeof ConnectionSubscriptions>) {
      cleanupEntered.resolve(undefined);
      await cleanupReleased.promise;
      await originalClose.call(this);
    });
  vi.useFakeTimers();
  const client = f.create();
  expect(client.getConnectionState().status).toBe("idle");
  const closing = client.close();
  try {
    await cleanupEntered.promise;
    // Exercise both public entry points inside the actual close() await window.
    client.ensureConnected();
    const explicit = outcome(client);
    cleanupReleased.resolve(undefined);
    await closing;
    f.release();
    await vi.dynamicImportSettled();
    // The immutable360 counterfactual must fail THIS race call-count assertion.
    expect(f.factory, "close must permanently refuse transport admission").not.toHaveBeenCalled();
    expect(f.load).not.toHaveBeenCalled();
    expect(f.remote.opens.size).toBe(0);
    expect(f.remote.messages.size).toBe(0);
    expect(f.remote.sent).toEqual([]);
    expect((await explicit).ok).toBe(false);
    expect(client.getConnectionState().status).toBe("disposed");
    await vi.advanceTimersByTimeAsync(20_000);
    expect(vi.getTimerCount()).toBe(0);
    expect(f.factory).not.toHaveBeenCalled();
  } finally {
    cleanupReleased.resolve(undefined);
    await closing;
    cleanup.mockRestore();
    f.release();
    await vi.dynamicImportSettled();
    // Teardown only: timer absence above is the regression assertion.
    vi.clearAllTimers();
  }
});
