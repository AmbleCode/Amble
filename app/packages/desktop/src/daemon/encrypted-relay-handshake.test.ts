import { afterEach, expect, test, vi } from "vitest";
import { generateKeyPair, exportPublicKey } from "@getpaseo/relay/e2ee";
import { openPinnedEncryptedChannel } from "./encrypted-relay.js";

const sockets = vi.hoisted(() => ({
  opened: 0,
  helloVersions: [] as (number | undefined)[],
  updateRequired: false,
}));

afterEach(() => {
  vi.useRealTimers();
  sockets.opened = 0;
  sockets.helloVersions.length = 0;
  sockets.updateRequired = false;
});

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
      send(data: string, callback: (error?: Error) => void) {
        const hello = JSON.parse(data) as { version?: number };
        sockets.helloVersions.push(hello.version);
        callback();
        queueMicrotask(() => {
          if (sockets.updateRequired) {
            this.close(4004, "E2EE_UPDATE_REQUIRED");
          } else {
            this.emit("message", Buffer.from(JSON.stringify({ type: "e2ee_ready" })), false);
          }
        });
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

function connect() {
  return openPinnedEncryptedChannel(
    { serverId: "host", daemonPublicKeyB64: exportPublicKey(generateKeyPair().publicKey) },
    "ws://fixture.invalid",
  );
}

test("desktop pinned channel accepts a legacy ready on its first socket", async () => {
  const channel = await connect();
  try {
    expect(sockets.opened).toBe(1);
    expect(sockets.helloVersions).toEqual([undefined]);
  } finally {
    channel.close();
  }
});

test("desktop pinned channel offers v2 once on a fresh socket when an older host requires it", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-01T00:00:00Z"));
  sockets.updateRequired = true;

  await expect(connect()).rejects.toThrow("E2EE_UPDATE_REQUIRED");
  expect(sockets.opened).toBe(2);
  expect(sockets.helloVersions).toEqual([undefined, 2]);
});
