// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import pino from "pino";
import { startRelayTransport } from "./relay-transport";

function createMockLogger() {
  const messages: { level: "debug" | "info" | "warn" | "error"; args: unknown[] }[] = [];
  const logger = {
    messages,
    child: () => logger,
    debug: (...args: unknown[]) => messages.push({ level: "debug", args }),
    info: (...args: unknown[]) => messages.push({ level: "info", args }),
    warn: (...args: unknown[]) => messages.push({ level: "warn", args }),
    error: (...args: unknown[]) => messages.push({ level: "error", args }),
  };
  return logger;
}

type TestLogger = ReturnType<typeof createMockLogger>;

function hasLogMessage(logger: TestLogger, level: "info" | "warn", message: string): boolean {
  return logger.messages.some((entry) => {
    return entry.level === level && entry.args.some((arg) => arg === message);
  });
}

class FakeRelayWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 3;

  readyState = FakeRelayWebSocket.CONNECTING;
  sent: Array<string | Uint8Array | ArrayBuffer> = [];
  terminateCalls = 0;
  pingCalls = 0;
  deferSendCompletion = false;
  onSend: ((data: string | Uint8Array | ArrayBuffer) => void) | null = null;
  private readonly listeners = new Map<string, Array<(...args: unknown[]) => void>>();
  private readonly pendingSendCallbacks: Array<(error?: Error) => void> = [];

  constructor(readonly url: string) {}

  on(event: string, listener: (...args: unknown[]) => void) {
    const handlers = this.listeners.get(event) ?? [];
    handlers.push(listener);
    this.listeners.set(event, handlers);
  }

  once(event: string, listener: (...args: unknown[]) => void) {
    const wrapped = (...args: unknown[]) => {
      this.off(event, wrapped);
      listener(...args);
    };
    this.on(event, wrapped);
  }

  close(code?: number, reason?: string) {
    this.readyState = FakeRelayWebSocket.CLOSED;
    this.emit("close", code ?? 1000, reason ?? "");
  }

  terminate() {
    this.terminateCalls += 1;
    this.readyState = FakeRelayWebSocket.CLOSED;
    this.emit("close", 1006, "");
  }

  send(data: string | Uint8Array | ArrayBuffer, callback?: (error?: Error) => void) {
    if (this.readyState !== FakeRelayWebSocket.OPEN) {
      throw new Error(`WebSocket not open (readyState=${this.readyState})`);
    }
    this.sent.push(data);
    this.onSend?.(data);
    if (!callback) return;
    if (this.deferSendCompletion) {
      this.pendingSendCallbacks.push(callback);
      return;
    }
    callback();
  }

  completeNextSend() {
    this.pendingSendCallbacks.shift()?.();
  }

  ping() {
    if (this.readyState !== FakeRelayWebSocket.OPEN) {
      throw new Error(`WebSocket not open (readyState=${this.readyState})`);
    }
    this.pingCalls += 1;
  }

  open() {
    this.readyState = FakeRelayWebSocket.OPEN;
    this.emit("open");
  }

  message(data: unknown, isBinary = data instanceof ArrayBuffer || ArrayBuffer.isView(data)) {
    this.emit("message", data, isBinary);
  }

  pong() {
    this.emit("pong");
  }

  private off(event: string, listener: (...args: unknown[]) => void) {
    const handlers = this.listeners.get(event) ?? [];
    this.listeners.set(
      event,
      handlers.filter((handler) => handler !== listener),
    );
  }

  private emit(event: string, ...args: unknown[]) {
    const handlers = this.listeners.get(event) ?? [];
    for (const handler of handlers.slice()) {
      handler(...args);
    }
  }
}

function createFakeWebSockets() {
  const sockets: FakeRelayWebSocket[] = [];
  return {
    sockets,
    createWebSocket(url: string) {
      const socket = new FakeRelayWebSocket(url);
      sockets.push(socket);
      return socket;
    },
  };
}

