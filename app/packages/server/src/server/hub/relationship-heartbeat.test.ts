import type { EventEmitter } from "node:events";
import { afterEach, beforeEach, expect, test, vi, type Mock } from "vitest";
import { DirectHubRelationshipRemote, type HubSocketEvents } from "./relationship-remote.js";

const fixture = vi.hoisted(() => ({ sockets: [] as unknown[] }));

vi.mock("ws", async () => {
  const { EventEmitter } = await import("node:events");
  return {
    WebSocket: class extends EventEmitter {
      static OPEN = 1;
      readyState = 1;
      ping = vi.fn((_data: undefined, _mask: undefined, _callback: (error?: Error) => void) => {});
      terminate = vi.fn(() => {
        this.readyState = 3;
        this.emit("close", 1006);
      });
      close = () => {
        this.readyState = 3;
        this.emit("close", 1000);
      };
      constructor() {
        super();
        fixture.sockets.push(this);
      }
    },
  };
});

interface TestSocket extends EventEmitter {
  readyState: number;
  ping: Mock<(_data: undefined, _mask: undefined, callback: (error?: Error) => void) => void>;
  terminate: Mock<() => void>;
}

beforeEach(() => {
  fixture.sockets.length = 0;
  vi.useFakeTimers();
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

function connect() {
  const events = {
    connected: vi.fn<HubSocketEvents["connected"]>(),
    rejected: vi.fn<HubSocketEvents["rejected"]>(),
    closed: vi.fn<HubSocketEvents["closed"]>(),
    failed: vi.fn<HubSocketEvents["failed"]>(),
  };
  const connection = new DirectHubRelationshipRemote().openSocket(
    { daemonId: "daemon", credential: "credential", webSocketUrl: "ws://hub.test/socket" },
    events,
  );
  const socket = fixture.sockets[0] as TestSocket;
  return { connection, socket, events };
}

test("heartbeat starts on open, keeps the legacy protocol fallback, and stops on close", () => {
  const { socket, connection, events } = connect();
  expect(vi.getTimerCount()).toBe(0);
  socket.emit("open");
  expect(events.connected).toHaveBeenCalledWith(socket, "legacy");
  expect(vi.getTimerCount()).toBe(1);
  vi.advanceTimersByTime(10_000);
  expect(socket.ping).toHaveBeenCalledTimes(1);
  connection.close();
  expect(events.closed).toHaveBeenCalledExactlyOnceWith(1000);
  expect(vi.getTimerCount()).toBe(0);
  vi.advanceTimersByTime(60_000);
  expect(socket.ping).toHaveBeenCalledTimes(1);
  expect(events.failed).not.toHaveBeenCalled();
});

test("pong refreshes liveness and a timeout emits one failure even if close and error follow", () => {
  const { socket, events } = connect();
  socket.emit("upgrade", { headers: { "x-paseo-session-protocol": "1" } });
  socket.emit("open");
  expect(events.connected).toHaveBeenCalledWith(socket, "session-v1");
  vi.advanceTimersByTime(40_000);
  socket.emit("pong");
  vi.advanceTimersByTime(40_000);
  expect(events.failed).not.toHaveBeenCalled();
  vi.advanceTimersByTime(10_000);
  expect(events.failed).toHaveBeenCalledTimes(1);
  expect(events.failed.mock.calls[0]?.[0].message).toBe("Hub WebSocket heartbeat timed out");
  expect(socket.terminate).toHaveBeenCalledTimes(1);
  expect(events.closed).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
  socket.emit("error", new Error("late transport failure"));
  expect(events.failed).toHaveBeenCalledTimes(1);
});

test("a failed ping clears its timer and reports one failure", () => {
  const { socket, events } = connect();
  socket.emit("open");
  vi.advanceTimersByTime(10_000);
  const failure = new Error("ping failed");
  socket.ping.mock.calls[0]?.[2](failure);
  expect(events.failed).toHaveBeenCalledExactlyOnceWith(failure);
  expect(events.closed).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
  socket.emit("error", new Error("late error"));
  expect(events.failed).toHaveBeenCalledTimes(1);
  expect(socket.terminate).toHaveBeenCalledTimes(1);
});
