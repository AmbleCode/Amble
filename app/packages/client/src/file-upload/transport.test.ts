import { afterEach, expect, test, vi } from "vitest";
import { createWebSocketTransportFactory } from "../daemon-client-websocket-transport.js";

afterEach(() => vi.useRealTimers());

test("file sends wait for socket backpressure while leaving the synchronous control path available", async () => {
  vi.useFakeTimers();
  const socket = { readyState: 1, bufferedAmount: 1024 * 1024, send: vi.fn(), close: vi.fn() };
  const transport = createWebSocketTransportFactory(() => socket)({ url: "ws://local" });
  const sending = transport.sendAsync!(new Uint8Array([1]));
  transport.send("ping");
  expect(socket.send).toHaveBeenCalledExactlyOnceWith("ping");
  socket.bufferedAmount = 0;
  await vi.advanceTimersByTimeAsync(10);
  await sending;
  expect(socket.send).toHaveBeenLastCalledWith(new Uint8Array([1]));
});

test("a closed socket retires a blocked file send", async () => {
  vi.useFakeTimers();
  const socket = { readyState: 1, bufferedAmount: 1024 * 1024, send: vi.fn(), close: vi.fn() };
  const transport = createWebSocketTransportFactory(() => socket)({ url: "ws://local" });
  const sending = transport.sendAsync!(new Uint8Array([1]));
  const denied = expect(sending).rejects.toThrow("FILE_UPLOAD_STALLED");
  socket.readyState = 3;
  await vi.advanceTimersByTimeAsync(10);
  await denied;
  expect(socket.send).not.toHaveBeenCalled();
});
