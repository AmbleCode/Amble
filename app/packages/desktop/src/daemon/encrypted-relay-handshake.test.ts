import { expect, test, vi } from "vitest";
import { generateKeyPair, exportPublicKey } from "@getpaseo/relay/e2ee";
import { openPinnedEncryptedChannel } from "./encrypted-relay.js";

const sockets = vi.hoisted(() => ({ opened: 0 }));

vi.mock("ws", async () => {
  const { EventEmitter } = await import("node:events");
  return {
    WebSocket: class extends EventEmitter {
      bufferedAmount = 0;
      constructor() {
        super();
        sockets.opened++;
        queueMicrotask(() => this.emit("open"));
      }
      send(_data: unknown, callback: (error?: Error) => void) {
        callback();
        queueMicrotask(() =>
          this.emit("message", Buffer.from(JSON.stringify({ type: "e2ee_ready" })), false),
        );
      }
      close(code = 1000, reason = "") {
        this.emit("close", code, Buffer.from(reason));
      }
      terminate() {
        this.close();
      }
    },
  };
});

test("desktop pinned channel retries once on a fresh socket after a legacy ready (ADR-0123)", async () => {
  sockets.opened = 0;
  const channel = await openPinnedEncryptedChannel(
    { serverId: "host", daemonPublicKeyB64: exportPublicKey(generateKeyPair().publicKey) },
    "ws://fixture.invalid",
  );
  // The first attempt offers Amble endpoint protocol v2 and rejects the legacy ready with
  // E2EE_UPDATE_REQUIRED; the single retry uses the default handshake on a new socket.
  expect(sockets.opened).toBe(2);
  channel.close();
});
