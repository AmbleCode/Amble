import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import type { TransportWebSocket } from "../../../daemon/local-transport.js";
import { managerPeerTransport } from "./transport.js";

describe("Main Manager peer SDK socket adapter", () => {
  it("forwards text/binary and unsubscribes SDK listeners without renderer events", () => {
    const events = new EventEmitter();
    const send = vi.fn((_data, callback) => callback());
    const close = vi.fn(() => events.emit("close", 1000, "done"));
    const socket = {
      readyState: 0,
      once: events.once.bind(events),
      on: events.on.bind(events),
      send,
      close,
      terminate: close,
    } as TransportWebSocket;
    const transport = managerPeerTransport(socket);
    const message = vi.fn();
    const open = vi.fn();
    const closed = vi.fn();
    const error = vi.fn();
    const unsubscribe = transport.onMessage(message);
    transport.onOpen(open);
    transport.onClose(closed);
    transport.onError(error);
    events.emit("open");
    events.emit("message", Buffer.from("native response"), false);
    events.emit("message", Buffer.from([1, 2]), true);
    expect(open).toHaveBeenCalledOnce();
    expect(message.mock.calls[0]).toEqual(["native response", false]);
    expect(new Uint8Array(message.mock.calls[1]![0])).toEqual(Uint8Array.from([1, 2]));
    transport.send("native request");
    transport.send(Uint8Array.from([3, 4]));
    expect(send.mock.calls[0]?.[0]).toBe("native request");
    expect(send.mock.calls[1]?.[0]).toEqual(Buffer.from([3, 4]));
    unsubscribe();
    events.emit("message", Buffer.from("ignored"), false);
    expect(message).toHaveBeenCalledTimes(2);
    transport.close();
    expect(close).toHaveBeenCalledOnce();
    expect(closed).toHaveBeenCalledWith({ code: 1000, reason: "done" });
    events.emit("error", new Error("late"));
    expect(error).not.toHaveBeenCalled();
  });

  it("preserves send failures through the SDK error port", () => {
    const events = new EventEmitter();
    const failure = new Error("closed");
    const socket = {
      readyState: 1,
      once: events.once.bind(events),
      on: events.on.bind(events),
      send: (_data, callback) => callback(failure),
      close: vi.fn(),
      terminate: vi.fn(),
    } as TransportWebSocket;
    const transport = managerPeerTransport(socket);
    const error = vi.fn();
    transport.onError(error);
    transport.send("bounded request");
    expect(error).toHaveBeenCalledWith(failure);
  });
});
