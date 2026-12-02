import { describe, expect, test } from "vitest";
import { createInProcessRelayKeeper, type RelayKeeperSocketLike } from "./index.js";

/**
 * Mirrors the relay data socket fake in `server/relay-transport.test.ts`: same events, same
 * send/close/terminate accounting, so these proofs hold for the socket the transport uses.
 */
class FakeKeeperSocket implements RelayKeeperSocketLike {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 3;

  readyState = FakeKeeperSocket.CONNECTING;
  bufferedAmount = 0;
  sent: Array<string | Uint8Array | ArrayBuffer> = [];
  closeCalls: Array<{ code?: number; reason?: string }> = [];
  terminateCalls = 0;
  private readonly listeners = new Map<string, Array<(...args: unknown[]) => void>>();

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

  send(data: string | Uint8Array | ArrayBuffer, callback?: (error?: Error) => void) {
    if (this.readyState !== FakeKeeperSocket.OPEN) {
      throw new Error(`WebSocket not open (readyState=${this.readyState})`);
    }
    this.sent.push(data);
    callback?.();
  }

  close(code?: number, reason?: string) {
    this.closeCalls.push({ code, reason });
    this.readyState = FakeKeeperSocket.CLOSED;
    this.emit("close", code ?? 1000, reason ?? "");
  }

  terminate() {
    this.terminateCalls += 1;
    this.readyState = FakeKeeperSocket.CLOSED;
    this.emit("close", 1006, "");
  }

  open() {
    this.readyState = FakeKeeperSocket.OPEN;
    this.emit("open");
  }

  message(data: unknown) {
    this.emit("message", data, false);
  }

  private off(event: string, listener: (...args: unknown[]) => void) {
    const handlers = this.listeners.get(event) ?? [];
    this.listeners.set(
      event,
      handlers.filter((handler) => handler !== listener),
    );
  }

  private emit(event: string, ...args: unknown[]) {
    for (const handler of (this.listeners.get(event) ?? []).slice()) handler(...args);
  }
}

function openKeeper() {
  const socket = new FakeKeeperSocket();
  const keeper = createInProcessRelayKeeper({ connectionId: "conn_1", socket });
  socket.open();
  return { socket, keeper };
}

describe("in-process relay keeper", () => {
  test("hands frames to the consumer in arrival order", () => {
    const { socket, keeper } = openKeeper();
    const received: string[] = [];
    keeper.socket.on("message", (data) => received.push(String(data)));

    socket.message("first");
    socket.message("second");
    socket.message("third");

    expect(received).toEqual(["first", "second", "third"]);
    expect(keeper.pendingFrameCount()).toBe(0);
  });

  test("a frame received during a hand-off is delivered after it, never inside it", () => {
    const { socket, keeper } = openKeeper();
    const events: string[] = [];
    keeper.socket.on("message", (data) => {
      events.push(`start:${String(data)}`);
      if (data === "a") {
        socket.message("b");
        socket.message("c");
      }
      events.push(`end:${String(data)}`);
    });

    socket.message("a");

    expect(events).toEqual(["start:a", "end:a", "start:b", "end:b", "start:c", "end:c"]);
    expect(keeper.pendingFrameCount()).toBe(0);
  });

  test("a frame that arrives before the consumer attaches is not lost", () => {
    const socket = new FakeKeeperSocket();
    const keeper = createInProcessRelayKeeper({ connectionId: "conn_1", socket });
    socket.open();
    socket.message("early");

    const received: string[] = [];
    keeper.socket.on("message", (data) => received.push(String(data)));

    expect(received).toEqual(["early"]);
    expect(keeper.pendingFrameCount()).toBe(0);
  });

  test("reports the transport buffer and sends outbound frames without keeper queuing", () => {
    const { socket, keeper } = openKeeper();
    socket.bufferedAmount = 4096;

    expect(keeper.bufferedAmount()).toBe(4096);
    keeper.socket.send("frame");
    expect(socket.sent).toEqual(["frame"]);
    expect(keeper.pendingFrameCount()).toBe(0);
    expect(keeper.socket.bufferedAmount).toBe(4096);
  });

  test("close is idempotent, forwards to the transport once and stops delivery", () => {
    const { socket, keeper } = openKeeper();
    const received: string[] = [];
    keeper.socket.on("message", (data) => received.push(String(data)));

    keeper.close(1001, "Client disconnected");
    keeper.close(1001, "Client disconnected");
    socket.message("late");

    expect(socket.closeCalls).toEqual([{ code: 1001, reason: "Client disconnected" }]);
    expect(received).toEqual([]);
    expect(keeper.closed).toBe(true);
    expect(keeper.pendingFrameCount()).toBe(0);
  });

  test("terminate closes once and a later close does not reach the transport", () => {
    const { socket, keeper } = openKeeper();

    keeper.terminate();
    keeper.close(1001, "Client disconnected");

    expect(socket.terminateCalls).toBe(1);
    expect(socket.closeCalls).toEqual([]);
  });

  test("a transport-side close marks the keeper closed and delivers the close event", () => {
    const { socket, keeper } = openKeeper();
    const closes: unknown[][] = [];
    keeper.socket.on("close", (...args) => closes.push(args));

    socket.close(1006, "peer gone");

    expect(keeper.closed).toBe(true);
    expect(closes).toEqual([[1006, "peer gone"]]);
  });
});
