import { beforeEach, expect, it, vi } from "vitest";
import { createViewerDesktopSocket } from "./desktop-transport";

const fixture = vi.hoisted(() => ({
  connections: vi.fn(() => [
    { connectionId: "viewer_1", credential: "main-only-secret", offer: { serverId: "host" } },
  ]),
  open: vi.fn(),
  exchange: vi.fn(),
}));
vi.mock("./credentials.js", () => ({ connections: fixture.connections }));
vi.mock("./transport.js", () => ({ openPreviewChannel: fixture.open }));
vi.mock("../../../daemon/encrypted-relay.js", () => ({ exchange: fixture.exchange }));
beforeEach(() => {
  fixture.open.mockClear();
  fixture.exchange.mockClear();
});

function channel() {
  let message = (_value: string | ArrayBuffer) => {};
  let closed = (_code: number) => {};
  const socket = {
    send: vi.fn(async () => undefined),
    close: vi.fn(),
    message: vi.fn((listener: typeof message) => {
      message = listener;
      return () => {};
    }),
    closed: vi.fn((listener: typeof closed) => {
      closed = listener;
      return () => {};
    }),
    emitMessage: (value: string | ArrayBuffer) => message(value),
    emitClose: (code: number) => closed(code),
  };
  fixture.open.mockResolvedValue({ channel: socket });
  fixture.exchange.mockResolvedValue({ type: "amble.viewer.ready" });
  return socket;
}

it("admits only the saved viewer connection and opens after the host accepts its desktop grant", async () => {
  const encrypted = channel();
  const socket = createViewerDesktopSocket("viewer_1");
  const opened = vi.fn();
  const received = vi.fn();
  socket.once("open", opened);
  socket.on("message", received);
  await vi.waitFor(() => expect(opened).toHaveBeenCalledOnce());
  expect(fixture.exchange).toHaveBeenCalledWith(encrypted, {
    type: "amble.viewer.admit",
    credential: "main-only-secret",
  });
  encrypted.emitMessage("daemon-frame");
  expect(received).toHaveBeenCalledWith("daemon-frame", false);
  encrypted.emitClose(4003);
  expect(socket.readyState).toBe(3);
});

it("never opens a daemon transport for an unknown connection or denied desktop scope", async () => {
  channel();
  const unknown = createViewerDesktopSocket("unknown");
  const unknownOpen = vi.fn();
  unknown.once("open", unknownOpen);
  unknown.on("error", () => {});
  await vi.waitFor(() => expect(unknown.readyState).toBe(3));
  expect(unknownOpen).not.toHaveBeenCalled();
  expect(fixture.open).not.toHaveBeenCalled();

  const encrypted = channel();
  fixture.exchange.mockResolvedValueOnce({
    type: "amble.preview.denied",
    code: "PREVIEW_ACCESS_DENIED",
  });
  const denied = createViewerDesktopSocket("viewer_1");
  const deniedOpen = vi.fn();
  denied.once("open", deniedOpen);
  denied.on("error", () => {});
  await vi.waitFor(() => expect(denied.readyState).toBe(3));
  expect(deniedOpen).not.toHaveBeenCalled();
  expect(encrypted.close).toHaveBeenCalled();
});

it("keeps policy denial distinct and logs only a bounded stage and code", async () => {
  const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  try {
    channel();
    fixture.exchange.mockResolvedValueOnce({
      type: "amble.identity.denied",
      code: "DESKTOP_ACCESS_DENIED",
    });
    const socket = createViewerDesktopSocket("viewer_1");
    const error = vi.fn();
    socket.on("error", error);
    await vi.waitFor(() => expect(error).toHaveBeenCalled());
    expect(error.mock.calls[0]?.[0]?.message).toBe("DESKTOP_ACCESS_DENIED");
    expect(warning).toHaveBeenCalledWith("VIEWER_DESKTOP_TRANSPORT", {
      stage: "viewer-admission",
      code: "DESKTOP_ACCESS_DENIED",
    });
    expect(JSON.stringify(warning.mock.calls)).not.toContain("main-only-secret");
  } finally {
    warning.mockRestore();
  }
});
