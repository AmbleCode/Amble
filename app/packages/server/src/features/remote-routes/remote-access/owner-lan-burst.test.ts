import { afterEach, expect, test } from "vitest";
import { WebSocket, WebSocketServer } from "ws";
import {
  exportPublicKey,
  generateKeyPair,
  openClientSecureChannel,
  type Transport,
} from "@getpaseo/relay/e2ee";
import { attachOwnerLanChannel } from "./owner-lan-transport.js";

// A browser tunnel carried over an admitted owner LAN session sends many small binary frames at
// once (stream opens, data and window updates). The door must apply back-pressure to an admitted
// owner rather than drop the connection, which reached the browser as ERR_SOCKS_CONNECTION_FAILED.
// Before admission the peer is unauthenticated and the small frame budget still closes it.

const servers: WebSocketServer[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) {
    for (const client of server.clients) client.terminate();
    server.close();
  }
});

async function host(key: ReturnType<typeof generateKeyPair>, admit: boolean) {
  const server = new WebSocketServer({ host: "127.0.0.1", port: 0, maxPayload: 1024 * 1024 });
  servers.push(server);
  await new Promise((resolve) => server.once("listening", resolve));
  server.on("connection", (socket) => {
    void attachOwnerLanChannel(socket, key, (encrypted) => {
      let admitted = false;
      encrypted.on("message", (data) => {
        // The first frame stands in for lyre.owner.admit (index.ts admits, then accepts).
        if (admit && !admitted) {
          admitted = true;
          encrypted.acceptSessionMessages?.();
        }
        void encrypted.send(data as string);
      });
    });
  });
  return (server.address() as { port: number }).port;
}

async function burst(port: number, pinned: string, count: number) {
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
  let closed = false;
  peer.on("message", (data, binary) => {
    void transport.onmessage?.({
      data: binary ? Uint8Array.from(data as Buffer).buffer : data.toString(),
      isBinary: binary,
    });
  });
  peer.on("close", (code) => {
    closed = true;
    transport.onclose?.(code, "");
  });
  const echoes: string[] = [];
  let opened!: () => void;
  const isOpen = new Promise<void>((resolve) => (opened = resolve));
  let allEchoed!: () => void;
  const done = new Promise<void>((resolve) => (allEchoed = resolve));
  const channel = await openClientSecureChannel(transport, {
    daemonPublicKeyB64: pinned,
    events: {
      onopen: () => opened(),
      onmessage: (data) => {
        echoes.push(String(data));
        if (echoes.length === count + 1) allEchoed();
      },
    },
  });
  await isOpen;
  await channel.send("admit");
  // Let admission settle before the burst, as a tunnel only starts after tunnel_ready.
  await new Promise((resolve) => setTimeout(resolve, 100));
  for (let i = 0; i < count; i += 1) void channel.send(`frame-${i}`);
  await Promise.race([done, new Promise((resolve) => setTimeout(resolve, 3000))]);
  peer.terminate();
  return { echoes, closed };
}

test("an admitted owner LAN session survives a burst of 200 frames, in order", async () => {
  const key = generateKeyPair();
  const port = await host(key, true);
  const result = await burst(port, exportPublicKey(key.publicKey), 200);
  expect(result.closed).toBe(false);
  expect(result.echoes).toEqual(["admit", ...Array.from({ length: 200 }, (_, i) => `frame-${i}`)]);
});

test("an unadmitted peer bursting past the frame budget is still closed", async () => {
  const key = generateKeyPair();
  const port = await host(key, false);
  const result = await burst(port, exportPublicKey(key.publicKey), 200);
  expect(result.closed).toBe(true);
  expect(result.echoes.length).toBeLessThan(201);
});
