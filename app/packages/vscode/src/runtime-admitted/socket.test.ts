import { expect, test, vi } from "vitest";
import type { DaemonTransport } from "@getpaseo/client";
import { createAdmittedWebSocket } from "./index";

function fixture() {
  let open!: () => void;
  let message!: (data: unknown, binary: boolean) => void;
  let error!: (event?: unknown) => void;
  let close!: (event?: unknown) => void;
  const unsubscribed = vi.fn();
  const transport: DaemonTransport = {
    send: vi.fn(),
    close: vi.fn(),
    onOpen(handler) {
      open = handler;
      return unsubscribed;
    },
    onMessage(handler) {
      message = handler;
      return unsubscribed;
    },
    onError(handler) {
      error = handler;
      return unsubscribed;
    },
    onClose(handler) {
      close = handler;
      return unsubscribed;
    },
  };
  return {
    transport,
    open: () => open(),
    message: () => message("frame", false),
    error: () => error(),
    close: () => close(),
    unsubscribed,
  };
}

test("admitted socket cannot deliver before open or after revocation and releases every listener", () => {
  const f = fixture();
  const socket = createAdmittedWebSocket(f.transport);
  const received = vi.fn();
  const opened = vi.fn();
  const closed = vi.fn();
  socket.on!("message", received);
  socket.on!("open", opened);
  socket.on!("close", closed);
  f.message();
  expect(received).not.toHaveBeenCalled();
  expect(() => socket.send("early")).toThrow("NOT_OPEN");
  f.open();
  f.message();
  expect(opened).toHaveBeenCalledOnce();
  expect(received).toHaveBeenCalledWith("frame", false);
  socket.send("reply");
  expect(f.transport.send).toHaveBeenCalledWith("reply");
  f.close();
  f.message();
  f.open();
  socket.close();
  expect(socket.readyState).toBe(3);
  expect(received).toHaveBeenCalledTimes(1);
  expect(f.unsubscribed).toHaveBeenCalledTimes(4);
  expect(closed).toHaveBeenCalledOnce();
});

test("a route error closes its owned transport and listener removal isolates renderers", () => {
  const f = fixture();
  const socket = createAdmittedWebSocket(f.transport);
  const removed = vi.fn();
  const failed = vi.fn();
  socket.on!("open", removed);
  socket.off!("open", removed);
  socket.on!("error", failed);
  f.open();
  f.error();
  f.error();
  expect(removed).not.toHaveBeenCalled();
  expect(failed).toHaveBeenCalledOnce();
  expect(f.transport.close).toHaveBeenCalledOnce();
  expect(f.unsubscribed).toHaveBeenCalledTimes(4);
});
