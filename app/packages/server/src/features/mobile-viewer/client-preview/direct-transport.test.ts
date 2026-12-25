import { enrollTest } from "../../pairing/client-identity/testing.js";
import { PairingSnapshot, closeTestSnapshots } from "../../pairing/client-identity/testing.js";
import {
  PreviewDirectFrames,
  PREVIEW_DIRECT_CHALLENGE,
  PREVIEW_DIRECT_PROOF,
  PREVIEW_DIRECT_ACCEPTED,
} from "@amble/protocol/preview-direct";
import { createServer } from "node:http";
import { rm as originalrm } from "node:fs/promises";
import { WebSocket, WebSocketServer } from "ws";
import {
  createClientChannel,
  generateKeyPair,
  exportPublicKey,
  type Transport,
} from "@amble/relay/e2ee";
import { expect, test } from "vitest";
import { attachDirectPreviewChannel } from "./direct-transport.js";
import { PrivatePreviewHost } from "./host.js";

async function fixture() {
  const home = await createTempDir("amble-direct-wire-", { cleanup: "manual" });
  let mutations = 0;
  const app = createServer((req, res) => {
    if (req.url === "/mutate") mutations++;
    res.end("private app response");
  });
  const appSockets = new WebSocketServer({ server: app });
  appSockets.on("connection", (socket) =>
    socket.on("message", (data) => socket.send(`echo:${data.toString()}`)),
  );
  await new Promise<void>((resolve) => app.listen(0, "127.0.0.1", resolve));
  const appAddress = app.address();
  if (!appAddress || typeof appAddress === "string") throw new Error("fixture");
  const pairings = new PairingSnapshot(home);
  const host = new PrivatePreviewHost({
    pairings,
    serverId: "host",
    home,
    resolve: () => ({ port: appAddress.port, runtimeId: "fixture" }),
    isConfiguredService: async () => true,
    desktopViewerEnabled: () => true,
    launch: async () => {},
  });
  const key = generateKeyPair();
  const server = createServer();
  const wss = new WebSocketServer({ server, maxPayload: 100000, perMessageDeflate: false });
  wss.on("connection", (socket) => {
    void attachDirectPreviewChannel(socket, key, (accepted) => host.attachDirect(accepted));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("fixture");
  const url = `ws://127.0.0.1:${address.port}`;
  const clients: WebSocket[] = [];
  async function openSocket() {
    const peer = new WebSocket(url);
    clients.push(peer);
    await new Promise<void>((resolve, reject) => {
      peer.once("open", resolve);
      peer.on("error", reject);
    });
    return peer;
  }
  async function client(wrongKey = false) {
    const peer = await openSocket();
    const wire: Array<string | ArrayBuffer> = [];
    const queue: Array<string | ArrayBuffer> = [];
    let waiter: ((value: string | ArrayBuffer) => void) | undefined;
    const closed = new Promise<void>((resolve) => peer.once("close", () => resolve()));
    const transport: Transport = {
      onmessage: null,
      onclose: null,
      onerror: null,
      send: (data) => {
        wire.push(data);
        peer.send(data);
      },
      close: (code, reason) => peer.close(code, reason),
    };
    peer.on("message", (data, binary) =>
      transport.onmessage?.({
        data: binary ? Uint8Array.from(data as Buffer).buffer : data.toString(),
        isBinary: binary,
      }),
    );
    peer.on("close", (code) => transport.onclose?.(code, ""));
    let frames: PreviewDirectFrames | undefined;
    let acknowledged = false;
    let ready!: () => void;
    let rejectReady!: (error: Error) => void;
    const authenticated = new Promise<void>((resolve, reject) => {
      ready = resolve;
      rejectReady = reject;
    });
    void authenticated.catch(() => {});
    peer.once("close", () => {
      if (!acknowledged) rejectReady(new Error("handshake denied"));
    });
    const channel = await createClientChannel(
      transport,
      exportPublicKey(wrongKey ? generateKeyPair().publicKey : key.publicKey),
      {
        onmessage: (data) => {
          if (!frames) {
            const challenge = JSON.parse(String(data));
            expect(challenge.type).toBe(PREVIEW_DIRECT_CHALLENGE);
            frames = new PreviewDirectFrames(challenge.nonce, "client");
            void channel.send(frames.encode(PREVIEW_DIRECT_PROOF));
            return;
          }
          const decoded = frames.decode(data);
          if (!acknowledged) {
            expect(decoded).toBe(PREVIEW_DIRECT_ACCEPTED);
            acknowledged = true;
            ready();
            return;
          }
          if (waiter) {
            const done = waiter;
            waiter = undefined;
            done(decoded);
          } else queue.push(decoded);
        },
        onerror: () => peer.terminate(),
      },
    );
    await authenticated;
    const send = (data: string | ArrayBuffer) => channel.send(frames!.encode(data));
    const next = () =>
      queue.length
        ? Promise.resolve(queue.shift()!)
        : new Promise<string | ArrayBuffer>((resolve) => {
            waiter = resolve;
          });
    return {
      peer,
      channel: { send },
      wire,
      next,
      closed,
      request: async (input: unknown) =>
        identityWireRequest(async (message) => {
          const answer = next();
          await send(JSON.stringify(message));
          return JSON.parse(String(await answer));
        }, input),
    };
  }
  return {
    host,
    pairings,
    mutations: () => mutations,
    client,
    socket: openSocket,
    key,
    async close() {
      host.close();
      for (const peer of clients) peer.terminate();
      for (const peer of wss.clients) peer.terminate();
      wss.close();
      for (const socket of appSockets.clients) socket.terminate();
      appSockets.close();
      app.closeAllConnections();
      await Promise.all(
        [server, app].map((item) => new Promise<void>((resolve) => item.close(() => resolve()))),
      );
      await rm(home, { recursive: true, force: true });
    },
  };
}

test("encrypted preview channel denies legacy Viewer desktop scope while retaining app access", async () => {
  const f = await fixture();
  try {
    const grant = enrollTest(
      f.host.access,
      f.host.access.approve("viewer", { workspaceId: "app", scriptName: "web" }),
    );
    const first = await f.client();
    expect(
      await first.request({ type: "amble.preview.desktop-access", credential: grant.credential }),
    ).toEqual({
      type: "amble.preview.desktop-access",
      enabled: false,
    });
    first.peer.close();
    expect(() => f.host.access.setDesktopAccess(grant.id, true)).toThrow("PREVIEW_ACCESS_DENIED");
    f.pairings.transaction((state) => {
      state.previews.find((entry) => entry.id === grant.id)!.desktopAccess = true;
    });
    const second = await f.client();
    expect(
      await second.request({ type: "amble.preview.desktop-access", credential: grant.credential }),
    ).toEqual({
      type: "amble.preview.desktop-access",
      enabled: false,
    });
    second.peer.close();
    f.host.access.setDesktopAccess(grant.id, false);
    const third = await f.client();
    expect(
      await third.request({ type: "amble.preview.desktop-access", credential: grant.credential }),
    ).toEqual({
      type: "amble.preview.desktop-access",
      enabled: false,
    });
  } finally {
    await f.close();
  }
});

test("real encrypted wire enrolls offline, rejects replay, serves private HTTP and revokes active stream", async () => {
  const f = await fixture();
  try {
    const code = f.host.access.approve(
      "phone",
      { workspaceId: "app", scriptName: "web" },
      "attach-only",
    );
    const enrolled = await f.client();
    const grant = await enrolled.request({ type: "amble.preview.enroll", code });
    expect(grant.credential).toEqual(expect.any(String));
    expect(enrolled.wire.filter((value) => typeof value === "string").join("")).not.toContain(code);
    enrolled.peer.close();
    const replay = await f.client();
    expect((await replay.request({ type: "amble.preview.enroll", code })).code).toBe(
      "PREVIEW_ACCESS_DENIED",
    );
    const opener = await f.client();
    const lease = await opener.request({
      type: "amble.preview.open",
      credential: grant.credential,
    });
    opener.peer.close();
    const stream = await f.client();
    expect(
      await stream.request({
        type: "amble.preview.connect",
        credential: grant.credential,
        token: lease.token,
      }),
    ).toEqual({ ready: true });
    const response = stream.next();
    await stream.channel.send(
      Uint8Array.from(
        Buffer.from("GET / HTTP/1.1\r\nHost: localhost\r\nConnection: keep-alive\r\n\r\n"),
      ).buffer,
    );
    expect(Buffer.from((await response) as ArrayBuffer).toString()).toContain(
      "private app response",
    );
    const upgrade = stream.next();
    await stream.channel.send(
      Uint8Array.from(
        Buffer.from(
          "GET /ws HTTP/1.1\r\nHost: localhost\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n",
        ),
      ).buffer,
    );
    expect(Buffer.from((await upgrade) as ArrayBuffer).toString()).toContain(
      "101 Switching Protocols",
    );
    const echo = stream.next();
    const payload = Buffer.from("touch");
    const mask = Buffer.from([1, 2, 3, 4]);
    const frame = Buffer.concat([
      Buffer.from([0x81, 0x80 | payload.length]),
      mask,
      Buffer.from(payload.map((byte, index) => byte ^ mask[index % 4]!)),
    ]);
    await stream.channel.send(Uint8Array.from(frame).buffer);
    expect(
      Buffer.from((await echo) as ArrayBuffer)
        .subarray(2)
        .toString(),
    ).toBe("echo:touch");
    f.host.entitlement.update(null);
    const status = await f.client();
    expect(
      await status.request({
        type: "amble.preview.status",
        credential: grant.credential,
        token: lease.token,
      }),
    ).toEqual({ active: true });
    status.peer.close();
    f.host.access.revoke(grant.id);
    await stream.closed;
    const denied = await f.client();
    expect(
      (await denied.request({ type: "amble.preview.open", credential: grant.credential })).code,
    ).toBe("PREVIEW_ACCESS_DENIED");
  } finally {
    await f.close();
  }
});

test("wrong host key and plaintext credential admission close without granting access", async () => {
  const f = await fixture();
  try {
    await expect(f.client(true)).rejects.toThrow("handshake denied");
    const plain = await f.socket();
    const closed = new Promise<void>((resolve) => plain.once("close", () => resolve()));
    plain.send(JSON.stringify({ type: "amble.preview.enroll", code: "secret" }));
    await closed;
    expect(f.host.access.list()).toEqual([]);
  } finally {
    await f.close();
  }
});

test("handshake flood and oversized frame close bounded sockets", async () => {
  const f = await fixture();
  try {
    const flood = await f.socket();
    const closed = new Promise<void>((resolve) => flood.once("close", () => resolve()));
    const hello = JSON.stringify({
      type: "e2ee_hello",
      key: exportPublicKey(generateKeyPair().publicKey),
      capabilities: { binaryCiphertext: true },
    });
    for (let i = 0; i < 40; i++) flood.send(hello);
    await closed;
    const huge = await f.socket();
    const hugeClosed = new Promise<void>((resolve) => huge.once("close", () => resolve()));
    huge.send(Buffer.alloc(100001));
    await hugeClosed;
    expect(f.host.access.list()).toEqual([]);
  } finally {
    await f.close();
  }
});

test("captured encrypted write cannot replay on same socket or a fresh socket with replayed hello", async () => {
  const f = await fixture();
  try {
    const grant = enrollTest(
      f.host.access,
      f.host.access.approve("phone", { workspaceId: "app", scriptName: "web" }, "attach-only"),
    );
    const opener = await f.client();
    const lease = await opener.request({
      type: "amble.preview.open",
      credential: grant.credential,
    });
    opener.peer.close();
    const stream = await f.client();
    await stream.request({
      type: "amble.preview.connect",
      credential: grant.credential,
      token: lease.token,
    });
    const response = stream.next();
    await stream.channel.send(
      Uint8Array.from(
        Buffer.from(
          "POST /mutate HTTP/1.1\r\nHost: localhost\r\nContent-Length: 0\r\nConnection: keep-alive\r\n\r\n",
        ),
      ).buffer,
    );
    await response;
    expect(f.mutations()).toBe(1);
    const captured = [...stream.wire];
    stream.peer.send(captured.at(-1)!);
    await stream.closed;
    expect(f.mutations()).toBe(1);
    const replay = await f.socket();
    const closed = new Promise<void>((resolve) => replay.once("close", () => resolve()));
    for (const frame of captured) replay.send(frame);
    await closed;
    expect(f.mutations()).toBe(1);
  } finally {
    await f.close();
  }
});
import { identityWireRequest } from "../../pairing/client-identity/testing.js";
import { createTempDir } from "../../../test-utils/temp-dir.js";

const rm: typeof originalrm = (...args) => {
  closeTestSnapshots();
  return originalrm(...args);
};
