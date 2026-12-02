import { createServer as createHttpServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, test } from "vitest";
import { WebSocket, WebSocketServer, type RawData } from "ws";
import { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { buildRelayWebSocketUrl } from "@getpaseo/protocol/daemon-endpoints";
import {
  decodeNetworkTunnelFrame,
  encodeNetworkTunnelFrame,
  type DecodedNetworkTunnelFrame,
  type NetworkTunnelFrame,
} from "@getpaseo/protocol/network-tunnel";
import { openClientSecureChannel, type SecureChannel } from "@getpaseo/relay/e2ee";
import { loadOrCreateDaemonKeyPair } from "../../../server/daemon-keypair.js";
import { createTestPaseoDaemon, type TestPaseoDaemon } from "../../../server/test-utils/index.js";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";
import {
  PairingSnapshot,
  closeTestSnapshots,
  enrollTest,
} from "../../pairing/client-identity/testing.js";
import { RemoteAccess } from "./access.js";

// A paired computer's relay door admits an owner before the session server sees a frame
// (index.ts, RemoteOwnerAdmission). The browser tunnel has to go through that admission:
// a bare `tunnel_hello` is not an owner frame and is refused, which reached the desktop
// as a raw "Invalid discriminator value ... tunnel_ready | tunnel_error" schema error.

const cleanups: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
  closeTestSnapshots();
});

