import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { WebSocket, WebSocketServer } from "ws";
import {
  createClientChannel,
  exportPublicKey,
  generateKeyPair,
  openClientSecureChannel,
  type Transport,
} from "@getpaseo/relay/e2ee";
import { attachOwnerLanChannel } from "./owner-lan-transport.js";

// The owner LAN host must admit the previous-release Amble client (endpoint protocol v2,
// ADR-0123) as well as legacy v1 and Noise clients, without relaxing the pinned host key.
const servers: WebSocketServer[] = [];
// These peers are admitted only before the v2 retirement date, so the date is pinned.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-01T00:00:00.000Z"));
});
afterEach(() => {
  vi.useRealTimers();
  for (const server of servers.splice(0)) {
    for (const client of server.clients) client.terminate();
    server.close();
  }
});

async function host(key: ReturnType<typeof generateKeyPair>) {
  const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  servers.push(server);
  await new Promise((resolve) => server.once("listening", resolve));
  server.on("connection", (socket) => {
    void attachOwnerLanChannel(socket, key, (encrypted) => {
      encrypted.on("message", (data) => void encrypted.send(data as string));
    });
  });
  return (server.address() as { port: number }).port;
}

interface Events {
  onopen: () => void;
  onmessage: (data: string | ArrayBuffer) => void;
}
type Open = (
  transport: Transport,
  pinned: string,
  events: Events,
) => Promise<{ send(data: string): Promise<void> }>;

const openers: Record<string, Open> = {
  "Amble endpoint protocol v2 client": (transport, pinned, events) =>
    openClientSecureChannel(transport, {
      daemonPublicKeyB64: pinned,
      peerProtocol: "amble-v2",
      events,
    }),
  "Noise client": (transport, pinned, events) =>
    openClientSecureChannel(transport, { daemonPublicKeyB64: pinned, events }),
  "legacy v1 client": (transport, pinned, events) => createClientChannel(transport, pinned, events),
};

async function echo(port: number, pinned: string, open: Open, timeoutMs = 4000) {
  const peer = new WebSocket(`ws://127.0.0.1:${port}`);
  await new Promise<void>((resolve, reject) => {
    peer.once("open", resolve);
    peer.once("error", reject);
  });
  const transport: Transport = {
    onmessage: null,
    onclose: null,
    onerror: null,
    send: (data) => {
      peer.send(data);
    },
    close: (code, reason) => peer.close(code, reason),
  };
  peer.on("message", (data, binary) => {
    void transport.onmessage?.({
      data: binary ? Uint8Array.from(data as Buffer).buffer : data.toString(),
      isBinary: binary,
    });
  });
  peer.on("close", (code) => transport.onclose?.(code, ""));
  try {
    return await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("NO_ECHO")), timeoutMs);
      peer.once("close", () => reject(new Error("CLOSED")));
      let channel: { send(data: string): Promise<void> } | undefined;
      let opened = false;
      const ping = () => {
        if (opened && channel) void channel.send("ping");
      };
      void open(transport, pinned, {
        onopen: () => {
          opened = true;
          ping();
        },
        onmessage: (data) => {
          clearTimeout(timer);
          resolve(String(data));
        },
      }).then((created) => {
        channel = created;
        ping();
        return undefined;
      }, reject);
    });
  } finally {
    peer.terminate();
  }
}

test.each(Object.entries(openers))("owner LAN host admits a %s", async (_name, open) => {
  const key = generateKeyPair();
  const port = await host(key);
  expect(await echo(port, exportPublicKey(key.publicKey), open)).toBe("ping");
});

test.each(Object.entries(openers))(
  "owner LAN host refuses a %s pinned to another key",
  async (_name, open) => {
    const key = generateKeyPair();
    const port = await host(key);
    await expect(
      echo(port, exportPublicKey(generateKeyPair().publicKey), open, 1500),
    ).rejects.toThrow();
  },
);
