import { once } from "node:events";
import { createServer, type Socket } from "node:net";
import { WebSocket, WebSocketServer } from "ws";
import { expect, test } from "vitest";
import { PREVIEW_CREDIT_WINDOW, PREVIEW_FRAME_BYTES } from "@amble/protocol/client-preview";
import { creditPreviewDuplex } from "./credit-channel.js";
import { bridgePreviewService } from "./connect.js";
import { PreviewSessions } from "./sessions.js";

async function transport() {
  const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  await once(server, "listening");
  const address = server.address();
  if (typeof address === "string") throw new Error("Expected listener");
  const connected = once(server, "connection");
  const client = new WebSocket(`ws://127.0.0.1:${address.port}`);
  await once(client, "open");
  const [peer] = (await connected) as [WebSocket];
  const adapter = creditPreviewDuplex({
    send: (data) =>
      new Promise<void>((resolve, reject) =>
        peer.send(data, (error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        }),
      ),
    close: () => peer.close(),
    on: (event, listener) => {
      if (event === "message")
        peer.on("message", (data, binary) => listener(binary ? data : data.toString()));
      else peer.on(event, listener);
    },
  });
  const errors: Error[] = [];
  adapter.channel.on("error", (error) => errors.push(error));
  return {
    client,
    adapter,
    errors,
    async close() {
      adapter.channel.destroy();
      client.terminate();
      peer.terminate();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

test("a slow reader receives only its credit window; acknowledging destination writes resumes bytes", async () => {
  const link = await transport();
  let received = 0;
  link.client.on("message", (data, binary) => {
    if (binary) received += Buffer.byteLength(data as Buffer);
  });
  try {
    let written = false;
    link.adapter.channel.write(Buffer.alloc(PREVIEW_CREDIT_WINDOW + PREVIEW_FRAME_BYTES, 7), () => {
      written = true;
    });
    await expect.poll(() => received, { timeout: 10_000 }).toBe(PREVIEW_CREDIT_WINDOW);
    // Ping/pong is ordered after all preceding WebSocket frames; no sleep-based assertion.
    const pong = once(link.client, "pong");
    link.client.ping();
    await pong;
    expect(received).toBe(PREVIEW_CREDIT_WINDOW);
    expect(written).toBe(false);
    link.client.send(JSON.stringify({ type: "amble.preview.credit", bytes: PREVIEW_FRAME_BYTES }));
    await expect
      .poll(() => received, { timeout: 10_000 })
      .toBe(PREVIEW_CREDIT_WINDOW + PREVIEW_FRAME_BYTES);
    await expect.poll(() => written, { timeout: 10_000 }).toBe(true);
    expect(link.errors).toEqual([]);
  } finally {
    await link.close();
  }
});

test("EOF waits for the final destination acknowledgment before closing the wire", async () => {
  const link = await transport();
  try {
    const frame = once(link.client, "message");
    const finished = once(link.adapter.channel, "finish");
    let ended = false;
    link.adapter.channel.end(Buffer.from("final bytes"), () => {
      ended = true;
    });
    const [data] = await frame;
    expect(data.toString()).toBe("final bytes");
    const pong = once(link.client, "pong");
    link.client.ping();
    await pong;
    expect(ended).toBe(false);
    link.client.send(JSON.stringify({ type: "amble.preview.credit", bytes: data.length }));
    await finished;
    expect(ended).toBe(true);
  } finally {
    await link.close();
  }
});

test("revocation releases EOF waiting for destination credit", async () => {
  const link = await transport();
  try {
    const frame = once(link.client, "message");
    const failed = new Promise<Error | null | undefined>((resolve) => {
      link.adapter.channel.end(Buffer.from("final bytes"), resolve);
    });
    await frame;
    link.adapter.channel.destroy(new Error("PREVIEW_ACCESS_REVOKED"));
    expect((await failed)?.message).toBe("PREVIEW_ACCESS_REVOKED");
    expect(link.adapter.channel.destroyed).toBe(true);
  } finally {
    await link.close();
  }
});

test.each([
  ["unearned credit", JSON.stringify({ type: "amble.preview.credit", bytes: 1 })],
  ["zero credit", JSON.stringify({ type: "amble.preview.credit", bytes: 0 })],
  ["unexpected text", JSON.stringify({ type: "owner" })],
  ["oversized binary", Buffer.alloc(PREVIEW_FRAME_BYTES + 1)],
])("denies %s without forwarding application bytes", async (_name, frame) => {
  const link = await transport();
  try {
    const closed = once(link.client, "close");
    link.client.send(frame);
    await closed;
    expect(link.errors.map((error) => error.message)).toEqual(["PREVIEW_CREDIT_DENIED"]);
    expect(link.adapter.channel.readableLength).toBe(0);
  } finally {
    await link.close();
  }
});

test("consuming input alone does not return credit or allow an over-window sender", async () => {
  const link = await transport();
  let received = 0;
  let replies = 0;
  link.adapter.channel.on("data", (data: Buffer) => {
    received += data.length;
  });
  link.client.on("message", () => {
    replies += 1;
  });
  try {
    for (let i = 0; i < 4; i++) link.client.send(Buffer.alloc(PREVIEW_FRAME_BYTES));
    await expect.poll(() => received, { timeout: 10_000 }).toBe(PREVIEW_CREDIT_WINDOW);
    expect(replies).toBe(0);
    const closed = once(link.client, "close");
    link.client.send(Buffer.from("exceeds destination credit"));
    await closed;
    expect(link.errors.map((error) => error.message)).toEqual(["PREVIEW_CREDIT_DENIED"]);
    expect(received).toBe(PREVIEW_CREDIT_WINDOW);
  } finally {
    await link.close();
  }
});

test("credit bridge carries real TCP bytes and returns credit after service writes; revocation tears it down", async () => {
  const peers = new Set<Socket>();
  const app = createServer((peer) => {
    peers.add(peer);
    peer.on("close", () => peers.delete(peer));
    peer.pipe(peer);
  });
  app.listen(0, "127.0.0.1");
  await once(app, "listening");
  const address = app.address();
  if (!address || typeof address === "string") throw new Error("Expected app listener");
  const sessions = new PreviewSessions({
    allows: () => true,
    resolve: () => ({ port: address.port, runtimeId: "credit-app" }),
    now: Date.now,
    schedule: (expire, duration) => {
      const timer = setTimeout(expire, duration);
      return () => clearTimeout(timer);
    },
  });
  const lease = sessions.issue({
    principalId: "viewer",
    target: { workspaceId: "project", scriptName: "app" },
  });
  const link = await transport();
  const bytes: Buffer[] = [];
  let credits = 0;
  link.client.on("message", (data, binary) => {
    if (binary) bytes.push(Buffer.from(data as Buffer));
    else credits += (JSON.parse(data.toString()) as { bytes: number }).bytes;
  });
  try {
    bridgePreviewService({
      sessions,
      principalId: "viewer",
      token: lease.token,
      channel: link.adapter.channel,
      onServiceWrite: link.adapter.acknowledgeWritten,
      onClose: () => undefined,
    });
    const input = Buffer.from(
      "POST /counter HTTP/1.1\r\nHost: localhost\r\nContent-Length: 1\r\n\r\n1",
    );
    link.client.send(input);
    await expect
      .poll(() => Buffer.concat(bytes).toString(), { timeout: 10_000 })
      .toBe(input.toString());
    await expect.poll(() => credits, { timeout: 10_000 }).toBe(input.length);
    const closed = once(link.client, "close");
    sessions.revokePrincipal("viewer");
    await closed;
    await expect.poll(() => peers.size, { timeout: 10_000 }).toBe(0);
  } finally {
    sessions.close();
    await link.close();
    for (const peer of peers) peer.destroy();
    await new Promise<void>((resolve) => app.close(() => resolve()));
  }
});