/** Untrusted relay stand-in: pairs a client socket with the daemon's data socket. */
async function startRelay() {
  const server: HttpServer = createHttpServer();
  const wss = new WebSocketServer({ server, path: "/ws" });
  let control: WebSocket | null = null;
  let controlReady!: () => void;
  const ready = new Promise<void>((resolve) => (controlReady = resolve));
  const clients = new Map<string, { ws: WebSocket; queue: Array<[RawData, boolean]> }>();
  let seq = 0;
  wss.on("connection", (ws, req) => {
    const url = new URL(req.url ?? "/ws", "http://127.0.0.1");
    const role = url.searchParams.get("role");
    const connectionId = url.searchParams.get("connectionId");
    if (role === "server" && !connectionId) {
      control = ws;
      ws.send(JSON.stringify({ type: "sync", connectionIds: [] }));
      controlReady();
      return;
    }
    if (role === "client") {
      const id = `conn-${++seq}`;
      const entry = { ws, queue: [] as Array<[RawData, boolean]> };
      clients.set(id, entry);
      ws.on("message", (data, isBinary) => entry.queue.push([data, isBinary]));
      control?.send(JSON.stringify({ type: "connected", connectionId: id }));
      return;
    }
    const client = connectionId ? clients.get(connectionId) : undefined;
    if (!client) {
      ws.close(1008, "Unknown connectionId");
      return;
    }
    for (const [data, isBinary] of client.queue) ws.send(data, { binary: isBinary });
    client.ws.removeAllListeners("message");
    client.ws.on("message", (data, isBinary) => ws.send(data, { binary: isBinary }));
    ws.on("message", (data, isBinary) => client.ws.send(data, { binary: isBinary }));
    client.ws.on("close", () => ws.close());
    ws.on("close", (code, reason) => {
      if (client.ws.readyState === WebSocket.OPEN) client.ws.close(code, reason.toString());
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  cleanups.push(
    () =>
      new Promise<void>((resolve) => {
        for (const ws of wss.clients) ws.terminate();
        wss.close();
        server.close(() => resolve());
      }),
  );
  return { port: (server.address() as AddressInfo).port, ready };
}

/** Opens the encrypted relay channel to the daemon and records every text reply in order. */
async function openRelayChannel(input: {
  relayPort: number;
  serverId: string;
  daemonPublicKeyB64: string;
}) {
  const raw = new WebSocket(
    buildRelayWebSocketUrl({
      endpoint: `127.0.0.1:${input.relayPort}`,
      useTls: false,
      serverId: input.serverId,
      role: "client",
    }),
  );
  cleanups.push(() => raw.terminate());
  await new Promise<void>((resolve, reject) => {
    raw.once("open", resolve);
    raw.once("error", reject);
  });
  const texts: string[] = [];
  const frames: DecodedNetworkTunnelFrame[] = [];
  let closed: { code: number; reason: string } | null = null;
  const waiters: Array<() => void> = [];
  const wake = () => {
    for (const waiter of waiters.splice(0)) waiter();
  };
  const transport = {
    send: (data: string | ArrayBuffer) =>
      new Promise<void>((resolve, reject) => {
        raw.send(data, (err) => {
          if (err) reject(err);
          else resolve();
        });
      }),
    close: (code?: number, reason?: string) => raw.close(code, reason),
    onmessage: null as null | ((event: { data: string | ArrayBuffer; isBinary: boolean }) => void),
    onclose: null as null | ((code: number, reason: string) => void),
    onerror: null as null | ((error: Error) => void),
  };
  raw.on("message", (data, isBinary) => {
    const buffer = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
    if (!isBinary) transport.onmessage?.({ data: buffer.toString("utf8"), isBinary: false });
    else transport.onmessage?.({ data: new Uint8Array(buffer).buffer, isBinary: true });
  });
  raw.on("close", (code, reason) => transport.onclose?.(code, reason.toString()));
  const channel: SecureChannel = await openClientSecureChannel(transport, {
    daemonPublicKeyB64: input.daemonPublicKeyB64,
    events: {
      onmessage: (data) => {
        if (typeof data === "string") texts.push(data);
        else frames.push(decodeNetworkTunnelFrame(new Uint8Array(data)));
        wake();
      },
      onclose: (code, reason) => {
        closed = { code, reason };
        wake();
      },
    },
  });
  cleanups.push(() => channel.close());
  const nextText = async (index: number) => {
    const deadline = Date.now() + 10_000;
    const isClosed = () => closed !== null;
    while (texts.length <= index && !isClosed() && Date.now() < deadline)
      await new Promise<void>((resolve) => {
        waiters.push(resolve);
        setTimeout(resolve, 200).unref();
      });
    return texts[index] === undefined ? null : JSON.parse(texts[index]!);
  };
  const sendFrame = (frame: NetworkTunnelFrame) =>
    channel.send(new Uint8Array(encodeNetworkTunnelFrame(frame)).buffer);
  return { channel, nextText, sendFrame, frames, closed: () => closed };
}

async function startPairedHost() {
  const relay = await startRelay();
  const daemon: TestPaseoDaemon = await createTestPaseoDaemon({
    relayEnabled: true,
    relayEndpoint: `127.0.0.1:${relay.port}`,
    relayUseTls: false,
  });
  cleanups.push(() => daemon.close());
  await relay.ready;
  // Pair an owner device in the host's own pairing store, as a phone or computer would.
  const snapshot = new PairingSnapshot(daemon.paseoHome);
  // Close this handle before the daemon removes its home (Windows holds open SQLite files).
  cleanups.push(() => snapshot.close());
  const access = new RemoteAccess(snapshot, () => undefined);
  const owner = enrollTest(access, access.approve({ permissions: [...OWNER_PERMISSIONS] }).code);
  const keyPair = await loadOrCreateDaemonKeyPair(daemon.paseoHome);
  // The ticket comes from this host's own Owner session, as the desktop's renderer requests it.
  const control = new DaemonClient({
    url: `ws://127.0.0.1:${daemon.port}/ws`,
    clientId: "browser-tunnel-control",
    webSocketFactory: (url) =>
      new WebSocket(url) as unknown as ReturnType<
        NonNullable<ConstructorParameters<typeof DaemonClient>[0]["webSocketFactory"]>
      >,
  });
  cleanups.push(() => control.close());
  await control.connect();
  const { ticket } = await control.createNetworkTunnelTicket();
  const channel = await openRelayChannel({
    relayPort: relay.port,
    serverId: daemon.daemon.getServerId(),
    daemonPublicKeyB64: keyPair.publicKeyB64,
  });
  return { owner, ticket, ...channel };
}

test("a bare tunnel_hello over the relay is refused by owner admission, not answered as a tunnel", async () => {
  const host = await startPairedHost();
  await host.channel.send(JSON.stringify({ type: "tunnel_hello", ticket: host.ticket }));
  const reply = await host.nextText(0);
  // This is the reply the desktop's tunnel parser reported as a raw schema error.
  expect(reply?.type).not.toBe("tunnel_ready");
  expect(reply?.type).not.toBe("tunnel_error");
  expect(reply).toMatchObject({ type: "lyre.preview.denied" });
}, 60_000);

test("after owner admission the relay carries tunnel_hello to the tunnel and it answers tunnel_ready", async () => {
  const host = await startPairedHost();
  await host.channel.send(
    JSON.stringify({ type: "lyre.owner.admit", credential: host.owner.credential }),
  );
  expect(await host.nextText(0)).toMatchObject({ type: "lyre.owner.ready" });
  await host.channel.send(JSON.stringify({ type: "tunnel_hello", ticket: host.ticket }));
  expect(await host.nextText(1)).toMatchObject({
    type: "tunnel_ready",
    maxFramePayloadBytes: expect.any(Number),
  });
}, 60_000);

test("an admitted tunnel carries a page from the host's loopback server in binary frames", async () => {
  // Larger than one tunnel frame, so the reply crosses the admitted channel in several pieces.
  const page = "x".repeat(150 * 1024);
  const target = createHttpServer((_req, res) => {
    res.writeHead(200, { "content-length": page.length, connection: "close" });
    res.end(page);
  });
  await new Promise<void>((resolve) => target.listen(0, "127.0.0.1", resolve));
  cleanups.push(() => {
    target.closeAllConnections();
    target.close();
  });
  const host = await startPairedHost();
  await host.channel.send(
    JSON.stringify({ type: "lyre.owner.admit", credential: host.owner.credential }),
  );
  expect(await host.nextText(0)).toMatchObject({ type: "lyre.owner.ready" });
  await host.channel.send(JSON.stringify({ type: "tunnel_hello", ticket: host.ticket }));
  expect(await host.nextText(1)).toMatchObject({ type: "tunnel_ready" });

  const { port } = target.address() as AddressInfo;
  await host.sendFrame({ type: "open", streamId: 1, host: "127.0.0.1", port });
  await expect
    .poll(() => host.frames.some((frame) => frame.type === "opened"), { timeout: 10_000 })
    .toBe(true);
  await host.sendFrame({
    type: "data",
    streamId: 1,
    data: new TextEncoder().encode(
      "GET / HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n",
    ),
  });
  const body = () =>
    Buffer.concat(
      host.frames.flatMap((frame) => (frame.type === "data" ? [Buffer.from(frame.data)] : [])),
    ).toString("utf8");
  await expect.poll(() => body().endsWith(page), { timeout: 10_000 }).toBe(true);
}, 60_000);

test("owner admission does not stand in for the ticket: a forged ticket still gets tunnel_error", async () => {
  const host = await startPairedHost();
  await host.channel.send(
    JSON.stringify({ type: "lyre.owner.admit", credential: host.owner.credential }),
  );
  expect(await host.nextText(0)).toMatchObject({ type: "lyre.owner.ready" });
  await host.channel.send(JSON.stringify({ type: "tunnel_hello", ticket: "not-a-ticket" }));
  expect(await host.nextText(1)).toMatchObject({ type: "tunnel_error", code: "invalid_ticket" });
}, 60_000);
