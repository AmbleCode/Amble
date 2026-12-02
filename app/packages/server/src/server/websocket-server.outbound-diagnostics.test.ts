import { expect, test, vi } from "vitest";
import { VoiceAssistantWebSocketServer } from "./websocket-server.js";
import { MAX_PHYSICAL_SOCKET_BUFFERED_BYTES } from "./websocket/physical-socket.js";
import type { WSOutboundMessage } from "./messages.js";

test("outbound rejection reports type and UTF-8 frame bytes without message contents", () => {
  const warn = vi.fn();
  const server = Object.assign(Object.create(VoiceAssistantWebSocketServer.prototype), {
    sessions: new Map(),
    socketIdentities: new Map(),
    // Structural base: outbound frames pass through a per-socket chunked transport.
    chunkedSockets: new WeakMap(),
    applicationSocketLease: { release: vi.fn() },
    runtimeMetrics: { recordOutboundMessage: vi.fn() },
    logger: { warn },
  }) as { sendMessageToSockets(sockets: unknown[], message: WSOutboundMessage): void };
  const socket = {
    readyState: 1,
    bufferedAmount: 0,
    send: vi.fn(),
    terminate: vi.fn(),
  };
  // Non-ASCII proves this is encoded bytes, not JavaScript string length.
  const message: WSOutboundMessage = {
    type: "session",
    message: {
      type: "rpc_error",
      payload: {
        requestId: "fixture",
        requestType: "fetch_agents_request",
        error:
          "private-transcript-image-credential:" +
          "é".repeat(MAX_PHYSICAL_SOCKET_BUFFERED_BYTES / 2),
      },
    },
  };
  // Model an authorized outgoing application delivery, retaining the actual
  // server serialization, physical boundary and close/log path.
  (server as unknown as { sessions: Map<object, unknown> }).sessions.set(socket, {
    session: { delivery: { permits: () => true } },
  });
  const frameBytes = Buffer.byteLength(JSON.stringify(message));
  server.sendMessageToSockets([socket], message);
  expect(socket.send).not.toHaveBeenCalled();
  expect(socket.terminate).toHaveBeenCalledOnce();
  expect(warn).toHaveBeenCalledExactlyOnceWith(
    {
      messageType: "rpc_error",
      frameBytes,
      bufferedAmount: 0,
      maxBufferedBytes: MAX_PHYSICAL_SOCKET_BUFFERED_BYTES,
    },
    "Closing physical WebSocket at outbound high-water mark",
  );
  expect(JSON.stringify(warn.mock.calls)).not.toContain("private-transcript-image-credential");
});