describe("relay-transport control lifecycle", () => {
  const controllers: Array<{ stop: () => Promise<void> }> = [];
  let relay: ReturnType<typeof createFakeWebSockets>;

  beforeEach(() => {
    relay = createFakeWebSockets();
  });

  afterEach(async () => {
    await Promise.all(controllers.map((controller) => controller.stop()));
    controllers.length = 0;
    vi.useRealTimers();
  });

  test("logs relay_control_connected only after first valid control message", () => {
    const logger = createMockLogger();
    const controller = startRelayTransport({
      logger: logger as unknown as pino.Logger,
      attachSocket: async () => {},
      relayEndpoint: "relay.paseo.sh:443",
      relayUseTls: true,
      serverId: "srv_test",
      createWebSocket: relay.createWebSocket,
    });
    controllers.push(controller);

    const control = relay.sockets[0];
    expect(control).toBeDefined();

    control.open();
    expect(hasLogMessage(logger, "info", "relay_control_connected")).toBe(false);
    expect(control.pingCalls).toBeGreaterThan(0);

    control.message(JSON.stringify({ type: "sync", connectionIds: [] }));
    expect(hasLogMessage(logger, "info", "relay_control_connected")).toBe(true);
  });

  test("terminates and reconnects when control socket opens but never becomes ready", () => {
    vi.useFakeTimers();
    const logger = createMockLogger();
    const controller = startRelayTransport({
      logger: logger as unknown as pino.Logger,
      attachSocket: async () => {},
      relayEndpoint: "relay.paseo.sh:443",
      relayUseTls: true,
      serverId: "srv_test",
      createWebSocket: relay.createWebSocket,
    });
    controllers.push(controller);

    const firstControl = relay.sockets[0];
    firstControl.open();

    vi.advanceTimersByTime(8_000);
    expect(hasLogMessage(logger, "warn", "relay_control_ready_timeout_terminating")).toBe(true);
    expect(firstControl.terminateCalls).toBe(1);

    vi.advanceTimersByTime(1_000);
    expect(relay.sockets.length).toBeGreaterThanOrEqual(2);
  });

  test("backs off exponentially with a cap after HTTP 429 and resets on ready", () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.5); // jitter multiplier 1.0
    const logger = createMockLogger();
    const controller = startRelayTransport({
      logger: logger as unknown as pino.Logger,
      attachSocket: async () => {},
      relayEndpoint: "relay.paseo.sh:443",
      relayUseTls: true,
      serverId: "srv_test",
      createWebSocket: relay.createWebSocket,
    });
    controllers.push(controller);

    const reject429 = (socket: FakeRelayWebSocket) => {
      (socket as unknown as { emit(e: string, ...a: unknown[]): void }).emit(
        "error",
        new Error("Unexpected server response: 429"),
      );
      socket.close(1006, "");
    };

    reject429(relay.sockets[0]);
    vi.advanceTimersByTime(59_000);
    expect(relay.sockets.length).toBe(1);
    vi.advanceTimersByTime(1_000);
    expect(relay.sockets.length).toBe(2);

    reject429(relay.sockets[1]);
    vi.advanceTimersByTime(119_000);
    expect(relay.sockets.length).toBe(2);
    vi.advanceTimersByTime(1_000);
    expect(relay.sockets.length).toBe(3);

    // A non-429 failure keeps the existing short backoff once the window is spent.
    relay.sockets[2].close(1006, "");
    vi.advanceTimersByTime(3_000);
    expect(relay.sockets.length).toBe(4);

    vi.restoreAllMocks();
  });

  describe("relay waking (HTTP 502/503/504 while the relay machine starts)", () => {
    const refuse = (socket: FakeRelayWebSocket, message: string) => {
      (socket as unknown as { emit(e: string, ...a: unknown[]): void }).emit(
        "error",
        new Error(message),
      );
      socket.close(1006, "");
    };

    const startTransport = (logger = createMockLogger()) => {
      const controller = startRelayTransport({
        logger: logger as unknown as pino.Logger,
        attachSocket: async () => {},
        relayEndpoint: "relay.paseo.sh:443",
        relayUseTls: true,
        serverId: "srv_test",
        createWebSocket: relay.createWebSocket,
      });
      controllers.push(controller);
    };

    test("retries the control socket within 3s per attempt instead of escalating", () => {
      vi.useFakeTimers();
      vi.spyOn(Math, "random").mockReturnValue(1); // ceiling of the jitter range
      startTransport();

      for (let attempt = 1; attempt <= 6; attempt += 1) {
        refuse(relay.sockets[attempt - 1], "Unexpected server response: 503");
        vi.advanceTimersByTime(3_000);
        expect(relay.sockets.length).toBe(attempt + 1);
      }
      vi.restoreAllMocks();
    });

    test("treats 502, 504 and a connection reset the same way", () => {
      vi.useFakeTimers();
      vi.spyOn(Math, "random").mockReturnValue(0);
      startTransport();

      refuse(relay.sockets[0], "Unexpected server response: 502");
      vi.advanceTimersByTime(1_000);
      expect(relay.sockets.length).toBe(2);
      refuse(relay.sockets[1], "Unexpected server response: 504");
      vi.advanceTimersByTime(1_000);
      expect(relay.sockets.length).toBe(3);
      refuse(relay.sockets[2], "read ECONNRESET");
      vi.advanceTimersByTime(1_000);
      expect(relay.sockets.length).toBe(4);
      vi.restoreAllMocks();
    });

    test("falls back to the normal backoff after 90s and resets when the relay is ready", () => {
      vi.useFakeTimers();
      vi.spyOn(Math, "random").mockReturnValue(1);
      startTransport();

      let attempt = 0;
      for (let elapsed = 0; elapsed < 90_000; elapsed += 3_000) {
        refuse(relay.sockets[attempt], "Unexpected server response: 503");
        vi.advanceTimersByTime(3_000);
        attempt += 1;
      }
      expect(relay.sockets.length).toBe(attempt + 1);

      // Past the window a 503 is an ordinary failure: the backoff grows 1s per attempt.
      refuse(relay.sockets[attempt], "Unexpected server response: 503");
      vi.advanceTimersByTime(1_000);
      expect(relay.sockets.length).toBe(attempt + 2);
      refuse(relay.sockets[attempt + 1], "Unexpected server response: 503");
      vi.advanceTimersByTime(1_000);
      expect(relay.sockets.length).toBe(attempt + 2);
      vi.advanceTimersByTime(1_000);
      expect(relay.sockets.length).toBe(attempt + 3);

      // A ready control socket clears the waking state.
      const control = relay.sockets[attempt + 2];
      control.open();
      control.message(JSON.stringify({ type: "sync", connectionIds: [] }));
      control.close(1006, "");
      vi.advanceTimersByTime(1_000);
      expect(relay.sockets.length).toBe(attempt + 4);
      vi.restoreAllMocks();
    });

    test("retries a data socket refused with 503 while the connection is still wanted", () => {
      vi.useFakeTimers();
      vi.spyOn(Math, "random").mockReturnValue(1);
      startTransport();

      const control = relay.sockets[0];
      control.open();
      control.message(JSON.stringify({ type: "sync", connectionIds: ["conn_a"] }));
      expect(relay.sockets.length).toBe(2);

      refuse(relay.sockets[1], "Unexpected server response: 503");
      vi.advanceTimersByTime(3_000);
      expect(relay.sockets.length).toBe(3);
      expect(relay.sockets[2].url).toContain("conn_a");

      // The client went away while the relay was waking: no more retries.
      refuse(relay.sockets[2], "Unexpected server response: 503");
      control.message(JSON.stringify({ type: "disconnected", connectionId: "conn_a" }));
      vi.advanceTimersByTime(10_000);
      expect(relay.sockets.length).toBe(3);
      vi.restoreAllMocks();
    });
  });

  test("terminates stale control sockets in under one minute", () => {
    vi.useFakeTimers();
    const logger = createMockLogger();
    const controller = startRelayTransport({
      logger: logger as unknown as pino.Logger,
      attachSocket: async () => {},
      relayEndpoint: "relay.paseo.sh:443",
      relayUseTls: true,
      serverId: "srv_test",
      createWebSocket: relay.createWebSocket,
    });
    controllers.push(controller);

    const control = relay.sockets[0];
    control.open();
    control.message(JSON.stringify({ type: "sync", connectionIds: [] }));
    logger.messages.length = 0;

    vi.advanceTimersByTime(40_000);
    expect(hasLogMessage(logger, "warn", "relay_control_stale_terminating")).toBe(true);
    expect(control.terminateCalls).toBe(1);
  });

  test("passes stable relay external session metadata when attaching data socket", async () => {
    const logger = createMockLogger();
    const attachedSockets: unknown[] = [];
    const attachedMetadata: unknown[] = [];
    const attachSocket = async (socket: unknown, metadata: unknown) => {
      attachedSockets.push(socket);
      attachedMetadata.push(metadata);
    };
    const controller = startRelayTransport({
      logger: logger as unknown as pino.Logger,
      attachSocket,
      relayEndpoint: "relay.paseo.sh:443",
      relayUseTls: true,
      serverId: "srv_test",
      createWebSocket: relay.createWebSocket,
    });
    controllers.push(controller);

    const control = relay.sockets[0];
    control.open();
    control.message(JSON.stringify({ type: "sync", connectionIds: [] }));
    control.message(JSON.stringify({ type: "connected", connectionId: "clt_test" }));

    const dataSocket = relay.sockets[1];
    expect(dataSocket).toBeDefined();
    dataSocket.open();

    await Promise.resolve();

    expect(attachedSockets).toHaveLength(1);
    const attached = attachedSockets[0] as { readyState: number };
    // The attached handle is the keeper's socket, which forwards to the transport socket.
    expect(attached).not.toBe(dataSocket);
    expect(attached.readyState).toBe(dataSocket.readyState);
    expect(attachedMetadata).toEqual([
      {
        transport: "relay",
        externalSessionKey: "session:clt_test",
        relayConnectionId: "clt_test",
      },
    ]);
  });

  test("hands relayed data frames to the attached socket in arrival order and stops at teardown", async () => {
    const logger = createMockLogger();
    const attached: Array<{ on(event: string, listener: (...args: unknown[]) => void): void }> = [];
    const controller = startRelayTransport({
      logger: logger as unknown as pino.Logger,
      attachSocket: async (socket) => {
        attached.push(socket as unknown as (typeof attached)[number]);
      },
      relayEndpoint: "relay.paseo.sh:443",
      relayUseTls: true,
      serverId: "srv_test",
      createWebSocket: relay.createWebSocket,
    });
    controllers.push(controller);

    const control = relay.sockets[0];
    control.open();
    control.message(JSON.stringify({ type: "sync", connectionIds: [] }));
    control.message(JSON.stringify({ type: "connected", connectionId: "clt_order" }));
    const dataSocket = relay.sockets[1];
    dataSocket.open();
    await Promise.resolve();

    const received: string[] = [];
    attached[0].on("message", (data) => received.push(String(data)));
    dataSocket.message("first");
    dataSocket.message("second");
    dataSocket.message("third");
    expect(received).toEqual(["first", "second", "third"]);

    control.message(JSON.stringify({ type: "disconnected", connectionId: "clt_order" }));
    expect(dataSocket.readyState).toBe(FakeRelayWebSocket.CLOSED);
    dataSocket.message("after-teardown");
    expect(received).toEqual(["first", "second", "third"]);
  });

  test("uses relayUseTls for control and data socket URLs", () => {
    const logger = createMockLogger();
    const controller = startRelayTransport({
      logger: logger as unknown as pino.Logger,
      attachSocket: async () => {},
      relayEndpoint: "[::1]:443",
      relayUseTls: true,
      serverId: "srv_test",
      createWebSocket: relay.createWebSocket,
    });
    controllers.push(controller);

    const control = relay.sockets[0];
    control.open();
    control.message(JSON.stringify({ type: "sync", connectionIds: [] }));
    control.message(JSON.stringify({ type: "connected", connectionId: "clt_test" }));

    expect(relay.sockets[0]?.url).toMatch(/^wss:\/\/\[::1\]\/ws\?/);
    expect(relay.sockets[1]?.url).toMatch(/^wss:\/\/\[::1\]\/ws\?/);
  });

  test("never logs raw relay URLs on timeouts or disconnects", () => {
    vi.useFakeTimers();
    const logger = createMockLogger();
    const controller = startRelayTransport({
      logger: logger as unknown as pino.Logger,
      attachSocket: async () => {},
      relayEndpoint: "relay.paseo.sh:443",
      relayUseTls: true,
      serverId: "srv_secret_slot",
      createWebSocket: relay.createWebSocket,
    });
    controllers.push(controller);

    const firstControl = relay.sockets[0];
    firstControl.open();
    vi.advanceTimersByTime(8_000);

    vi.advanceTimersByTime(1_000);
    const secondControl = relay.sockets[1];
    secondControl.open();
    secondControl.message(JSON.stringify({ type: "sync", connectionIds: [] }));
    secondControl.message(JSON.stringify({ type: "connected", connectionId: "clt_test" }));
    const dataSocket = relay.sockets[2];
    dataSocket.open();
    dataSocket.close(1006, "dropped");

    vi.advanceTimersByTime(40_000);

    const serializedLogs = JSON.stringify(logger.messages);
    expect(serializedLogs).not.toContain("wss://");
    expect(serializedLogs).not.toContain("srv_secret_slot");
    expect(serializedLogs).not.toContain('"url"');
  });

  test("reports connecting, connected, reconnecting, and why a relay cannot be reached", () => {
    vi.useFakeTimers();
    const controller = startRelayTransport({
      logger: createMockLogger() as unknown as pino.Logger,
      attachSocket: async () => {},
      relayEndpoint: "relay.example.test:443",
      relayUseTls: true,
      serverId: "srv_test",
      createWebSocket: relay.createWebSocket,
    });
    controllers.push(controller);
    expect(controller.status()).toEqual({ state: "connecting", lastError: null });

    const first = relay.sockets[0];
    first.open();
    first.message(JSON.stringify({ type: "sync", connectionIds: [] }));
    expect(controller.status()).toEqual({ state: "connected", lastError: null });

    first.close(1012, "Restarting");
    expect(controller.status()).toEqual({
      state: "reconnecting",
      lastError: "Relay closed the connection: Restarting (1012)",
    });

    vi.advanceTimersByTime(1_000);
    relay.sockets[1].close(1006, "");
    expect(controller.status()).toEqual({
      state: "error",
      lastError: "Relay closed the connection (1006)",
    });
  });
});
